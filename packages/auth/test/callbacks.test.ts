import { expect, expectTypeOf, it, vi } from "vitest";
import { GoogleAuth, JWT, OAuth2Client, OAuth2Error } from "../src/index.js";

it.each(["code", { code: "code", codeVerifier: "verifier" }])(
  "passes tokens and the response to the getToken callback for %j",
  async (input) => {
    const tokens = { access_token: "access" };
    const response = Response.json(tokens);
    const client = new OAuth2Client({ fetch: vi.fn<typeof fetch>().mockResolvedValue(response) });
    const callback = vi.fn();
    expect(client.getToken(input, callback)).toBeUndefined();
    await vi.waitFor(() =>
      expect(callback).toHaveBeenCalledExactlyOnceWith(null, tokens, response),
    );
  },
);

it("reports a failed code exchange once with a null token", async () => {
  const client = new OAuth2Client({
    fetch: vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ error: "invalid_grant" }, { status: 400 })),
  });
  const callback = vi.fn();
  client.getToken("code", callback);
  await vi.waitFor(() =>
    expect(callback).toHaveBeenCalledExactlyOnceWith(expect.any(OAuth2Error), null, undefined),
  );
});

it("shares a refresh between callbacks and promises, then returns the cached access token", async () => {
  const response = Response.json({ access_token: "next" });
  const exchange = vi.fn<typeof fetch>().mockResolvedValue(response);
  const client = new OAuth2Client({ fetch: exchange });
  client.setCredentials({ refresh_token: "refresh" });
  const refresh = vi.fn();
  const access = vi.fn();
  expect(client.refreshAccessToken(refresh)).toBeUndefined();
  expect(client.getAccessToken(access)).toBeUndefined();
  await client.getAccessToken();
  expect(exchange).toHaveBeenCalledOnce();
  expect(refresh).toHaveBeenCalledExactlyOnceWith(
    null,
    { access_token: "next", refresh_token: "refresh" },
    response,
  );
  expect(access).toHaveBeenCalledExactlyOnceWith(null, "next", response);
  const cached = vi.fn();
  client.getAccessToken(cached);
  await client.getAccessToken();
  expect(cached).toHaveBeenCalledExactlyOnceWith(null, "next", undefined);
  expect(exchange).toHaveBeenCalledOnce();
});

it("reports the shared refresh failure once to each callback", async () => {
  const failure = new Error("offline");
  const exchange = vi.fn<typeof fetch>().mockRejectedValue(failure);
  const client = new OAuth2Client({ fetch: exchange });
  client.setCredentials({ refresh_token: "refresh" });
  const refresh = vi.fn();
  const access = vi.fn();
  client.refreshAccessToken(refresh);
  client.getAccessToken(access);
  await expect(client.getAccessToken()).rejects.toBe(failure);
  expect(exchange).toHaveBeenCalledOnce();
  expect(refresh).toHaveBeenCalledExactlyOnceWith(failure);
  expect(access).toHaveBeenCalledExactlyOnceWith(failure);
});

it("reports the API key restriction through the access token callback", async () => {
  const client = await new GoogleAuth({ apiKey: "key" }).getClient();
  const callback = vi.fn();
  expect(client.getAccessToken(callback)).toBeUndefined();
  await expect(client.getAccessToken()).rejects.toThrow("API keys cannot issue access tokens");
  expect(callback).toHaveBeenCalledExactlyOnceWith(expect.any(Error));
});

it("passes either the JWT credentials or an authorization error once", async () => {
  const client = new JWT();
  const failure = vi.fn();
  expect(client.authorize(failure)).toBeUndefined();
  await expect(client.authorize()).rejects.toThrow("JWT requires");
  expect(failure).toHaveBeenCalledExactlyOnceWith(expect.any(Error));
  client.setCredentials({ access_token: "access" });
  const success = vi.fn();
  client.authorize(success);
  const credentials = await client.authorize();
  expect(success).toHaveBeenCalledExactlyOnceWith(null, credentials);
});

it("retains promise return types for consumers using ReturnType", () => {
  expectTypeOf<ReturnType<OAuth2Client["getToken"]>>().toExtend<Promise<unknown>>();
  expectTypeOf<ReturnType<OAuth2Client["refreshAccessToken"]>>().toExtend<Promise<unknown>>();
  expectTypeOf<ReturnType<OAuth2Client["getAccessToken"]>>().toExtend<Promise<unknown>>();
  expectTypeOf<ReturnType<JWT["authorize"]>>().toExtend<Promise<unknown>>();
});
