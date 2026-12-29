export type ClientAuth =
  | string
  | {
      getRequestHeaders(url?: URL | string): Promise<Headers>;
      getRequestHeadersForRetry?(url: URL, previous: Headers): Promise<Headers | undefined>;
    };

export interface StandardParameters {
  headers?: HeadersInit;
  auth?: ClientAuth;
  access_token?: string;
  alt?: string;
  callback?: string;
  fields?: string;
  key?: string;
  oauth_token?: string;
  prettyPrint?: boolean;
  quotaUser?: string;
  uploadType?: string;
  upload_protocol?: string;
  "$.xgafv"?: string;
  userIp?: string;
}

export interface MediaUpload {
  mimeType?: string;
  body: BlobPart | ReadableStream<Uint8Array> | AsyncIterable<Uint8Array | string>;
}

export interface MethodConfig {
  httpMethod: string;
  path: string;
  required?: readonly string[];
  mediaUpload?: string;
}

export interface ResourceConfig {
  resources?: Record<string, ResourceConfig>;
  methods?: Record<string, MethodConfig>;
}

export interface ServiceConfig extends ResourceConfig {
  rootUrl: string;
}

export interface ClientOptions {
  auth?: ClientAuth;
  rootUrl?: string;
  fetch?: (input: URL, init: RequestInit) => Promise<Response>;
  params?: Record<string, unknown>;
  headers?: HeadersInit;
  signal?: AbortSignal;
  /** Overall deadline in milliseconds. Zero disables the deadline. */
  timeout?: number;
  validateStatus?: (status: number) => boolean;
  retry?: boolean;
  retryConfig?: { retry?: number; retryDelay?: number };
}

interface ResponseTypes {
  text: string;
  arraybuffer: ArrayBuffer;
  blob: Blob;
  stream: ReadableStream<Uint8Array> | null;
}

export interface RequestOptions extends ClientOptions {
  responseType?: "json" | keyof ResponseTypes;
}

export interface ApiResponse<T> {
  data: T;
  status: number;
  statusText: string;
  headers: Headers;
  config: { url: URL; method: string };
}

export type BodyResponseCallback<T> = (error: Error | null, response?: ApiResponse<T>) => void;

type Result<T, R> = R extends keyof ResponseTypes ? ResponseTypes[R] : T;

type MethodParams<P> = {} extends P ? P | undefined : P;

declare const strictMethod: unique symbol;

/** Require each method's Discovery parameters at the call site. */
export type StrictClient<T> = {
  [K in keyof T]: T[K] extends { readonly [strictMethod]?: infer M } ? M : StrictClient<T[K]>;
};

export interface Method<P, T, Keys extends keyof P = never> extends Calls<P, T> {
  readonly [strictMethod]?: StrictCalls<P & Required<Pick<P, Keys>>, T>;
}

// Give inline callbacks a contextual type without changing the default overload order.
type StrictCalls<P, T> = ((params: MethodParams<P>, callback: BodyResponseCallback<T>) => void) &
  Calls<P, T>;

interface Calls<P, T> {
  <R extends RequestOptions["responseType"] = "json">(
    params: MethodParams<P>,
    options?: RequestOptions & { responseType?: R },
  ): Promise<ApiResponse<Result<T, R>>>;
  (...args: {} extends P ? [] : never): Promise<ApiResponse<T>>;
  (params: MethodParams<P>, callback: BodyResponseCallback<T>): void;
  <R extends RequestOptions["responseType"] = "json">(
    params: MethodParams<P>,
    options: RequestOptions & { responseType?: R },
    callback: BodyResponseCallback<Result<T, R>>,
  ): void;
  (...args: {} extends P ? [callback: BodyResponseCallback<T>] : never): void;
}
