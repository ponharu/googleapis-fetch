import { afterEach, expect, it, vi } from "vitest";
import {
  ApiError,
  isApiError,
  createService,
  type ClientOptions,
  type Method,
  type StandardParameters,
} from "../src/index.js";

function service(options: ClientOptions) {
  type Call = Method<StandardParameters & { requestBody?: unknown }, unknown>;
  return createService<{ get: Call; head: Call; create: Call }>(
    {
      rootUrl: "https://api.example/",
      methods: {
        get: { path: "v1", httpMethod: "GET" },
        head: { path: "v1", httpMethod: "HEAD" },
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
  await expect(
    service({ fetch: async () => new Response(null, { status: 302 }) }).get(),
  ).rejects.toMatchObject({ status: 302 });
});

it.each([
  { body: "", expected: "" },
  { body: new Uint8Array(), expected: "" },
  { body: null, expected: undefined },
])("reads an empty 200 response with body $body", async ({ body, expected }) => {
  const client = service({ fetch: async () => new Response(body) });
  expect((await client.get()).data).toBe(expected);
  expect((await client.get({}, { responseType: "json" })).data).toBeUndefined();
});

it.each([204, 205, 304])("reads a bodyless %i in each response format", async (status) => {
  const client = service({ fetch: async () => new Response(null, { status }) });
  const expected = status === 304 ? "" : undefined;
  expect((await client.get()).data).toBe(expected);
  expect((await client.get({}, { responseType: "json" })).data).toBe(expected);
  expect((await client.get({}, { responseType: "text" })).data).toBe("");
  expect((await client.get({}, { responseType: "stream" })).data).toBeNull();
  expect((await client.get({}, { responseType: "arraybuffer" })).data.byteLength).toBe(0);
  expect((await client.get({}, { responseType: "blob" })).data.size).toBe(0);
});

it("validates before retries and recovery and reads accepted errors in the requested format", async () => {
  const auth = recoveringAuth();
  const fetcher = vi
    .fn(async () => Response.json({ busy: true }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ denied: true }, { status: 403 }));
  const client = service({ auth, fetch: fetcher, validateStatus: (status) => status === 403 });
  expect((await client.get({}, { responseType: "text" })).data).toBe('{"denied":true}');
  const result = await client.get(
    {},
    { validateStatus: (status) => status === 503, responseType: "stream" },
  );
  expect(await new Response(result.data).json()).toEqual({ busy: true });
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(auth.getRequestHeadersForRetry).not.toHaveBeenCalled();
});

it.each([200, 304])("reports a custom rejection of %i through the callback", async (status) => {
  const client = service({ fetch: async () => new Response(null, { status }) });
  const error = await new Promise((resolve) =>
    client.get({}, { validateStatus: () => false }, (err) => resolve(err)),
  );
  expect(error).toMatchObject({ name: "ApiError", status });
});

it("propagates a thrown validator without retrying", async () => {
  const cancel = vi.fn();
  const fetcher = vi.fn(async () => new Response(new ReadableStream({ cancel }), { status: 503 }));
  const cause = new TypeError("validator");
  await expect(
    service({
      fetch: fetcher,
      validateStatus: () => {
        throw cause;
      },
    }).get(),
  ).rejects.toBe(cause);
  expect(cancel).toHaveBeenCalledOnce();
  expect(fetcher).toHaveBeenCalledOnce();
});

it.each(["get", "head"] as const)(
  "replays %s once with renewed headers despite disabled transient retries",
  async (method) => {
    const auth = recoveringAuth();
    const fetcher = vi
      .fn(async (_url: URL, _init: RequestInit) => new Response(null, { status: 403 }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }));
    await expect(
      service({ auth, fetch: fetcher, retry: false })[method]({ headers: { trace: "keep" } }),
    ).rejects.toMatchObject({ status: 403 });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(
      fetcher.mock.calls.map(([, init]) => Object.fromEntries(new Headers(init.headers))),
    ).toEqual([
      { trace: "keep", authorization: "Bearer first" },
      { trace: "keep", authorization: "Bearer second" },
    ]);
    expect(auth.getRequestHeadersForRetry).toHaveBeenCalledOnce();
    expect(auth.getRequestHeadersForRetry.mock.calls[0][1]).toBe(await auth.getRequestHeaders());
  },
);

