import { expect, it, vi } from "vitest";
import { AuthPlus, GoogleAuth, OAuth2Client } from "../src/index.js";

const url = new URL("https://www.googleapis.com/drive/v3/files");

it("uses the supplied client's transport and Google API restrictions", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ files: [] }));
  const authClient = new OAuth2Client({ fetch: fetcher });
  authClient.setCredentials({ access_token: "current" });
  const auth = new GoogleAuth({ authClient });
  await expect(auth.request({ url: "https://example.org" })).rejects.toThrow("Google API URL");
  const response = await auth.request<{ files: unknown[] }>({ url });
  expect(response.data.files).toEqual([]);
  expect(response).toMatchObject({ ok: true, redirected: false, type: "default", url: "" });
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(new Headers(fetcher.mock.calls[0][1]?.headers).get("authorization")).toBe(
    "Bearer current",
  );
});

it("adds API key credentials to the same options and Headers, overriding conflicts", async () => {
  const auth = new GoogleAuth({ apiKey: "current" });
  const headers = new Headers({ "X-Goog-Api-Key": "stale", trace: "keep" });
  const options = { url, headers };
  const result = await auth.authorizeRequest(options);
  expect(result).toBe(options);
  expect(result.headers).toBe(headers);
  expect(Object.fromEntries(headers)).toEqual({ "x-goog-api-key": "current", trace: "keep" });
  expect((await auth.authorizeRequest()).headers.get("x-goog-api-key")).toBe("current");
});

it("requires explicit credentials for both methods", async () => {
  const auth = new GoogleAuth();
  await expect(auth.request({ url })).rejects.toThrow("Supply exactly one");
  await expect(auth.authorizeRequest()).rejects.toThrow("Supply exactly one");
});

it("uses the configured transport with API key credentials", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ files: [] }));
  const auth = new GoogleAuth({ apiKey: "current", clientOptions: { fetch: fetcher } });
  const { data } = await auth.request<{ files: unknown[] }>({ url });
  expect(data.files).toEqual([]);
  expect(fetcher).toHaveBeenCalledOnce();
  expect(new Headers(fetcher.mock.calls[0][1]?.headers).get("x-goog-api-key")).toBe("current");
});

it("returns only the service account credential fields without signing or fetching", async () => {
  const fields = {
    client_email: "app@example.org",
    private_key: "synthetic",
    universe_domain: "googleapis.com",
  };
  const fetcher = vi.fn<typeof fetch>();
  const auth = new GoogleAuth({
    credentials: {
      ...fields,
      type: "service_account",
      private_key_id: "kid",
      project_id: "project",
    },
    clientOptions: { fetch: fetcher },
  });
  const credentials = await auth.getCredentials();
  expect(credentials).toStrictEqual(fields);
  credentials.private_key = "changed";
  const callback = vi.fn();
  expect(auth.getCredentials(callback)).toBeUndefined();
  await vi.waitFor(() => expect(callback).toHaveBeenCalledWith(null, fields));
  expect(fetcher).not.toHaveBeenCalled();
});

it("does not return authorized user secrets or tokens", async () => {
  const auth = new GoogleAuth({
    credentials: {
      type: "authorized_user",
      client_id: "example",
      client_secret: "synthetic",
      refresh_token: "synthetic",
    },
  });
  await expect(auth.getCredentials()).resolves.toStrictEqual({
    client_email: undefined,
    private_key: undefined,
    universe_domain: undefined,
  });
});

it("validates explicit credentials and never discovers credentials for other clients", async () => {
  await expect(new GoogleAuth({ apiKey: "example" }).getCredentials()).rejects.toThrow(
    "explicit JSON",
  );
  await expect(new GoogleAuth({ authClient: new OAuth2Client() }).getCredentials()).rejects.toThrow(
    "explicit JSON",
  );
  const auth = new GoogleAuth({ credentials: { type: "service_account" } });
  const callback = vi.fn();
  auth.getCredentials(callback);
  await vi.waitFor(() =>
    expect(callback).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining("client_email") }),
    ),
  );
});

