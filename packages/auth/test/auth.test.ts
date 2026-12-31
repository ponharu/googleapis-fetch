import { afterEach, expect, it, vi } from "vitest";
import { auth, GoogleAuth, OAuth2Client, JWT } from "../src/index.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each([
  [undefined, "alias"],
  ["", "alias"],
  ["preferred", "preferred"],
])("resolves OAuth options with camel-case value %s", async (value, expected) => {
  const fetcher = mockExchange();
  const client = new auth.OAuth2({
    client_id: "alias",
    client_secret: "alias-secret",
    redirect_uris: ["https://example.org/alias", "https://example.org/unused"],
    clientId: value,
    clientSecret: value && value + "-secret",
    redirectUri: value && "https://example.org/" + value,
  });
  const consent = new URL(client.generateAuthUrl()).searchParams;
  expect(consent.get("client_id")).toBe(expected);
  expect(consent.get("redirect_uri")).toBe("https://example.org/" + expected);
  expect(consent.has("client_secret")).toBe(false);
  await client.getToken("code");
  await client.getToken({
    code: "code",
    client_id: "override",
    redirect_uri: "https://example.org/override",
  });
  client.setCredentials({ refresh_token: "refresh" });
  await client.refreshAccessToken();
  const [exchange, override, refresh] = fetcher.mock.calls.map(([, init]) =>
    Object.fromEntries(init.body),
  );
  const credentials = { client_id: expected, client_secret: expected + "-secret" };
  expect(exchange).toMatchObject({
    ...credentials,
    redirect_uri: "https://example.org/" + expected,
  });
  expect(override).toMatchObject({
    client_id: "override",
    redirect_uri: "https://example.org/override",
  });
  expect(refresh).toMatchObject(credentials);
});

it("generates a consent URL and exchanges the corresponding PKCE verifier", async () => {
  const client = new auth.OAuth2("app", undefined, "https://example.org/callback");
  const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();
  expect(codeVerifier).toMatch(/^[\w-]{43,128}$/);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(codeVerifier));
  expect(codeChallenge).toBe(Buffer.from(hash).toString("base64url"));
  const url = new URL(
    client.generateAuthUrl({
      scope: ["a", "b"],
      state: "a&b",
      access_type: "offline",
      code_challenge: codeChallenge,
    }),
  );
  expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
  expect(Object.fromEntries(url.searchParams)).toEqual({
    scope: "a b",
    state: "a&b",
    response_type: "code",
    client_id: "app",
    redirect_uri: "https://example.org/callback",
    access_type: "offline",
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  });
  const fetcher = mockExchange();
  const { tokens } = await client.getToken({ code: "c+d", codeVerifier });
  expect(tokens.access_token).toBe("issued");
  expect(fetcher.mock.calls[0][0]).toBe("https://oauth2.googleapis.com/token");
  expect(Object.fromEntries(fetcher.mock.calls[0][1].body)).toEqual({
    grant_type: "authorization_code",
    code: "c+d",
    client_id: "app",
    redirect_uri: "https://example.org/callback",
    code_verifier: codeVerifier,
  });
});

it.each([-60000, NaN, Infinity, -Infinity])(
  "rejects an invalid refresh threshold of %s",
  (threshold) => {
    expect(() => new OAuth2Client({ eagerRefreshThresholdMillis: threshold })).toThrow(RangeError);
  },
);

