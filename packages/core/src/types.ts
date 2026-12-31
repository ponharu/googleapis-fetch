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
    : T[K] extends { readonly [strictMethod]?: infer M extends MethodDetails }
      ? CheckedCalls<M, Mode, View>
      : StrictClient<T[K], Mode, View>;
};

interface MethodDetails {
  params: unknown;
  data: unknown;
  required: PropertyKey;
  download: boolean;
  enums: unknown;
  defaults: unknown;
}

// Guard literals against extra keys while keeping the structural fallback for variables.
type KnownKeys<O, Allowed> = O extends object
  ? Record<Exclude<keyof O, keyof Allowed>, never>
  : unknown;
type KnownOptions<O> = O &
  KnownKeys<O, RequestOptions> &
  (O extends { retryConfig: infer Retry }
    ? { retryConfig: KnownKeys<Retry, NonNullable<RequestOptions["retryConfig"]>> }
    : unknown);

export type ServiceSettings<R, P> = { responseType: R; params?: P };

export interface ServiceConstructor<T> {
  readonly prototype: T;
  new <const O extends RequestOptions>(options: () => O): Configured<T, O>;
  new <
    R extends RequestOptions["responseType"],
    const P extends RequestOptions["params"] = undefined,
  >(
    options: ClientOptions & ServiceSettings<R, P>,
  ): Configured<T, ServiceSettings<R, P>>;
  new <
    R extends RequestOptions["responseType"] = undefined,
    const P extends RequestOptions["params"] = undefined,
  >(
    options: ClientOptions & Partial<ServiceSettings<R, P>>,
  ): Configured<T, Partial<ServiceSettings<R, P>>>;
  new (options?: RequestOptions | (() => RequestOptions)): T;
}

export type Configured<T, D> = [
  Setting<D, "responseType"> | (unknown extends Alt<D> ? undefined : Alt<D>),
] extends [undefined]
  ? T
  : ApplyDefaults<T, D>;

type ApplyDefaults<T, D> = T extends { readonly [strictMethod]?: infer M extends MethodDetails }
  ? Method<M["params"], M["data"], M["required"] & keyof M["params"], M["download"], M["enums"], D>
  : { [K in keyof T]: K extends "context" ? APIRequestContext<D> : ApplyDefaults<T[K], D> };

export interface APIRequestContext<D = {}> {
  readonly _options: ClientOptions & D;
}

export interface Method<
  P,
  T,
  Keys extends keyof P = never,
  Download extends boolean = false,
  Enums = unknown,
  D = {},
> extends Calls<P, T, D> {
  readonly [strictMethod]?: {
    params: P;
    data: T;
    required: Keys;
    download: Download;
    enums: Enums;
    defaults: D;
  };
}

// Direct alt wins. An omitted or optional "json" still needs the merged defaults.
type CheckedCalls<
  M extends MethodDetails,
  Mode,
  V,
  P = M["params"] &
    Required<Pick<M["params"], M["required"] & keyof M["params"]>> &
    (Mode extends "enums" ? M["enums"] : unknown),
  T = M["data"],
  D = M["defaults"],
> = M["download"] extends true
  ? OptionCalls<P & { alt: "json" }, T, V, D> &
      StrictCalls<P & { alt?: "json" }, T, V, D, true> &
      OptionCalls<P, unknown, V, D>
  : StrictCalls<P, T, V, D>;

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

type Setting<O, K extends PropertyKey> = O extends unknown
  ? K extends keyof O
    ? O[K]
    : undefined
  : never;
type Inherit<Value, Default> = Value extends undefined ? Default : Value;
type ResponseType<O, D> = Inherit<Setting<O, "responseType">, Setting<D, "responseType">>;
type Alt<O> = Setting<Setting<O, "params">, "alt">;
type Metadata<T, D, O> = [Inherit<Alt<O>, Alt<D>>] extends ["json" | undefined] ? T : unknown;

type StrictResponse<
  T,
  V,
  D,
  Download,
  O = undefined,
  Data = Download extends true ? Metadata<T, D, O> : T,
  R = ResponseType<O, D>,
> = V extends "status" ? StatusResponse<Data, R> : ApiResponse<Result<Data, R>>;

type StrictCallback<T, V, D, Download, O = undefined> = (
  error: Error | null,
  response?: StrictResponse<T, V, D, Download, O>,
) => void;

interface OptionCalls<P, T, V, D, Download = false> {
  (params: MethodParams<P>, callback: StrictCallback<T, V, D, Download>): void;
  (params: MethodParams<P>): Promise<StrictResponse<T, V, D, Download>>;
  <const O extends RequestOptions | undefined>(
    params: MethodParams<P>,
    options: O,
  ): Promise<StrictResponse<T, V, D, Download, O>>;
  <const O extends RequestOptions>(
    params: MethodParams<P>,
    options: O,
    callback: StrictCallback<T, V, D, Download, O>,
  ): void;
}

interface StrictCalls<P, T, V, D, Download = false> extends OptionCalls<P, T, V, D, Download> {
  (...args: {} extends P ? [] : never): Promise<StrictResponse<T, V, D, Download>>;
  (...args: {} extends P ? [callback: StrictCallback<T, V, D, Download>] : never): void;
}

interface Calls<P, T, D> {
  // Keep untyped options on the promise overload without losing contextual callback types.
  <const O>(
    params: MethodParams<P>,
    options: KnownOptions<O> & (O extends RequestOptions | undefined ? unknown : never),
  ): Promise<ApiResponse<Result<T, ResponseType<O, D>>>>;
  (
    params: MethodParams<P>,
    callback: BodyResponseCallback<Result<T, Setting<D, "responseType">>>,
  ): void;
  <const O extends RequestOptions | undefined>(
    params: MethodParams<P>,
    options: KnownOptions<O>,
  ): Promise<ApiResponse<Result<T, ResponseType<O, D>>>>;
  <R extends RequestOptions["responseType"] = undefined>(
    params: MethodParams<P>,
    options?: RequestOptions & { responseType?: R },
  ): Promise<ApiResponse<Result<T, Inherit<R, Setting<D, "responseType">>>>>;
  (...args: {} extends P ? [] : never): Promise<ApiResponse<Result<T, Setting<D, "responseType">>>>;
  <const O extends RequestOptions>(
    params: MethodParams<P>,
    options: KnownOptions<O>,
    callback: BodyResponseCallback<Result<T, ResponseType<O, D>>>,
  ): void;
  <R extends RequestOptions["responseType"] = undefined>(
    params: MethodParams<P>,
    options: RequestOptions & { responseType?: R },
    callback: BodyResponseCallback<Result<T, Inherit<R, Setting<D, "responseType">>>>,
  ): void;
  (
    ...args: {} extends P
      ? [callback: BodyResponseCallback<Result<T, Setting<D, "responseType">>>]
      : never
  ): void;
}