it("sends JSON to a Google API without a generated client", async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValue(Response.json({ documentSentiment: { score: 0.75 } }));
  const authClient = new OAuth2Client({ fetch: fetcher });
  authClient.setCredentials({ access_token: "current" });
  const auth = new GoogleAuth({ authClient });
  const url = "https://language.googleapis.com/v1/documents:analyzeSentiment";
  const body = { document: { type: "PLAIN_TEXT", content: "Hello" } };
  const { data } = await auth.request<{ documentSentiment: { score: number } }>({
    method: "POST",
    url,
    data: body,
  });
  expect(data.documentSentiment.score).toBe(0.75);
  const [target, init] = fetcher.mock.calls[0];
  expect(target instanceof Request ? target.url : target.toString()).toBe(url);
  expect(init).toMatchObject({ method: "POST", body: JSON.stringify(body), redirect: "manual" });
  expect(new Headers(init?.headers).get("authorization")).toBe("Bearer current");
});

it.each([
  { type: "authorized_user", client_id: "app", client_secret: "test", refresh_token: "refresh" },
  { type: "service_account", client_email: "app@example.org", private_key: "test" },
])("keeps quota projects isolated for $type credentials", async (credentials) => {
  const auth = new GoogleAuth({ clientOptions: { quotaProjectId: "default" } });
  const client = auth.fromJSON({ ...credentials, quota_project_id: "explicit" });
  const other = auth.fromJSON(credentials);
  client.setCredentials({ access_token: "token" });
  other.setCredentials({ access_token: "token" });
  expect((await client.getRequestHeaders()).get("x-goog-user-project")).toBe("explicit");
  expect((await other.getRequestHeaders()).get("x-goog-user-project")).toBe("default");
});

it("preserves a caller quota header without a configured quota project", async () => {
  vi.stubEnv("GOOGLE_CLOUD_QUOTA_PROJECT", "environment");
  try {
    const client = new OAuth2Client();
    client.setCredentials({ access_token: "token" });
    const auth = new GoogleAuth({ authClient: client, projectId: "resource" });
    expect((await auth.getRequestHeaders()).has("x-goog-user-project")).toBe(false);
    const { headers } = await auth.authorizeRequest({
      headers: { "X-Goog-User-Project": "caller" },
    });
    expect(headers.get("x-goog-user-project")).toBe("caller");
  } finally {
    vi.unstubAllEnvs();
  }
});

it("keeps AuthPlus defaults separate from concurrent explicit clients", async () => {
  const auth = new AuthPlus({ apiKey: "default" });
  const original = await auth.getClient();
  const clients = await Promise.all([
    auth.getClient({ apiKey: "one" }),
    auth.getClient({ apiKey: "two" }),
    Promise.resolve(auth.fromAPIKey("three")),
  ]);
  expect(
    await Promise.all(
      clients.map(async (client) => (await client.getRequestHeaders()).get("x-goog-api-key")),
    ),
  ).toEqual(["one", "two", "three"]);
  expect(await auth.getClient()).toBe(original);
  expect((await auth.getRequestHeaders()).get("x-goog-api-key")).toBe("default");
});

it("preserves API key authentication when creating a scoped client", async () => {
  const auth = new AuthPlus();
  const client = auth.fromAPIKey("sample");
  const scoped = client.createScoped(["example"]);
  expect(scoped).not.toBe(client);
  expect((await scoped.getRequestHeaders()).get("x-goog-api-key")).toBe("sample");
  await expect(scoped.getAccessToken()).rejects.toThrow("API keys");
});

it("does not attempt a token refresh for API key headers", async () => {
  const client = new AuthPlus().fromAPIKey("sample");
  const headers = await client.getRequestHeaders();
  expect(
    await client.getRequestHeadersForRetry(new URL("https://example.org"), headers),
  ).toBeUndefined();
});

it("prefers scopes configured on the provider when importing a service account", () => {
  const auth = new AuthPlus({ scopes: ["provider"] });
  const jwt = auth.fromJSON(
    { type: "service_account", client_email: "app@example.org", private_key: "synthetic" },
    { scopes: ["method"] },
  );
  expect(jwt.scopes).toEqual(["provider"]);
});
