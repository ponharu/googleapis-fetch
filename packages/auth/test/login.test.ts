import { beforeAll, afterEach, expect, it, vi } from "vitest";
import { LoginTicket, OAuth2Client, type TokenPayload } from "../src/index.js";
import { base64url } from "../src/oauth2.js";

let pair: CryptoKeyPair;
let publicKey: JsonWebKey;
const encoder = new TextEncoder();
const now = Math.floor(Date.now() / 1000);
const claims: TokenPayload = {
  iss: "https://accounts.google.com",
  sub: "123",
  aud: "client",
  iat: now,
  exp: now + 3600,
  name: "テスト",
};

beforeAll(async () => {
  pair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  publicKey = await crypto.subtle.exportKey("jwk", pair.publicKey);
});
afterEach(() => vi.restoreAllMocks());

it("checks Google signatures, issuer and audience and returns a login ticket", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(keys());
  const client = new OAuth2Client({ clientId: "client", fetch: fetcher });
  const idToken = await sign();
  const [ticket] = await Promise.all([
    client.verifyIdToken({ idToken }),
    client.verifyIdToken({ idToken, audience: ["other", "client"] }),
  ]);
  expect(ticket).toBeInstanceOf(LoginTicket);
  expect(ticket.getUserId()).toBe("123");
  expect(ticket.getPayload()).toEqual(claims);
  expect(ticket.getAttributes()).toEqual({ payload: claims, envelope: ticket.getEnvelope() });
  expect(fetcher).toHaveBeenCalledExactlyOnceWith(
    "https://www.googleapis.com/oauth2/v3/certs",
    expect.objectContaining({ redirect: "manual", signal: expect.any(AbortSignal) }),
  );
  const callback = vi.fn();
  expect(
    client.verifyIdToken({ idToken: await sign({ iss: "accounts.google.com" }) }, callback),
  ).toBeUndefined();
  await vi.waitFor(() =>
    expect(callback).toHaveBeenCalledExactlyOnceWith(null, expect.any(LoginTicket)),
  );
  expect(fetcher).toHaveBeenCalledOnce();
});

it.each([
  { iss: "other" },
  { aud: "other" },
  { sub: "" },
  { exp: now - 1 },
  { iat: now + 900 },
  { nbf: now + 60 },
  { exp: "tomorrow" },
  { email_verified: "false" },
])("rejects invalid claims %o", async (changes) => {
  const client = new OAuth2Client({ fetch: vi.fn<typeof fetch>().mockResolvedValue(keys()) });
  await expect(
    client.verifyIdToken({ idToken: await sign(changes), audience: "client" }),
  ).rejects.toThrow("Invalid Google ID token");
});

it("requires audience and enforces maxExpiry, signing algorithm and signature", async () => {
  const client = new OAuth2Client({ fetch: vi.fn<typeof fetch>().mockResolvedValue(keys()) });
  const idToken = await sign();
  await expect(client.verifyIdToken({ idToken })).rejects.toThrow("client ID");
  await expect(
    client.verifyIdToken({ idToken, audience: "client", maxExpiry: 60 }),
  ).rejects.toThrow("Invalid");
  const changed = idToken.split(".");
  changed[1] = encode({ ...claims, sub: "456" });
  for (const value of ["invalid", changed.join("."), await sign({}, "one", "other")]) {
    const callback = vi.fn();
    client.verifyIdToken({ idToken: value, audience: "client" }, callback);
    await vi.waitFor(() => expect(callback).toHaveBeenCalledExactlyOnceWith(expect.any(Error)));
    expect(callback.mock.calls[0][0].message).not.toContain(value);
  }
});

it("honors cache age, coalesces refreshes and updates rotated keys", async () => {
  const clock = vi.spyOn(Date, "now").mockReturnValue(now * 1000);
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(keys("one", "max-age=180", 30))
    .mockResolvedValueOnce(keys("two", "max-age=180", 30))
    .mockResolvedValueOnce(keys("two"));
  const client = new OAuth2Client({ clientId: "client", fetch: fetcher });
  await client.verifyIdToken({ idToken: await sign() });
  const options = { idToken: await sign({}, "two") };
  await expect(client.verifyIdToken(options)).rejects.toThrow("Invalid");
  expect(fetcher).toHaveBeenCalledOnce();
  clock.mockReturnValue((now + 61) * 1000);
  await Promise.all([client.verifyIdToken(options), client.verifyIdToken(options)]);
  expect(fetcher).toHaveBeenCalledTimes(2);
  clock.mockReturnValue((now + 212) * 1000);
  await client.verifyIdToken(options);
  expect(fetcher).toHaveBeenCalledTimes(3);
});

it("recovers from a stalled or failed key fetch and respects no-store", async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockImplementationOnce(() => new Promise(() => {}))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(keys("one", "no-store, max-age=600"))
    .mockResolvedValueOnce(keys());
  const client = new OAuth2Client({ clientId: "client", fetch: fetcher, tokenTimeoutMillis: 30 });
  const options = { idToken: await sign() };
  await expect(client.verifyIdToken(options)).rejects.toMatchObject({ name: "TimeoutError" });
  await expect(client.verifyIdToken(options)).rejects.toThrow("signing keys");
  await client.verifyIdToken(options);
  await client.verifyIdToken(options);
  expect(fetcher).toHaveBeenCalledTimes(4);
});

function keys(kid = "one", cache = "max-age=3600", age = 0) {
  return Response.json(
    { keys: [{ ...publicKey, kid, use: "sig", alg: "RS256" }] },
    { headers: { "cache-control": cache, age: String(age) } },
  );
}
async function sign(changes: object = {}, kid = "one", alg = "RS256") {
  const input = encode({ kid, alg }) + "." + encode({ ...claims, ...changes });
  return (
    input +
    "." +
    base64url(
      new Uint8Array(
        await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, encoder.encode(input)),
      ),
    )
  );
}
function encode(value: object) {
  return base64url(encoder.encode(JSON.stringify(value)));
}

it("a late key download cannot clear a replacement or replace its cache", async () => {
  const first = Promise.withResolvers<Response>();
  const second = Promise.withResolvers<Response>();
  const fetcher = vi
    .fn<typeof fetch>()
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise);
  const clock = vi.spyOn(Date, "now").mockReturnValue(now * 1000);
  const client = new OAuth2Client({ clientId: "client", fetch: fetcher, tokenTimeoutMillis: 1000 });
  const options = { idToken: await sign() };
  const original = client.verifyIdToken(options);
  clock.mockReturnValue(now * 1000 + 1100);
  const fresh = client.verifyIdToken(options);
  first.resolve(keys("retired"));
  await expect(original).rejects.toThrow("superseded");
  const joined = client.verifyIdToken(options);
  second.resolve(keys());
  for (const result of await Promise.all([fresh, joined])) expect(result.getUserId()).toBe("123");
  expect((await client.verifyIdToken(options)).getUserId()).toBe("123");
  expect(fetcher).toHaveBeenCalledTimes(2);
});
