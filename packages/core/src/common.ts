import type { OptionParams, RequestOptions } from "./types.js";

export type {
  APIRequestContext,
  ApiResponse,
  BodyResponseCallback,
  ClientAuth,
  ClientOptions,
  ClientOptions as GlobalOptions,
  GaxiosPromise,
  GaxiosResponse,
  GaxiosResponseWithHTTP2,
  GoogleConfigurable,
  MediaUpload,
  RequestOptions,
  RequestOptions as MethodOptions,
  StandardParameters,
  StrictClient,
} from "./types.js";

export type RetryConfig = NonNullable<RequestOptions["retryConfig"]>;

export type StreamMethodOptions<P extends OptionParams = Record<string, unknown>> =
  RequestOptions<P> & { responseType: "stream" };
