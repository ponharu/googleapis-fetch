import { afterEach, expect, it, vi } from "vitest";
import {
  ApiError,
  createService,
  type ClientOptions,
  type Method,
  type StandardParameters,
} from "../src/index.js";

function service(options: ClientOptions) {
  type Call = Method<StandardParameters, unknown>;
  return createService<{ get: Call; create: Call }>(
    {
      rootUrl: "https://api.example/",
      methods: {
        get: { path: "v1", httpMethod: "GET" },
        create: { path: "v1", httpMethod: "POST" },
      },
    },
    options,
  );
}

afterEach(() => {
  vi.useRealTimers();
});

it("respects Retry-After and bounds retries", async () => {
  vi.useFakeTimers();
  const fetcher = vi.fn(
    async () => new Response("busy", { status: 429, headers: { "retry-after": "2" } }),
  );
  const result = service({ fetch: fetcher, retryConfig: { retry: 1 } }).get();
  const check = expect(result).rejects.toMatchObject({ status: 429, response: { data: "busy" } });
  await vi.advanceTimersByTimeAsync(1999);
  expect(fetcher).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  await check;
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("retries transient network failures only on reads", async () => {
  const fetcher = vi
    .fn(async () => Response.json({ ok: true }))
    .mockRejectedValueOnce(new TypeError("network"));
  const client = service({ fetch: fetcher, retryConfig: { retryDelay: 0 } });
  await expect(client.get()).resolves.toMatchObject({ data: { ok: true } });
  fetcher.mockRejectedValueOnce(new TypeError("network"));
  await expect(client.create()).rejects.toThrow("network");
  expect(fetcher).toHaveBeenCalledTimes(3);
});

it("reports structured failures on binary downloads without retrying a mutation", async () => {
  const errors = [{ reason: "quota" }];
  const fetcher = vi.fn(async () =>
    Response.json({ error: { message: "quota exceeded", errors } }, { status: 503 }),
  );
  const client = service({ fetch: fetcher });
  await expect(client.create({}, { responseType: "stream" })).rejects.toMatchObject({
    name: "ApiError",
    message: "quota exceeded",
    errors,
    code: 503,
  });
  await expect(
    client.get({}, { responseType: "arraybuffer", retry: false }),
  ).rejects.toBeInstanceOf(ApiError);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("cancels pending retry delays", async () => {
  vi.useFakeTimers();
  const controller = new AbortController();
  const fetcher = vi.fn(async () => new Response("busy", { status: 503 }));
  const pending = service({ fetch: fetcher, signal: controller.signal }).get();
  await vi.advanceTimersByTimeAsync(1);
  controller.abort();
  await expect(pending).rejects.toBe(controller.signal.reason);
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("applies the timeout while credentials are pending", async () => {
  const fetcher = vi.fn();
  const auth = { getRequestHeaders: () => new Promise<Headers>(() => {}) };
  await expect(service({ fetch: fetcher, auth, timeout: 10 }).get()).rejects.toMatchObject({
    name: "TimeoutError",
  });
  expect(fetcher).not.toHaveBeenCalled();
});

it("retains the client signal and endpoint when overrides are undefined", async () => {
  const controller = new AbortController();
  const client = service({
    rootUrl: undefined,
    signal: controller.signal,
    fetch: async (url, init) => {
      expect(url.href).toBe("https://api.example/v1");
      expect(init.signal).toBe(controller.signal);
      return Response.json({});
    },
  });
  await client.get({}, { signal: undefined, rootUrl: undefined });
});

it("retries even if the failed response cannot be drained", async () => {
  const fetcher = vi
    .fn(async () => Response.json({ ok: true }))
    .mockResolvedValueOnce(
      new Response(
        new ReadableStream({
          cancel() {
            throw new Error("closed");
          },
        }),
        { status: 503 },
      ),
    );
  await expect(
    service({ fetch: fetcher, retryConfig: { retryDelay: 0 } }).get(),
  ).resolves.toMatchObject({ data: { ok: true } });
});

it("resolves conditional reads without retrying and preserves the cache validator", async () => {
  const fetcher = vi.fn(async () => new Response(null, { status: 304, headers: { etag: '"v1"' } }));
  const client = service({ fetch: fetcher });
  const res = await client.get({ headers: { "If-None-Match": '"v1"' } });
  expect(res.status).toBe(304);
  expect(res.data).toBe("");
  expect(res.headers.get("etag")).toBe('"v1"');
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect((await client.get({}, { responseType: "arraybuffer" })).data.byteLength).toBe(0);
  expect((await client.get({}, { responseType: "stream" })).data).toBeNull();
  await expect(
    service({ fetch: async () => new Response(null, { status: 302 }) }).get(),
  ).rejects.toMatchObject({ status: 302 });
});