it("keeps the transient retry budget across recovery", async () => {
  const fetcher = vi
    .fn(async () => new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(null, { status: 403 }));
  const client = service({
    auth: recoveringAuth(),
    fetch: fetcher,
    retryConfig: { retry: 1, retryDelay: 0 },
  });
  await expect(client.get()).rejects.toMatchObject({ status: 503 });
  expect(fetcher).toHaveBeenCalledTimes(3);
});

it("skips recovery for writes, bodies and explicit authorization", async () => {
  const auth = recoveringAuth();
  const fetcher = vi.fn(async () => new Response(null, { status: 401 }));
  const client = service({ auth, fetch: fetcher });
  await expect(client.create()).rejects.toMatchObject({ status: 401 });
  await expect(client.get({ requestBody: {} })).rejects.toMatchObject({ status: 401 });
  await expect(client.get({ headers: { Authorization: "explicit" } })).rejects.toMatchObject({
    status: 401,
  });
  expect(auth.getRequestHeadersForRetry).not.toHaveBeenCalled();
});

it("preserves the rejected response when recovery declines or fails on 403", async () => {
  const auth = recoveringAuth();
  const cause = new Error("refresh");
  auth.getRequestHeadersForRetry.mockResolvedValueOnce(undefined).mockRejectedValue(cause);
  const fetcher = vi.fn(async () =>
    Response.json({ error: { message: "denied" } }, { status: 403 }),
  );
  const client = service({ auth, fetch: fetcher });
  await expect(client.get()).rejects.toMatchObject({ status: 403, message: "denied" });
  await expect(client.get()).rejects.toMatchObject({ status: 403, message: "denied", cause });
  fetcher.mockResolvedValueOnce(new Response(null, { status: 401 }));
  await expect(client.get()).rejects.toBe(cause);
  expect(fetcher).toHaveBeenCalledTimes(3);
});

it("aborts while waiting for recovery", async () => {
  const auth = recoveringAuth();
  const controller = new AbortController();
  auth.getRequestHeadersForRetry.mockImplementation(async () => {
    queueMicrotask(() => controller.abort());
    return new Promise<Headers>(() => {});
  });
  const cancel = vi.fn();
  const fetcher = vi.fn(async () => new Response(new ReadableStream({ cancel }), { status: 403 }));
  await expect(
    service({ auth, fetch: fetcher, signal: controller.signal }).get(),
  ).rejects.toMatchObject({ name: "AbortError" });
  await vi.waitFor(() => expect(cancel).toHaveBeenCalledOnce());
  expect(fetcher).toHaveBeenCalledOnce();
});

function recoveringAuth() {
  const initial = new Headers({ authorization: "Bearer first" });
  return {
    getRequestHeaders: async () => initial,
    getRequestHeadersForRetry: vi.fn(
      async (_url: URL, _previous: Headers): Promise<Headers | undefined> =>
        new Headers({ authorization: "Bearer second" }),
    ),
  };
}

it("times out an uncooperative transport and discards its late response", async () => {
  let finish!: (response: Response) => void;
  const fetch = vi.fn(
    () =>
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
  );
  await expect(service({ fetch, timeout: 15 }).get()).rejects.toMatchObject({
    name: "TimeoutError",
  });
  const cancel = vi.fn();
  finish(new Response(new ReadableStream({ cancel })));
  await vi.waitFor(() => expect(cancel).toHaveBeenCalledOnce());
  expect(fetch).toHaveBeenCalledOnce();
});

