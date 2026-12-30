import { afterEach, expect, it, vi } from "vitest";
import { GoogleAuth, JWT, OAuth2Client } from "../src/index.js";

afterEach(() => vi.restoreAllMocks());

it("shares a failed exchange, then preserves a rotated refresh token across retries", async () => {
  const exchange = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ error: "temporarily_unavailable" }, { status: 503 }))
    .mockResolvedValueOnce(
      Response.json({ access_token: "next", refresh_token: "rotated", expires_in: 3600 }),
    )
    .mockResolvedValueOnce(Response.json({ access_token: "last", expires_in: 3600 }));
  const client = new OAuth2Client({ fetch: exchange });
  client.setCredentials({ refresh_token: "initial" });
  const notify = vi.fn();
  client.on("tokens", notify);
  const pending = await Promise.allSettled([client.getAccessToken(), client.getRequestHeaders()]);
  expect(pending.map((r) => r.status)).toEqual(["rejected", "rejected"]);
  expect(notify).not.toHaveBeenCalled();
  expect(exchange).toHaveBeenCalledOnce();
  await client.getAccessToken();
  expect(notify).toHaveBeenCalledOnce();
  client.off("tokens", notify);
  await client.refreshAccessToken();
  expect(notify).toHaveBeenCalledOnce();
  const form = exchange.mock.calls[2][1]?.body;
  if (!(form instanceof URLSearchParams)) throw new Error("Missing form");
  expect(form.get("refresh_token")).toBe("rotated");
  expect(client.credentials.refresh_token).toBe("rotated");
});

it.each([0, -1, "3600"])(
  "rejects invalid expires_in %j without replacing credentials",
  async (expires_in) => {
    const client = new OAuth2Client({
      fetch: vi
        .fn<typeof fetch>()
        .mockResolvedValue(Response.json({ access_token: "next", expires_in })),
    });
    client.setCredentials({ refresh_token: "initial" });
    await expect(client.getAccessToken()).rejects.toMatchObject({
      error: "invalid_token_response",
    });
    expect(client.credentials).toEqual({ refresh_token: "initial" });
  },
);

it("uses an explicitly supplied token without expiry until credentials are replaced", async () => {
  const exchange = vi.fn<typeof fetch>();
  const authClient = new OAuth2Client({ fetch: exchange });
  const auth = new GoogleAuth({ authClient, projectId: "demo" });
  authClient.setCredentials({ access_token: "first", refresh_token: "unused" });
  expect(await auth.getAccessToken()).toBe("first");
  authClient.setCredentials({ access_token: "second" });
  expect((await auth.getRequestHeaders()).get("authorization")).toBe("Bearer second");
  expect(await auth.getProjectId()).toBe("demo");
  expect(exchange).not.toHaveBeenCalled();
});

