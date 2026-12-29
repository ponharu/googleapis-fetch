import { expect, it, vi } from "vitest";
import { auth, OAuth2Client, OAuth2Error } from "../src/index.js";

it("keeps explicit clients isolated across calls", async () => {
  await expect(auth.getClient()).rejects.toThrow("discovery");
  const client = await auth.getClient({ apiKey: "key" });
  expect((await client.getRequestHeaders()).get("x-goog-api-key")).toBe("key");
  const authClient = new OAuth2Client();
  expect(await auth.getClient({ authClient })).toBe(authClient);
  await expect(auth.getClient()).rejects.toThrow("discovery");
});

it("looks up the given token and normalizes its scopes and expiry", async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValue(
      Response.json({ aud: "app", scope: "read write", expires_in: "60", email_verified: true }),
    );
  const client = new OAuth2Client({ fetch: fetcher });
  const before = Date.now();
  const info = await client.getTokenInfo("access");
  expect(info).toEqual({
    aud: "app",
    scopes: ["read", "write"],
    expiry_date: expect.any(Number),
    email_verified: true,
  });
  expect(info.expiry_date).toBeGreaterThanOrEqual(before + 60000);
  expect(info.expiry_date).toBeLessThanOrEqual(Date.now() + 60000);
  expect(fetcher).toHaveBeenCalledWith(
    "https://oauth2.googleapis.com/tokeninfo",
    expect.objectContaining({
      method: "POST",
      redirect: "manual",
      headers: expect.objectContaining({ authorization: "Bearer access" }),
    }),
  );
});

it("revokes the supplied token separately from clearing and revoking current credentials", async () => {
  const response = new Response(null, { status: 204 });
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response);
  const client = new OAuth2Client({ fetch: fetcher });
  client.setCredentials({ access_token: "current", refresh_token: "refresh" });
  expect(await client.revokeToken("other+")).toBe(response);
  expect(client.credentials.access_token).toBe("current");
  const callback = vi.fn();
  expect(client.revokeCredentials(callback)).toBeUndefined();
  expect(client.credentials).toEqual({});
  await vi.waitFor(() => expect(callback).toHaveBeenCalledExactlyOnceWith(null, response));
  expect(
    fetcher.mock.calls.map(([url, init]) => [
      url,
      init?.method,
      init?.redirect,
      init?.body instanceof URLSearchParams ? init.body.toString() : undefined,
    ]),
  ).toEqual([
    ["https://oauth2.googleapis.com/revoke", "POST", "manual", "token=other%2B"],
    ["https://oauth2.googleapis.com/revoke", "POST", "manual", "token=current"],
  ]);
  await expect(client.revokeCredentials()).rejects.toThrow("No access token");
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("surfaces OAuth errors to promises and callbacks without restoring revoked credentials", async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockImplementation(async () => Response.json({ error: "invalid_token" }, { status: 400 }));
  const client = new OAuth2Client({ fetch: fetcher });
  client.setCredentials({ access_token: "current" });
  await expect(client.getTokenInfo("other")).rejects.toMatchObject({
    status: 400,
    error: "invalid_token",
  });
  const callback = vi.fn();
  expect(client.revokeToken("other", callback)).toBeUndefined();
  await vi.waitFor(() => expect(callback).toHaveBeenCalledExactlyOnceWith(expect.any(OAuth2Error)));
  await expect(client.revokeCredentials()).rejects.toMatchObject({
    status: 400,
    error: "invalid_token",
  });
  expect(client.credentials).toEqual({});
});

it("normalizes a string email verification flag", async () => {
  const client = new OAuth2Client({
    fetch: vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json({ aud: "app", scope: "read", expires_in: 60, email_verified: "false" }),
      ),
  });
  expect((await client.getTokenInfo("token")).email_verified).toBe(false);
});