it.each([200, 400])("aborts a stalled %i response body without retrying", async (status) => {
  const cancel = vi.fn();
  const fetch = vi.fn(async () => new Response(new ReadableStream({ cancel }), { status }));
  await expect(service({ fetchImplementation: fetch, timeout: 20 }).get()).rejects.toMatchObject({
    name: "TimeoutError",
  });
  await vi.waitFor(() => expect(cancel).toHaveBeenCalledOnce());
  expect(fetch).toHaveBeenCalledOnce();
});

it.each(["json", "arraybuffer"] as const)(
  "retries interrupted %s downloads within the original budget",
  async (responseType) => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(broken())
      .mockResolvedValueOnce(Response.json({ ok: true }));
    const result = await service({ fetch, retryConfig: { retry: 2, retryDelay: 0 } }).get(
      {},
      { responseType },
    );
    expect(result.data).toEqual(
      responseType === "json" ? { ok: true } : new TextEncoder().encode('{"ok":true}').buffer,
    );
    expect(fetch).toHaveBeenCalledTimes(3);
  },
);

it("excludes writes, exhausted budgets and disabled retries", async () => {
  for (const [method, status, retry] of [
    ["create", 200, true],
    ["get", 200, false],
    ["get", 201, true],
  ] as const) {
    const fetch = vi.fn(async () => broken(status));
    await expect(
      service({ fetch, retry, retryConfig: { retry: 1, retryDelay: 0 } })[method](),
    ).rejects.toThrow("interrupted");
    expect(fetch).toHaveBeenCalledTimes(status === 201 ? 2 : 1);
  }
});

it.each(["get", "create"] as const)(
  "preserves a rejected %s response when its body fails",
  async (method) => {
    const response = broken(400);
    response.headers.set("x-request-id", "request");
    const fetch = vi.fn(async () => response);
    const error: unknown = await service({ fetch })
      [method]()
      .catch((error: unknown) => error);
    expect(fetch).toHaveBeenCalledOnce();
    if (!isApiError(error)) throw error;
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      message: "HTTP 400",
      code: 400,
      status: 400,
      cause: new TypeError("interrupted"),
      response: {
        data: undefined,
        status: 400,
        config: { method: method === "get" ? "GET" : "POST" },
      },
    });
    expect(error.response.headers.get("x-request-id")).toBe("request");
    expect(error.response.config.url.href).toBe("https://api.example/v1");
  },
);

it("keeps a failed 403 recovery as the cause if the body also fails", async () => {
  const cause = new Error("refresh");
  const auth = recoveringAuth();
  auth.getRequestHeadersForRetry.mockRejectedValue(cause);
  const client = service({ auth, fetch: async () => broken(403) });
  await expect(client.get()).rejects.toMatchObject({ status: 403, cause });
});

it.each(["AbortError", "TimeoutError"])(
  "propagates %s while reading a rejected response",
  async (name) => {
    const cause = new DOMException("cancelled", name);
    const client = service({ fetch: async () => broken(400, cause) });
    await expect(client.get()).rejects.toBe(cause);
  },
);

it("ignores invalid error fields while preserving the original payload", async () => {
  const data = { error: { message: { toString: false }, errors: "invalid" }, message: 42 };
  const client = service({
    fetch: async () => Response.json(data, { status: 400, statusText: "Bad Request" }),
  });
  await expect(client.get()).rejects.toMatchObject({
    message: "Bad Request",
    errors: undefined,
    response: { data },
  });
  expect(isApiError(Object.assign(new Error(), { name: "ApiError", status: 400 }))).toBe(false);
  expect(isApiError(null)).toBe(false);
});

it("leaves stream failures to the reader", async () => {
  const fetch = vi.fn(async () => broken());
  const response = await service({ fetch, timeout: 1000 }).get({}, { responseType: "stream" });
  await expect(response.data!.getReader().read()).rejects.toThrow("interrupted");
  expect(fetch).toHaveBeenCalledOnce();
});

