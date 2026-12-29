import type { RequestOptions } from "./types.js";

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

export type StreamMethodOptions = RequestOptions & { responseType: "stream" };
