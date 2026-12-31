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

/** Require Discovery parameters and optionally check their enum values. */
export type StrictClient<T, Mode extends "required" | "enums" = "required"> = {
  [K in keyof T]: K extends "context"
    ? T[K]
    : T[K] extends { readonly [strictMethod]?: infer M extends Record<Mode, unknown> }
      ? M[Mode]
      : StrictClient<T[K], Mode>;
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

type CheckedCalls<P, T, Download extends boolean> = Download extends true
  ? DownloadCalls<P, T>
  : StrictCalls<P, T>;

// Only calls that rule out alt=media can assume the Discovery metadata schema.
type DownloadCalls<P, T> = (unknown extends T ? unknown : StrictCalls<P & { alt?: "json" }, T>) &
  OptionCalls<P, unknown>;

type ResponseData<T, O> = O extends RequestOptions
  ? "responseType" extends keyof O
    ? Result<T, O["responseType"]>
    : T
  : T;

interface OptionCalls<P, T> {
  (params: MethodParams<P>, callback: BodyResponseCallback<T>): void;
  <O extends RequestOptions | undefined = undefined>(
    params: MethodParams<P>,
    options?: O,
  ): Promise<ApiResponse<ResponseData<T, O>>>;
  <O extends RequestOptions>(
    params: MethodParams<P>,
    options: O,
    callback: BodyResponseCallback<ResponseData<T, O>>,
  ): void;
}

interface StrictCalls<P, T> extends OptionCalls<P, T> {
  (...args: {} extends P ? [] : never): Promise<ApiResponse<T>>;
  (...args: {} extends P ? [callback: BodyResponseCallback<T>] : never): void;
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