function broken(status = 200, cause: unknown = new TypeError("interrupted")) {
  return new Response(
    new ReadableStream({
      start(controller) {
        controller.error(cause);
      },
    }),
    { status },
  );
}

it.each(["get", "head"] as const)(
  "shares the %s retry budget across connection, status and body failures",
  async (method) => {
    const lost = () => Object.assign(new Error("disconnected"), { retryable: true });
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(lost())
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(
        new Response(
          new ReadableStream({
            start(controller) {
              controller.error(lost());
            },
          }),
        ),
      )
      .mockResolvedValueOnce(Response.json({ ok: true }));
    await expect(
      service({ fetch, retryConfig: { retry: 2, retryDelay: 0 } })[method](),
    ).rejects.toThrow("disconnected");
    expect(fetch).toHaveBeenCalledTimes(3);
  },
);

it.each([
  new Error("ordinary"),
  Object.assign(new Error("string"), { retryable: "true" }),
  Object.assign(new TypeError("disabled"), { retryable: false }),
  Object.assign(new Error("busy"), { retryable: true, overloaded: true }),
  Object.assign(new DOMException("timeout", "TimeoutError"), { retryable: true }),
  Object.assign(new DOMException("aborted", "AbortError"), { retryable: true }),
])("does not retry non-transient failures (%s)", async (error) => {
  const fetch = vi.fn().mockRejectedValue(error);
  await expect(service({ fetch, retryConfig: { retryDelay: 0 } }).get()).rejects.toBe(error);
  expect(fetch).toHaveBeenCalledOnce();
});

it("only narrows the safe method list even when JavaScript passes other methods", async () => {
  const error = Object.assign(new Error("lost"), { retryable: true });
  const fetch = vi.fn().mockRejectedValue(error);
  const client = service({
    fetch,
    retryConfig: { retry: 1, retryDelay: 0, httpMethodsToRetry: JSON.parse('["PUT","POST"]') },
  });
  await expect(client.create({ requestBody: {} })).rejects.toBe(error);
  await expect(client.get()).rejects.toBe(error);
  await expect(client.head()).rejects.toBe(error);
  expect(fetch).toHaveBeenCalledTimes(3);
});

it("keeps credential recovery separate from transient retry filters", async () => {
  const auth = recoveringAuth();
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ ok: true }));
  expect(
    (await service({ auth, fetch, retryConfig: { httpMethodsToRetry: [] } }).get()).status,
  ).toBe(200);
  expect(fetch).toHaveBeenCalledTimes(2);
});
it.each([true, false])(
  "aborts an injected download before or during reading (pending: %s)",
  async (pending) => {
    const controller = new AbortController();
    const cancel = vi.fn();
    const source = new ReadableStream<Uint8Array>({ cancel });
    const fetchImplementation = vi.fn(async () => new Response(source));
    const { data } = await service({ fetchImplementation, signal: controller.signal }).get(
      {},
      { responseType: "stream" },
    );
    const reader = data!.getReader();
    const read = pending ? reader.read() : undefined;
    const reason = new Error("stop download");
    controller.abort(reason);
    await expect(read ?? reader.read()).rejects.toBe(reason);
    expect(cancel).toHaveBeenCalledExactlyOnceWith(reason);
    expect(source.locked).toBe(false);
    expect(fetchImplementation).toHaveBeenCalledOnce();
  },
);

it("forwards consumer cancellation and detaches the signal", async () => {
  const controller = new AbortController();
  const cancel = vi.fn();
  const pull = vi.fn();
  const source = new ReadableStream<Uint8Array>({ cancel, pull }, { highWaterMark: 0 });
  const { data } = await service({
    fetch: async () => new Response(source),
    signal: controller.signal,
  }).get({}, { responseType: "stream" });
  expect(pull).not.toHaveBeenCalled();
  await data!.cancel("finished");
  controller.abort();
  expect(cancel).toHaveBeenCalledExactlyOnceWith("finished");
  expect(source.locked).toBe(false);
});