it.each(["fetch", "body"])("bounds a shared stalled %s and ignores late results", async (stage) => {
  vi.useFakeTimers();
  try {
    let finish!: () => void;
    const stalled = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const exchange = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(async () => {
        if (stage === "fetch") await stalled;
        return new Response(
          new ReadableStream({
            async start(controller) {
              await stalled;
              controller.enqueue(new TextEncoder().encode('{"access_token":"late"}'));
              controller.close();
            },
          }),
        );
      })
      .mockResolvedValueOnce(Response.json({ access_token: "fresh" }));
    const client = new OAuth2Client({ fetch: exchange, tokenTimeoutMillis: 100 });
    const listener = vi.fn();
    client.on("tokens", listener);
    client.setCredentials({ refresh_token: "refresh" });
    const results = Promise.allSettled([client.getAccessToken(), client.getRequestHeaders()]);
    await vi.advanceTimersByTimeAsync(100);
    expect(await results).toMatchObject(
      Array(2).fill({ status: "rejected", reason: { name: "TimeoutError" } }),
    );
    expect(exchange).toHaveBeenCalledOnce();
    expect(exchange.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(client.credentials).toEqual({ refresh_token: "refresh" });
    await client.getAccessToken();
    finish();
    await vi.advanceTimersByTimeAsync(1);
    expect(client.credentials.access_token).toBe("fresh");
    expect(listener).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

it("shares recovery for concurrent and late rejections but isolates replaced credentials", async () => {
  const exchange = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ access_token: "fresh", expires_in: 3600 }));
  const authClient = new OAuth2Client({ fetch: exchange });
  const auth = new GoogleAuth({ authClient });
  authClient.setCredentials({ access_token: "old", refresh_token: "refresh" });
  const url = new URL("https://example.org");
  const headers = await Promise.all(Array.from({ length: 4 }, () => auth.getRequestHeaders(url)));
  const retry = (previous: Headers) => auth.getRequestHeadersForRetry(url, previous);
  const concurrent = await Promise.all(headers.slice(0, 2).map(retry));
  for (const result of [...concurrent, await retry(headers[2])])
    expect(result?.get("authorization")).toBe("Bearer fresh");
  expect(await retry(await auth.getRequestHeaders(url))).toBeUndefined();
  authClient.setCredentials({ access_token: "old", refresh_token: "another" });
  expect(await retry(headers[3])).toBeUndefined();
  expect(exchange).toHaveBeenCalledOnce();
});

it("drops a retry if credentials are replaced during recovery", async () => {
  const client = new OAuth2Client({
    fetch: vi.fn<typeof fetch>().mockResolvedValue(Response.json({ access_token: "late" })),
  });
  client.setCredentials({ access_token: "old", refresh_token: "refresh" });
  const sent = await client.getRequestHeaders();
  const pending = client.getRequestHeadersForRetry(new URL("https://example.org"), sent);
  client.credentials = { access_token: "replacement" };
  await expect(pending).rejects.toThrow("Credentials changed");
  expect(client.credentials.access_token).toBe("replacement");
});

it("invalidates retries when tokens change in place before or during recovery", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ access_token: "late" }));
  const client = new OAuth2Client({ fetch: fetcher });
  client.setCredentials({ access_token: "old", refresh_token: "refresh" });
  const url = new URL("https://example.org");
  const first = await client.getRequestHeaders();
  client.credentials.refresh_token = "other";
  expect(await client.getRequestHeadersForRetry(url, first)).toBeUndefined();
  expect(fetcher).not.toHaveBeenCalled();
  const second = await client.getRequestHeaders();
  const pending = client.getRequestHeadersForRetry(url, second);
  client.credentials.access_token = "replacement";
  await expect(pending).rejects.toThrow("Credentials changed");
  expect(client.credentials.access_token).toBe("replacement");
});

it("retires an abandoned refresh without letting it overwrite a newer token", async () => {
  const first = Promise.withResolvers<Response>();
  const second = Promise.withResolvers<Response>();
  const fetcher = vi
    .fn<typeof fetch>()
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise);
  const clock = vi.spyOn(Date, "now").mockReturnValue(1000);
  const client = new OAuth2Client({ fetch: fetcher, tokenTimeoutMillis: 1000 });
  client.setCredentials({ refresh_token: "initial" });
  const listener = vi.fn();
  client.on("tokens", listener);
  const original = client.getAccessToken();
  clock.mockReturnValue(2100);
  const fresh = client.getAccessToken();
  first.resolve(Response.json({ access_token: "stale", refresh_token: "old" }));
  await expect(original).rejects.toThrow("Credentials changed");
  expect(listener).not.toHaveBeenCalled();
  const joined = client.getAccessToken();
  second.resolve(Response.json({ access_token: "new", refresh_token: "rotated" }));
  for (const result of await Promise.all([fresh, joined])) expect(result.token).toBe("new");
  expect(client.credentials.refresh_token).toBe("rotated");
  expect(listener).toHaveBeenCalledOnce();
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("does not start a JWT exchange when signing finishes after the deadline", async () => {
  const signature = Promise.withResolvers<ArrayBuffer>();
  const fetcher = vi.fn<typeof fetch>();
  vi.spyOn(crypto.subtle, "importKey").mockResolvedValue({} as CryptoKey);
  const sign = vi.spyOn(crypto.subtle, "sign").mockReturnValue(signature.promise);
  const jwt = new JWT({
    email: "test@example.org",
    key: "AA==",
    scopes: ["read"],
    fetch: fetcher,
    tokenTimeoutMillis: 20,
  });
  await expect(jwt.getAccessToken()).rejects.toMatchObject({ name: "TimeoutError" });
  expect(sign).toHaveBeenCalledOnce();
  signature.resolve(new ArrayBuffer(16));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(fetcher).not.toHaveBeenCalled();
});
