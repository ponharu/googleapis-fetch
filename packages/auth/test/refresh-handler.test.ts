import { afterEach, expect, it, vi } from "vitest";
import { GoogleAuth, JWT, OAuth2Client } from "../src/index.js";

const url = "https://www.googleapis.com/drive/v3/files";
afterEach(() => vi.useRealTimers());

it("uses a handler at the refresh boundary, caches the result and emits no exchange event", async () => {
  vi.useFakeTimers();
  const client = new OAuth2Client({ quotaProjectId: "billing" });
  const auth = new GoogleAuth({ authClient: client });
  const notify = vi.fn();
  client.on("tokens", notify);
  client.setCredentials({ access_token: "old", expiry_date: Date.now() + 300001 });
  client.refreshHandler = vi.fn(async () => ({ ...fresh("new"), refresh_token: "ignored" }));
  expect(await auth.getAccessToken()).toBe("old");
  vi.advanceTimersByTime(1);
  const headers = await auth.getRequestHeaders();
  expect(headers.get("authorization")).toBe("Bearer new");
  expect(headers.get("x-goog-user-project")).toBe("billing");
  expect(await auth.getAccessToken()).toBe("new");
  expect(client.credentials).toEqual(fresh("new"));
  expect(client.refreshHandler).toHaveBeenCalledOnce();
  expect(notify).not.toHaveBeenCalled();
});

it("keeps JWT and explicit token exchanges independent of the handler", async () => {
  const handler = vi.fn(async () => fresh("unused"));
  const client = new OAuth2Client();
  client.refreshHandler = handler;
  await expect(client.refreshAccessToken()).rejects.toThrow("No refresh token");
  const jwt = new JWT();
  jwt.refreshHandler = handler;
  await expect(jwt.authorize()).rejects.toThrow("JWT requires");
  expect(handler).not.toHaveBeenCalled();
});

it("returns each handler result while retaining the newest successful call", async () => {
  const client = new OAuth2Client();
  const first = Promise.withResolvers<ReturnType<typeof fresh>>();
  const handler = vi.fn(async () => fresh("second")).mockReturnValueOnce(first.promise);
  client.refreshHandler = handler;
  const pending = client.getAccessToken();
  client.refreshHandler = handler;
  expect(await client.getAccessToken()).toEqual({ token: "second" });
  first.resolve(fresh("first"));
  expect(await pending).toEqual({ token: "first" });
  expect(await client.getAccessToken()).toEqual({ token: "second" });
  expect(handler).toHaveBeenCalledTimes(2);
});

it.each(["credentials", "mutation", "handler"])(
  "rejects stale results after replacing %s",
  async (mode) => {
    const client = new OAuth2Client();
    const pending = Promise.withResolvers<ReturnType<typeof fresh>>();
    client.refreshHandler = () => pending.promise;
    const request = client.getRequestHeaders();
    if (mode === "credentials") client.setCredentials(fresh("next"));
    if (mode === "mutation") client.credentials.access_token = "next";
    if (mode === "handler") client.refreshHandler = async () => fresh("next");
    pending.resolve(fresh("late"));
    await expect(request).rejects.toThrow("Credentials changed");
    expect(await client.getAccessToken()).toEqual({ token: "next" });
  },
);

it.each([
  null,
  {},
  { ...fresh(""), access_token: 1 },
  fresh(" "),
  fresh("bad\nvalue"),
  { access_token: "bad" },
  { access_token: "bad", expiry_date: "123" },
  { access_token: "bad", expiry_date: Infinity },
  { access_token: "bad", expiry_date: 1 },
])("rejects malformed handler credentials %# without caching", async (result) => {
  const client = new OAuth2Client();
  client.refreshHandler = async () => result as ReturnType<typeof fresh>;
  await expect(client.getAccessToken()).rejects.toThrow("refreshHandler");
  expect(client.credentials).toEqual({});
});

it("propagates a handler failure and retries on the next call", async () => {
  const client = new OAuth2Client();
  const error = new Error("provider unavailable");
  client.refreshHandler = vi.fn(async () => fresh("next")).mockRejectedValueOnce(error);
  await expect(client.getAccessToken()).rejects.toBe(error);
  expect(await client.getAccessToken()).toEqual({ token: "next" });
});

it("discards late results after the token deadline", async () => {
  vi.useFakeTimers();
  const client = new OAuth2Client({ tokenTimeoutMillis: 100 });
  const pending = Promise.withResolvers<ReturnType<typeof fresh>>();
  client.refreshHandler = () => pending.promise;
  const failure = expect(client.getAccessToken()).rejects.toMatchObject({ name: "TimeoutError" });
  await vi.advanceTimersByTimeAsync(100);
  await failure;
  pending.resolve(fresh("late"));
  await vi.advanceTimersByTimeAsync(1);
  expect(client.credentials).toEqual({});
});

it("stops waiting on caller cancellation without sending the API request", async () => {
  const fetcher = vi.fn<typeof fetch>();
  const client = new OAuth2Client({ fetch: fetcher });
  const pending = Promise.withResolvers<ReturnType<typeof fresh>>();
  const started = Promise.withResolvers<void>();
  client.refreshHandler = () => {
    started.resolve();
    return pending.promise;
  };
  const controller = new AbortController();
  const request = client.request({ url, signal: controller.signal });
  await started.promise;
  controller.abort();
  await expect(request).rejects.toMatchObject({ name: "AbortError" });
  pending.resolve(fresh("late"));
  await vi.waitFor(() => expect(client.credentials.access_token).toBe("late"));
  expect(fetcher).not.toHaveBeenCalled();
});

it.each([401, 403])("does not replay writes after HTTP %i", async (status) => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({}, { status }));
  const client = new OAuth2Client({ fetch: fetcher });
  client.refreshHandler = vi.fn(async () => fresh("new"));
  await expect(client.request({ url, method: "POST", data: {} })).rejects.toMatchObject({
    response: { status },
  });
  expect(client.refreshHandler).toHaveBeenCalledOnce();
  expect(fetcher).toHaveBeenCalledOnce();
});

function fresh(access_token: string) {
  return { access_token, expiry_date: Date.now() + 3600000 };
}
