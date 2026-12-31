import type { OptionParams, RequestOptions } from "./types.js";

export type {
  ApiResponse,
  BodyResponseCallback,
  ClientAuth,
  ClientOptions,
  ClientOptions as GlobalOptions,
  MediaUpload,
  RequestOptions,
  RequestOptions as MethodOptions,
  StandardParameters,
  StrictClient,
} from "./types.js";

export type RetryConfig = NonNullable<RequestOptions["retryConfig"]>;

export type StreamMethodOptions<P extends OptionParams = Record<string, unknown>> =
  RequestOptions<P> & { responseType: "stream" };