it("releases a completed download without retaining its abort listener", async () => {
  const controller = new AbortController();
  const remove = vi.spyOn(controller.signal, "removeEventListener");
  const source = new Response("abc").body!;
  const { data } = await service({
    fetch: async () => new Response(source),
    signal: controller.signal,
  }).get({}, { responseType: "stream" });
  remove.mockClear();
  expect(await new Response(data).text()).toBe("abc");
  expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
  expect(source.locked).toBe(false);
  controller.abort();
});

it("does not wrap an injected download for the request deadline alone", async () => {
  const source = new Response("abc").body!;
  const { data } = await service({ fetch: async () => new Response(source), timeout: 1000 }).get(
    {},
    { responseType: "stream" },
  );
  expect(data).toBe(source);
  await data!.cancel();
});

it("keeps the upstream status when buffering a nonstandard response", async () => {
  const fetch = async () => {
    const response = Response.json({ value: 1 });
    return Object.defineProperty(response, "status", { value: 610 });
  };
  const client = service({ fetch, timeout: 1000 });
  const response = await client.get({}, { validateStatus: (s) => s === 610 });
  expect(response.status).toBe(610);
  expect(response.data).toEqual({ value: 1 });
  await expect(client.get({}, { validateStatus: () => false })).rejects.toMatchObject({
    status: 610,
    response: { data: { value: 1 } },
  });
});

it("rejects a buffered download interrupted after its first chunk", async () => {
  const controller = new AbortController();
  const reason = new Error("interrupted");
  const cancel = vi.fn();
  const fetch = vi.fn(
    async () =>
      new Response(
        new ReadableStream(
          {
            start(stream) {
              stream.enqueue(new TextEncoder().encode("partial"));
            },
            pull() {
              controller.abort(reason);
            },
            cancel,
          },
          { highWaterMark: 0 },
        ),
      ),
  );
  await expect(
    service({ fetch, signal: controller.signal }).get({}, { responseType: "text" }),
  ).rejects.toBe(reason);
  expect(cancel).toHaveBeenCalledExactlyOnceWith(reason);
  expect(fetch).toHaveBeenCalledOnce();
});

it.each([true, false])(
  "preserves the failure when a retry cannot fit after authentication (Retry-After: %s)",
  async (serverDelay) => {
    vi.useFakeTimers();
    const headers = new Headers({ "x-request-id": "sample" });
    if (serverDelay) headers.set("retry-after", "1");
    const fetch = vi.fn(async () =>
      Response.json({ error: { message: "quota" } }, { status: 429, headers }),
    );
    const auth = {
      getRequestHeaders: async () => {
        vi.advanceTimersByTime(500);
        return new Headers();
      },
    };
    const call = service({
      fetch,
      auth,
      timeout: 1500,
      retryConfig: { retryDelay: serverDelay ? 1 : 1000 },
    }).get();
    const failure = await call.catch((error: unknown) => error);
    expect(failure).toMatchObject({
      status: 429,
      message: "quota",
      response: { data: { error: { message: "quota" } } },
    });
    expect(isApiError(failure) && failure.response.headers.get("x-request-id")).toBe("sample");
    expect(fetch).toHaveBeenCalledOnce();
  },
);

it.each([0, 2000])("allows a retry within the budget (timeout: %i)", async (timeout) => {
  vi.useFakeTimers();
  const fetch = vi
    .fn(async () => Response.json({ ok: true }))
    .mockResolvedValueOnce(new Response(null, { status: 503, headers: { "retry-after": "1" } }));
  const call = service({ fetch, timeout }).get();
  await vi.advanceTimersByTimeAsync(1000);
  await expect(call).resolves.toMatchObject({ data: { ok: true } });
  expect(fetch).toHaveBeenCalledTimes(2);
});

