import type { ApiResponse, RequestOptions } from "./types.js";

const apiErrorBrand = Symbol.for("googleapis-fetch.ApiError");

export function isApiError(error: unknown): error is ApiError {
  return error instanceof Error && apiErrorBrand in error;
}

export class ApiError extends Error {
  readonly code: number;
  readonly status: number;
  readonly errors?: unknown[];

  constructor(
    readonly response: ApiResponse<unknown>,
    options?: ErrorOptions,
  ) {
    const { data } = response;
    const payload = data as {
      error?: { message?: unknown; errors?: unknown };
      message?: unknown;
    } | null;
    const message = payload?.error?.message;
    super(
      (typeof message === "string" && message) ||
        (typeof payload?.message === "string" && payload.message) ||
        (typeof data === "string" && data) ||
        response.statusText ||
        "HTTP " + response.status,
      options,
    );
    Object.defineProperty(this, apiErrorBrand, { value: true });
    this.name = "ApiError";
    this.code = this.status = response.status;
    const errors = payload?.error?.errors;
    this.errors = Array.isArray(errors) ? errors : undefined;
  }
}

export async function send(
  url: URL,
  init: RequestInit,
  options: RequestOptions,
  recover?: () => Promise<Headers | undefined>,
): Promise<ApiResponse<unknown>> {
  const config = { url, method: init.method! };
  const transport = options.fetch ?? options.fetchImplementation;
  const fetcher = transport ?? fetch;
  const safe = ["GET", "HEAD"].includes(config.method) && init.body == null;
  const methods = options.retryConfig?.httpMethodsToRetry;
  const eligible = safe && (!methods || methods.some((method) => method === config.method));
  const retries = eligible && options.retry !== false ? (options.retryConfig?.retry ?? 3) : 0;
  if (!Number.isSafeInteger(retries) || retries < 0) throw new RangeError("Invalid retry count");
  for (let attempt = 0; ;) {
    const signal = init.signal;
    signal?.throwIfAborted();
    let response: Response;
    try {
      response = await fetcher(url, init);
    } catch (error) {
      signal?.throwIfAborted();
      if (attempt >= retries || !retryable(error)) throw error;
      await delay(backoff(attempt, options), signal);
      attempt++;
      continue;
    }
    if (signal?.aborted) {
      void response.body?.cancel().catch(() => undefined);
      throw signal.reason;
    }
    const { headers, status, statusText } = response;
    let accepted: boolean;
    try {
      accepted = options.validateStatus
        ? options.validateStatus(status)
        : response.ok || status === 304;
      signal?.throwIfAborted();
    } catch (cause) {
      void response.body?.cancel().catch(() => undefined);
      throw cause;
    }
    if (accepted) {
      const buffered =
        options.responseType !== "stream" && !response.bodyUsed && !response.body?.locked;
      try {
        const data = await read(buffered ? abortable(response) : response, options.responseType);
        return { data, headers, status, statusText, config };
      } catch (error) {
        signal?.throwIfAborted();
        if (!buffered || !response.ok || attempt >= retries || !retryable(error)) throw error;
        await delay(backoff(attempt++, options), signal);
        continue;
      }
    }
    if (attempt < retries && [408, 429, 500, 502, 503, 504].includes(status)) {
      const wait = retryAfter(response.headers) ?? backoff(attempt, options);
      if (wait <= 60_000) {
        void response.body?.cancel().catch(() => undefined);
        attempt++;
        await delay(wait, signal);
        continue;
      }
    }
    let failure: ErrorOptions | undefined;
    if (safe && recover && (status === 401 || status === 403)) {
      let refreshed: Headers | undefined;
      try {
        refreshed = await recover();
      } catch (cause) {
        if (signal?.aborted || status === 401) {
          void response.body?.cancel().catch(() => undefined);
          signal?.throwIfAborted();
          throw cause;
        }
        failure = { cause };
      }
      if (signal?.aborted) {
        void response.body?.cancel().catch(() => undefined);
        throw signal.reason;
      }
      if (refreshed) {
        recover = undefined;
        init = { ...init, headers: refreshed };
        void response.body?.cancel().catch(() => undefined);
        continue;
      }
    }
    let data: unknown;
    try {
      data = await readPayload(abortable(response));
    } catch (cause) {
      signal?.throwIfAborted();
      if (cause instanceof Error && (cause.name === "AbortError" || cause.name === "TimeoutError"))
        throw cause;
      failure ??= { cause };
    }
    signal?.throwIfAborted();
    throw new ApiError({ data, headers, status, statusText, config }, failure);
  }

  function abortable(response: Response) {
    const signal = init.signal;
    if (!transport || !signal || !response.body) return response;
    // Injected transports may ignore init.signal. Propagate cancellation to their source.
    const reader = response.body.getReader();
    const cancel = () => void reader.cancel(signal.reason).catch(() => undefined);
    signal.addEventListener("abort", cancel, { once: true });
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        const chunk = await reader.read();
        if (!chunk.done) return controller.enqueue(chunk.value);
        controller.close();
      },
      cancel(reason) {
        return reader.cancel(reason);
      },
    });
    const cleanup = () => signal.removeEventListener("abort", cancel);
    void reader.closed.then(cleanup, cleanup);
    return new Response(body, { headers: response.headers, status: response.status });
  }
}

function retryable(error: unknown) {
  if (!(error instanceof Error) || error.name === "AbortError" || error.name === "TimeoutError")
    return false;
  if ("overloaded" in error && error.overloaded === true) return false;
  return "retryable" in error ? error.retryable === true : error instanceof TypeError;
}

function backoff(attempt: number, options: RequestOptions) {
  return Math.min(60_000, (options.retryConfig?.retryDelay ?? 100) * 2 ** attempt);
}

function retryAfter(headers: Headers) {
  const value = headers.get("retry-after");
  if (!value) return;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const timestamp = Date.parse(value);
  if (Number.isFinite(timestamp)) return Math.max(0, timestamp - Date.now());
}

function delay(ms: number, signal?: AbortSignal | null) {
  signal?.throwIfAborted();
  if (ms === 0) return;
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(signal?.reason);
    }
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function read(response: Response, type: RequestOptions["responseType"]): Promise<unknown> {
  if (response.status === 304 && (!type || type === "json")) return "";
  switch (type) {
    case undefined: {
      if (response.body === null) return undefined;
      const mime = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
      if (!mime || mime.startsWith("text/")) return response.text();
      if (mime !== "application/json" && !mime.endsWith("+json")) return response.blob();
      break;
    }
    case "stream":
      return response.body;
    case "text":
      return response.text();
    case "arraybuffer":
      return response.arrayBuffer();
    case "blob":
      return response.blob();
  }
  return readPayload(response);
}

async function readPayload(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
