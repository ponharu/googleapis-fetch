export type ClientAuth = string | HeaderAuth<Headers>;

interface HeaderAuth<T> {
  getRequestHeaders(url?: URL | string): Promise<T>;
  getRequestHeadersForRetry?(url: URL, previous: Headers): Promise<T | undefined>;
}

type RecordAuth = HeaderAuth<Record<string, string>>;

export interface StandardParameters {
  headers?: HeadersInit;
  auth?: ClientAuth | RecordAuth;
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
  auth?: ClientAuth | RecordAuth;
  rootUrl?: string;
  fetch?: (input: URL, init: RequestInit) => Promise<Response>;
  fetchImplementation?: ClientOptions["fetch"];
  params?: Record<string, unknown>;
  headers?: HeadersInit;
  signal?: AbortSignal;
  /** Overall deadline in milliseconds. Zero disables the deadline. */
  timeout?: number;
  validateStatus?: (status: number) => boolean;
  retry?: boolean;
  retryConfig?: {
    retry?: number;
    retryDelay?: number;
    /** Restricts transient retries to a subset of bodyless GET and HEAD requests. */
    httpMethodsToRetry?: readonly ("GET" | "HEAD")[];
  };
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

type ResponseMode = "default" | "status";

/** Require Discovery parameters and optionally check enum values and response statuses. */
export type StrictClient<
  T,
  Mode extends "required" | "enums" = "required",
  View extends ResponseMode = "default",
> = {
  [K in keyof T]: K extends "context"
    ? T[K]
    : T[K] extends {
          readonly [strictMethod]?: infer M extends Record<Mode, Record<View, unknown>>;
        }
      ? M[Mode][View]
      : StrictClient<T[K], Mode, View>;
};

export interface Method<
  P,
  T,
  Keys extends keyof P = never,
  Download extends boolean = false,
  Enums = unknown,
> extends Calls<P, T> {
  readonly [strictMethod]?: {
    required: CheckedCalls<P & Required<Pick<P, Keys>>, T, Download>;
    enums: CheckedCalls<P & Required<Pick<P, Keys>> & Enums, T, Download>;
  };
}

type CheckedCalls<P, T, Download extends boolean> = {
  [V in ResponseMode]: Download extends true ? DownloadCalls<P, T, V> : StrictCalls<P, T, V>;
};

// Only calls that rule out alt=media can assume the Discovery metadata schema.
type DownloadCalls<P, T, V extends ResponseMode> = (unknown extends T
  ? unknown
  : StrictCalls<P & { alt?: "json" }, T, V>) &
  OptionCalls<P, unknown, V>;

type Digit = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
type StatusCodes<H extends number> = `${H}${Digit}${Digit}` extends `${infer N extends number}`
  ? N
  : never;

type WithStatus<S extends number, T> = ApiResponse<T> & { status: S };
type SuccessData<T, R> = Result<
  Exclude<T, void> | undefined | (R extends undefined ? "" : never),
  R
>;
type EmptyData<T, R> = R extends "stream" ? null : R extends "text" ? "" : Result<T, R>;

// A service's type cannot tell us which statuses client or global defaults accept.
type StatusResponse<T, R> =
  | WithStatus<Exclude<StatusCodes<2>, 204 | 205>, SuccessData<T, R>>
  | WithStatus<204 | 205, EmptyData<undefined, R>>
  | WithStatus<304, EmptyData<"", R>>
  | WithStatus<0 | Exclude<StatusCodes<1 | 3 | 4 | 5 | 6 | 7 | 8 | 9>, 304>, Result<unknown, R>>;

type ResponseType<O> = O extends RequestOptions
  ? "responseType" extends keyof O
    ? O["responseType"]
    : undefined
  : undefined;

type StrictResponse<T, V, O = undefined> = V extends "status"
  ? StatusResponse<T, ResponseType<O>>
  : ApiResponse<Result<T, ResponseType<O>>>;

type StrictCallback<T, V, O = undefined> = (
  error: Error | null,
  response?: StrictResponse<T, V, O>,
) => void;

interface OptionCalls<P, T, V> {
  (params: MethodParams<P>, callback: StrictCallback<T, V>): void;
  (params: MethodParams<P>): Promise<StrictResponse<T, V>>;
  <O extends RequestOptions | undefined>(
    params: MethodParams<P>,
    options: O,
  ): Promise<StrictResponse<T, V, O>>;
  <O extends RequestOptions>(
    params: MethodParams<P>,
    options: O,
    callback: StrictCallback<T, V, O>,
  ): void;
}

interface StrictCalls<P, T, V> extends OptionCalls<P, T, V> {
  (...args: {} extends P ? [] : never): Promise<StrictResponse<T, V>>;
  (...args: {} extends P ? [callback: StrictCallback<T, V>] : never): void;
}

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