it.each([
  ["invalid_grant", "invalid_grant"],
  ["", "fallback"],
])("handles string error identifiers (%s)", async (error, message) => {
  const data = { error, error_description: "Example description", message: "fallback" };
  const fetch = vi.fn(async () => Response.json(data, { status: 400 }));
  await expect(service({ fetch }).create()).rejects.toMatchObject({
    message,
    status: 400,
    code: 400,
    response: { data },
  });
  expect(fetch).toHaveBeenCalledOnce();
});

it("uses inclusive ranges instead of the default HTTP retry list", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 418 }))
    .mockResolvedValueOnce(new Response(null, { status: 420 }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }));
  const client = service({
    fetch,
    retryConfig: {
      retryDelay: 0,
      statusCodesToRetry: [
        [408, 408],
        [418, 420],
      ],
    },
  });
  await expect(client.get()).rejects.toMatchObject({ status: 503 });
  expect(fetch).toHaveBeenCalledTimes(3);
});

it("allows empty ranges and respects zero network retries independently", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockRejectedValueOnce(new TypeError("offline"))
    .mockResolvedValueOnce(broken())
    .mockResolvedValueOnce(Response.json({ ok: true }));
  const client = service({
    fetch,
    retryConfig: { retryDelay: 0, statusCodesToRetry: [], noResponseRetries: 0 },
  });
  await expect(client.get()).rejects.toMatchObject({ status: 503 });
  await expect(client.get()).rejects.toThrow("offline");
  await expect(client.get()).resolves.toMatchObject({ data: { ok: true } });
  expect(fetch).toHaveBeenCalledTimes(4);
});

it("counts earlier HTTP retries towards the transport cutoff", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockRejectedValue(new TypeError("offline"));
  await expect(
    service({ fetch, retryConfig: { retryDelay: 0, noResponseRetries: 1 } }).get(),
  ).rejects.toThrow("offline");
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("applies credential recovery once before custom status retries and never replays writes", async () => {
  const auth = recoveringAuth();
  const fetch = vi.fn(async () => new Response(null, { status: 401 }));
  const client = service({
    auth,
    fetch,
    retryConfig: { retry: 1, retryDelay: 0, statusCodesToRetry: [[401, 401]] },
  });
  await expect(client.get()).rejects.toMatchObject({ status: 401 });
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(auth.getRequestHeadersForRetry).toHaveBeenCalledOnce();
  await expect(client.create()).rejects.toMatchObject({ status: 401 });
  expect(fetch).toHaveBeenCalledTimes(4);
});

it.each([
  { noResponseRetries: -1 },
  { noResponseRetries: 0.5 },
  { statusCodesToRetry: [[500]] },
  { statusCodesToRetry: [[504, 500]] },
  { statusCodesToRetry: [[0, 999]] },
])("rejects invalid retry settings before sending %o", async (retryConfig) => {
  const fetch = vi.fn();
  await expect(service({ fetch, retryConfig }).get()).rejects.toThrow(RangeError);
  expect(fetch).not.toHaveBeenCalled();
});

it("keeps the original response metadata when buffering custom transport bodies", async () => {
  const signal = new AbortController().signal;
  const api = service({
    signal,
    headers: { "x-private": "test" },
    fetch: async () => Response.json({ value: 1 }, { status: 404 }),
    validateStatus: () => true,
  });
  const result = await api.get();
  expect(result).toMatchObject({
    ok: false,
    url: "",
    redirected: false,
    type: "default",
    data: { value: 1 },
  });
  expect(result.config).toEqual({ url: new URL("https://api.example/v1"), method: "GET" });
});

it("preserves manually supplied error responses without Fetch metadata", () => {
  const response = {
    status: 400,
    statusText: "Bad Request",
    headers: new Headers(),
    config: { method: "GET", url: new URL("https://api.example") },
    data: null,
  };
  expect(new ApiError(response).response).toBe(response);
});