it.each([undefined, 0])("refreshes at the configured boundary (%s ms)", async (threshold) => {
  const now = vi.spyOn(Date, "now").mockReturnValue(1000);
  const fetcher = mockExchange();
  const options = { eagerRefreshThresholdMillis: threshold };
  const client = new OAuth2Client(options);
  client.setCredentials({ access_token: "cached", expiry_date: 301001, refresh_token: "refresh" });
  options.eagerRefreshThresholdMillis = -60000;
  const boundary = threshold === undefined ? 1001 : 301001;
  now.mockReturnValue(boundary - 1);
  expect((await client.getAccessToken()).token).toBe("cached");
  now.mockReturnValue(boundary);
  expect((await client.getAccessToken()).token).toBe("issued");
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("shares refresh in flight, caches to the threshold, and retains the refresh token", async () => {
  const now = vi.spyOn(Date, "now").mockReturnValue(1000);
  const fetcher = mockExchange();
  const client = new OAuth2Client({ clientId: "app", eagerRefreshThresholdMillis: 100 });
  const onTokens = vi.fn();
  client.on("tokens", onTokens);
  client.setCredentials({ access_token: "expired", expiry_date: 0, refresh_token: "refresh" });
  const headers = await Promise.all([client.getRequestHeaders(), client.getRequestHeaders()]);
  expect(headers.map((h) => h.get("authorization"))).toEqual(["Bearer issued", "Bearer issued"]);
  expect(client.credentials).toMatchObject({ refresh_token: "refresh", expiry_date: 3601000 });
  expect(onTokens).toHaveBeenCalledTimes(1);
  now.mockReturnValue(3600899);
  await client.getAccessToken();
  expect(fetcher).toHaveBeenCalledTimes(1);
  now.mockReturnValue(3600900);
  await client.getAccessToken();
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(Object.fromEntries(fetcher.mock.calls[1][1].body)).toMatchObject({
    grant_type: "refresh_token",
    refresh_token: "refresh",
  });
});

it("rejects token endpoint redirects even when the body contains a token", async () => {
  const fetcher = mockExchange().mockResolvedValueOnce(
    Response.json(
      { access_token: "unexpected" },
      {
        status: 307,
        headers: { location: "https://example.org/redirect" },
      },
    ),
  );
  await expect(new OAuth2Client().getToken("code")).rejects.toMatchObject({
    name: "OAuth2Error",
    error: "invalid_token_response",
    status: 307,
  });
  expect(fetcher.mock.calls[0][1]).toMatchObject({ redirect: "manual" });
});

it("propagates OAuth errors and releases failed refreshes", async () => {
  mockExchange()
    .mockResolvedValueOnce(
      Response.json({ error: "invalid_grant", error_description: "revoked" }, { status: 400 }),
    )
    .mockResolvedValueOnce(new Response("bad gateway", { status: 502 }));
  const client = new GoogleAuth({
    credentials: {
      type: "authorized_user",
      client_id: "app",
      client_secret: "fixture",
      refresh_token: "refresh",
    },
  });
  await expect(client.getAccessToken()).rejects.toMatchObject({
    error: "invalid_grant",
    status: 400,
    error_description: "revoked",
  });
  await expect(client.getAccessToken()).rejects.toMatchObject({
    error: "invalid_token_response",
    status: 502,
  });
  await expect(client.getAccessToken()).resolves.toBe("issued");
});

it("allows listeners to store credentials without losing a successful refresh", async () => {
  mockExchange();
  const client = new OAuth2Client();
  client.setCredentials({ refresh_token: "refresh" });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  client.on("tokens", () => {
    throw new Error("listener failed");
  });
  client.on("tokens", (tokens) => client.setCredentials(tokens));
  expect((await client.getAccessToken()).token).toBe("issued");
  expect(client.credentials.refresh_token).toBe("refresh");
  expect(log).toHaveBeenCalledOnce();
});

it("does not overwrite replacement credentials with a late response", async () => {
  mockExchange();
  const client = new OAuth2Client();
  client.setCredentials({ refresh_token: "refresh" });
  const listener = vi.fn();
  client.on("tokens", listener);
  const pending = client.refreshAccessToken();
  client.setCredentials({ access_token: "replacement" });
  await expect(pending).rejects.toThrow("Credentials changed");
  expect(listener).not.toHaveBeenCalled();
  expect(await client.getAccessToken()).toEqual({ token: "replacement" });
});

it("exchanges a signed RS256 assertion with delegated subject and scoped claims", async () => {
  const fetcher = mockExchange();
  const keys = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  const key = Buffer.from(await crypto.subtle.exportKey("pkcs8", keys.privateKey)).toString(
    "base64",
  );
  const client = new GoogleAuth({
    credentials: {
      type: "service_account",
      client_email: "app@example.org",
      private_key: "-----BEGIN PRIVATE KEY-----\n" + key + "\n-----END PRIVATE KEY-----",
      private_key_id: "kid",
    },
    scopes: ["a", "b"],
    clientOptions: { subject: "user@example.org" },
  });
  expect(await client.getClient()).toBeInstanceOf(JWT);
  expect((await client.getRequestHeaders()).get("authorization")).toBe("Bearer issued");
  const scoped = auth.fromJSON({
    client_email: "app@example.org",
    private_key: "-----BEGIN PRIVATE KEY-----\n" + key + "\n-----END PRIVATE KEY-----",
  });
  scoped.scopes = ["assigned"];
  await scoped.authorize();
  const assertion = String(fetcher.mock.calls[1][1].body.get("assertion"));
  expect(JSON.parse(Buffer.from(assertion.split(".")[1], "base64url").toString()).scope).toBe(
    "assigned",
  );
  const form = fetcher.mock.calls[0][1].body;
  expect(form.get("grant_type")).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer");
  const [header, claims, signature] = String(form.get("assertion")).split(".");
  expect(JSON.parse(Buffer.from(header, "base64url").toString())).toEqual({
    alg: "RS256",
    typ: "JWT",
    kid: "kid",
  });
  const payload = JSON.parse(Buffer.from(claims, "base64url").toString());
  expect(payload).toMatchObject({
    iss: "app@example.org",
    scope: "a b",
    sub: "user@example.org",
    aud: "https://oauth2.googleapis.com/token",
    exp: payload.iat + 3600,
  });
  expect(
    await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      keys.publicKey,
      Buffer.from(signature, "base64url"),
      new TextEncoder().encode(header + "." + claims),
    ),
  ).toBe(true);
});

it("supports API keys and reports unsupported sources explicitly", async () => {
  const client = new auth.GoogleAuth({ apiKey: "key" });
  expect((await client.getRequestHeaders()).get("x-goog-api-key")).toBe("key");
  await expect(new GoogleAuth().getClient()).rejects.toThrow("discovery");
  await expect(new GoogleAuth({ keyFile: "file" }).getClient()).rejects.toThrow("File credentials");
  await expect(
    new GoogleAuth({ credentials: { type: "external_account" } }).getClient(),
  ).rejects.toThrow("Unsupported credential type");
});

function mockExchange() {
  const fetcher = vi.fn(async (_url: string, _init: { body: URLSearchParams }) =>
    Response.json({ access_token: "issued", expires_in: 3600 }),
  );
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

it.each([
  ["-----BEGIN RSA PRIVATE KEY-----", "PKCS#1"],
  ["-----BEGIN ENCRYPTED PRIVATE KEY-----", "Encrypted"],
  ["-----BEGIN PRIVATE KEY-----\\n", "line breaks"],
  ["-----BEGIN PRIVATE KEY-----\n!", "PKCS#8"],
  ["", "PKCS#8"],
])("diagnoses invalid key format %s without exposing key material", async (prefix, hint) => {
  const fetcher = vi.fn<typeof fetch>();
  const client = new JWT({
    email: "app@example.org",
    scopes: ["scope"],
    key: prefix + "sensitiveDataAAA",
    fetch: fetcher,
  });
  const result = client.authorize();
  await expect(result).rejects.toThrow(hint);
  await expect(result).rejects.not.toThrow("sensitiveDataAAA");
  expect(fetcher).not.toHaveBeenCalled();
});
