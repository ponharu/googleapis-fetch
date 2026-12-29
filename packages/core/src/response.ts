import type { ApiResponse, RequestOptions } from "./types.js";

export class ApiError extends Error {
  readonly code: number;
  readonly status: number;
  readonly errors?: unknown[];

  constructor(
    readonly response: ApiResponse<unknown>,
    options?: ErrorOptions,
  ) {
    const data = response.data as {
      error?: { message?: string; errors?: unknown[] };
      message?: string;
    } | null;
    super(
      data?.error?.message ||
        data?.message ||
        (typeof data === "string" && data) ||
        response.statusText ||
        "HTTP " + response.status,
      options,
    );
    this.name = "ApiError";
    this.code = this.status = response.status;
    this.errors = data?.error?.errors;
  }
}

export async function send(
  url: URL,
  init: RequestInit,
  options: RequestOptions,
  recover?: () => Promise<Headers | undefined>,
): Promise<ApiResponse<unknown>> {
  const config = { url, method: init.method! };
  const fetcher = options.fetch ?? fetch;
  const safe = ["GET", "HEAD"].includes(config.method) && init.body == null;
  const retries = safe && options.retry !== false ? (options.retryConfig?.retry ?? 3) : 0;
  if (!Number.isSafeInteger(retries) || retries < 0) throw new RangeError("Invalid retry count");
  for (let attempt = 0; ;) {
    const signal = init.signal;
    signal?.throwIfAborted();
    let response: Response;
    try {
      response = await fetcher(url, init);
    } catch (error) {
      signal?.throwIfAborted();
      if (attempt >= retries || !(error instanceof TypeError)) throw error;
      await delay(backoff(attempt, options), signal);
      attempt++;
      continue;
    }
    signal?.throwIfAborted();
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
      const data = await read(response, options.responseType);
      return { data, headers, status, statusText, config };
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
        signal?.throwIfAborted();
        if (status === 401) {
          void response.body?.cancel().catch(() => undefined);
          throw cause;
        }
        failure = { cause };
      }
      signal?.throwIfAborted();
      if (refreshed) {
        recover = undefined;
        init = { ...init, headers: refreshed };
        void response.body?.cancel().catch(() => undefined);
        continue;
      }
    }
    const data = await readPayload(response);
    throw new ApiError({ data, headers, status, statusText, config }, failure);
  }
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
