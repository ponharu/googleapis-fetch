import type { Common } from "googleapis";
import { google, type Common as Local } from "../packages/googleapis-fetch/src/index.js";

// Keep inherited RequestInit keys explicit so platform declaration changes need review too.
type Supported =
  | "fetchImplementation"
  | "headers"
  | "onUploadProgress"
  | "params"
  | "responseType"
  | "retry"
  | "retryConfig"
  | "rootUrl"
  | "signal"
  | "timeout"
  | "validateStatus";
type Unsupported =
  | "adapter"
  | "agent"
  | "apiVersion"
  | "baseURL"
  | "body"
  | "cache"
  | "cert"
  | "credentials"
  | "data"
  | "errorRedactor"
  | "follow"
  | "http2"
  | "integrity"
  | "keepalive"
  | "key"
  | "maxContentLength"
  | "maxRedirects"
  | "method"
  | "mode"
  | "multipart"
  | "noProxy"
  | "paramsSerializer"
  | "priority"
  | "proxy"
  | "window"
  | "redirect"
  | "referrer"
  | "referrerPolicy"
  | "size"
  | "url"
  | "userAgentDirectives";
type Method = Supported | Unsupported;
type Global = Method | "auth" | "universeDomain" | "universe_domain";
type Retry =
  | "retry"
  | "retryDelay"
  | "httpMethodsToRetry"
  | "noResponseRetries"
  | "statusCodesToRetry";
type UnsupportedRetry =
  | "currentRetryAttempt"
  | "onRetryAttempt"
  | "shouldRetry"
  | "retryBackoff"
  | "timeOfFirstRequest"
  | "totalTimeout"
  | "maxRetryDelay"
  | "retryDelayMultiplier";

type Unclassified<T extends never[]> = T;
type Differences<A, B> = Exclude<A, B> | Exclude<B, A>;
export type Inventory = Unclassified<
  [
    Differences<keyof Local.MethodOptions, Supported | "auth" | "fetch">,
    Differences<keyof Local.GlobalOptions, Exclude<Supported, "responseType"> | "auth" | "fetch">,
    Differences<keyof NonNullable<Local.MethodOptions["retryConfig"]>, Retry>,
    Differences<keyof Common.MethodOptions, Method>,
    Differences<keyof Common.GlobalOptions, Global>,
    Differences<keyof Common.ServiceOptions, Global | "version">,
    Differences<keyof Common.RetryConfig, Retry | UnsupportedRetry>,
  ]
>;

// A variable with a shared key can carry unsupported options through structural typing.
export function checkTransportOptions(fetchImplementation: typeof fetch) {
  const options = { fetchImplementation, cache: "no-store" } as const;
  const drive = google.drive("v3");
  void drive.files.list({}, options);
  // @ts-expect-error The client does not forward cache to fetch.
  void drive.files.list({}, { fetchImplementation, cache: "no-store" });
}

export function readWithRetryPolicy() {
  const retryConfig = {
    retry: 2,
    noResponseRetries: 1,
    statusCodesToRetry: [
      [429, 429],
      [500, 504],
    ],
  } satisfies Common.RetryConfig;
  const local: Local.RetryConfig = retryConfig;
  return google.drive("v3").files.list({}, { retryConfig: local });
}
