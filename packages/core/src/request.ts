import { mergeOptions, isHeaderBag, mergeParams, toHeaders } from "./params.js";
import { upload } from "./upload.js";
import { send } from "./response.js";
import type {
  ClientOptions,
  MethodConfig,
  RequestOptions,
  StandardParameters,
  MediaUpload,
} from "./types.js";

type Params = StandardParameters & Record<string, unknown> & { media?: MediaUpload };

export async function request(
  method: MethodConfig,
  defaults: ClientOptions,
  input: Params,
  options?: RequestOptions,
) {
  const settings = options ? mergeOptions(defaults, options) : defaults;
  const deadline = settings.timeout ? performance.now() + settings.timeout : undefined;
  const signal = requestSignal(settings);
  signal?.throwIfAborted();
  const params = mergeParams(defaults.params, options?.params, input) as Params;
  const { requestBody: body, media, auth = settings.auth } = params;
  // Only remove request control fields from our private copy.
  delete params.requestBody;
  delete params.media;
  delete params.auth;
  let requestBody = body;
  if (
    body === undefined &&
    params.resource !== null &&
    typeof params.resource === "object" &&
    !method.required?.includes("resource") &&
    !["GET", "HEAD"].includes(method.httpMethod)
  ) {
    requestBody = params.resource;
    delete params.resource;
  }
  for (const name of method.required ?? []) {
    if (params[name] == null) throw new TypeError("Missing required parameter: " + name);
  }
  const template = media ? method.mediaUpload : method.path;
  if (template === undefined) throw new TypeError("Method does not support media uploads");
  const headers = toHeaders(defaults.headers);
  if (options?.headers)
    toHeaders(options.headers).forEach((value, name) => headers.set(name, value));
  if (isHeaderBag(params.headers) && !method.required?.includes("headers")) {
    toHeaders(params.headers).forEach((value, name) => headers.set(name, value));
    delete params.headers;
  }
  const url = buildUrl(settings.rootUrl!, template, params);
  let recover: (() => Promise<Headers | undefined>) | undefined;
  if (typeof auth === "string") {
    if (!url.searchParams.has("key")) url.searchParams.set("key", auth);
  } else if (auth) {
    const supplied = await withSignal<HeadersInit>(auth.getRequestHeaders(url), signal);
    signal?.throwIfAborted();
    const credentials = supplied instanceof Headers ? supplied : toHeaders(supplied);
    if (auth.getRequestHeadersForRetry && !headers.has("authorization")) {
      const original = new Headers(headers);
      recover = async () => {
        const renewed = await withSignal<HeadersInit | undefined>(
          auth.getRequestHeadersForRetry!(url, credentials),
          signal,
        );
        if (!renewed) return;
        toHeaders(renewed).forEach((value, name) => original.set(name, value));
        return original;
      };
    }
    credentials.forEach((value, name) => headers.set(name, value));
  }
  const init: RequestInit & { duplex?: "half" } = { method: method.httpMethod, headers, signal };
  if (media) {
    init.body = upload(media, requestBody, url, headers, settings.onUploadProgress, signal);
    if (init.body instanceof ReadableStream) init.duplex = "half";
  } else if (requestBody !== undefined) {
    if (!headers.has("content-type")) headers.set("content-type", "application/json");
    init.body = JSON.stringify(requestBody);
  }
  const result = send(url, init, settings, deadline, recover);
  return signal ? withSignal(result, signal) : result;
}

function requestSignal({ signal, timeout }: RequestOptions) {
  if (!timeout) return signal;
  const deadline = AbortSignal.timeout(timeout);
  return signal ? AbortSignal.any([signal, deadline]) : deadline;
}

function buildUrl(root: string, template: string, params: Record<string, unknown>) {
  const used = new Set<string>();
  const path = template.replace(/\{(\+)?([^}]+)\}/g, (_, reserved, name: string) => {
    const value = params[name];
    if (value == null || value === "") throw new TypeError("Missing path parameter: " + name);
    used.add(name);
    if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean")
      throw new TypeError("Invalid path parameter: " + name);
    const parts = reserved ? String(value).split("/") : [String(value)];
    if (parts.some((part) => part === "." || part === ".."))
      throw new TypeError("Invalid path segment: " + name);
    return parts.map(encodeURIComponent).join("/");
  });
  const url = new URL(root);
  url.pathname = url.pathname.replace(/\/$/, "") + "/" + path.replace(/^\//, "");
  for (const [name, value] of Object.entries(params)) {
    if (used.has(name) || value == null) continue;
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item != null)
        url.searchParams.append(name, item instanceof Date ? item.toISOString() : String(item));
    }
  }
  return url;
}

export async function withSignal<T>(pending: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return pending;
  let cancel: () => void;
  const aborted = new Promise<never>((_, reject) => {
    cancel = () => reject(signal.reason);
    if (signal.aborted) cancel();
    else signal.addEventListener("abort", cancel, { once: true });
  });
  try {
    return await Promise.race([aborted, pending]);
  } finally {
    signal.removeEventListener("abort", cancel!);
  }
}
