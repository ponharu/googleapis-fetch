import { request } from "../../core/src/request.js";
import type { RequestOptions, ClientAuth } from "../../core/src/types.js";

export interface GoogleRequestOptions extends Pick<
  RequestOptions,
  "signal" | "timeout" | "headers" | "validateStatus" | "retry" | "retryConfig" | "params"
> {
  url: string | URL;
  method?: string;
  data?: unknown;
  responseType?: "json";
}

export async function apiRequest(
  auth: ClientAuth,
  fetcher: typeof fetch,
  options: GoogleRequestOptions,
) {
  const url = new URL(options.url);
  if (
    url.protocol !== "https:" ||
    !url.hostname.endsWith(".googleapis.com") ||
    url.port ||
    url.username ||
    url.password
  )
    throw new TypeError("Expected an HTTPS Google API URL");
  const {
    headers,
    signal,
    timeout,
    validateStatus,
    retry,
    retryConfig,
    params,
    data,
    responseType,
  } = options;
  const httpMethod = (options.method ?? "GET").toUpperCase();
  if (!["GET", "HEAD", "POST", "PATCH", "PUT", "DELETE"].includes(httpMethod))
    throw new TypeError("Unsupported HTTP method");
  if (
    data !== undefined &&
    (["GET", "HEAD"].includes(httpMethod) ||
      (data !== null &&
        typeof data === "object" &&
        !Array.isArray(data) &&
        Object.getPrototypeOf(data) !== Object.prototype &&
        Object.getPrototypeOf(data) !== null))
  )
    throw new TypeError("Expected a JSON request body on a write");
  if (responseType !== undefined && responseType !== "json")
    throw new TypeError("Expected a JSON response");
  for (const [name, value] of Object.entries(params ?? {})) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item != null)
        url.searchParams.append(name, item instanceof Date ? item.toISOString() : String(item));
    }
  }
  return request(
    { httpMethod, path: url.pathname.slice(1) },
    {
      rootUrl: url.origin + url.search,
      auth,
      headers,
      signal,
      timeout,
      validateStatus,
      retry,
      retryConfig,
      fetch: (target, init) => fetcher(target, { ...init, redirect: "manual" }),
    },
    { requestBody: data },
    { responseType },
  );
}
