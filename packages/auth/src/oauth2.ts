import { withDeadline, joinPending, type Pending } from "./deadline.js";
import { apiRequest, type GoogleRequestOptions } from "./api-request.js";
import { GoogleTokenVerifier, type VerifyIdTokenOptions, type LoginTicket } from "./login.js";
import type { GaxiosResponse, BodyResponseCallback } from "../../core/src/types.js";
export interface Credentials {
  access_token?: string | null;
  refresh_token?: string | null;
  expiry_date?: number | null;
  token_type?: string | null;
  scope?: string;
  id_token?: string | null;
}

export interface TokenInfo {
  aud: string;
  user_id?: string;
  scopes: string[];
  expiry_date: number;
  sub?: string;
  azp?: string;
  access_type?: string;
  email?: string;
  email_verified?: boolean;
}

export interface OAuth2ClientOptions {
  quotaProjectId?: string;
  tokenTimeoutMillis?: number;
  client_id?: string;
  client_secret?: string;
  redirect_uris?: string[];
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
  eagerRefreshThresholdMillis?: number;
  fetch?: typeof globalThis.fetch;
}

export interface GenerateAuthUrlOpts {
  scope?: string | string[];
  state?: string;
  access_type?: "online" | "offline";
  prompt?: string;
  login_hint?: string;
  include_granted_scopes?: boolean;
  redirect_uri?: string;
  code_challenge?: string;
  code_challenge_method?: "plain" | "S256";
  hd?: string;
  [key: string]: string | string[] | boolean | undefined;
}

export interface GetTokenOptions {
  code: string;
  codeVerifier?: string;
  redirect_uri?: string;
  client_id?: string;
}

type RefreshHandler = () => Promise<{ access_token: string; expiry_date: number }>;

type RevokeCallback = (err: Error | null, res?: Response) => void;

type TokenCallback<T> = (err: Error | null, token?: T | null, res?: Response | null) => void;

export const CodeChallengeMethod = { Plain: "plain", S256: "S256" } as const;
export type CodeChallengeMethod = (typeof CodeChallengeMethod)[keyof typeof CodeChallengeMethod];

export class OAuth2Error extends Error {
  readonly response: { status: number; data: { error: string; error_description?: string } };

  constructor(
    readonly error: string,
    readonly status: number,
    readonly error_description?: string,
  ) {
    super(error_description ? error + ": " + error_description : error);
    this.name = "OAuth2Error";
    this.response = { status, data: { error, error_description } };
  }
}

export const tokenEndpoint = "https://oauth2.googleapis.com/token";

export class OAuth2Client {
  quotaProjectId?: string;
  private handler?: RefreshHandler;
  private handlerCalls = { started: 0, applied: 0 };
  private verifier?: GoogleTokenVerifier;
  private current: Credentials = {};
  private snapshot: Credentials = {};
  private readonly options: OAuth2ClientOptions;
  private pending?: Pending<{ credentials: Credentials; res: Response }>;
  private readonly timeout: number;
  private readonly refreshThreshold: number;
  private retryable = new WeakMap<Headers, Credentials>();
  private readonly listeners = new Set<(tokens: Credentials) => void>();

  constructor(options?: OAuth2ClientOptions | string, clientSecret?: string, redirectUri?: string) {
    this.options =
      typeof options === "object"
        ? {
            ...options,
            clientId: options.clientId || options.client_id,
            clientSecret: options.clientSecret || options.client_secret,
            redirectUri: options.redirectUri || options.redirect_uris?.[0],
          }
        : { clientId: options, clientSecret, redirectUri };
    this.quotaProjectId = this.options.quotaProjectId;
    this.timeout = this.options.tokenTimeoutMillis ?? 30000;
    if (!Number.isInteger(this.timeout) || this.timeout <= 0 || this.timeout > 2147483647)
      throw new RangeError("tokenTimeoutMillis must be an integer from 1 to 2147483647");
    this.refreshThreshold = this.options.eagerRefreshThresholdMillis ?? 300000;
    if (!Number.isFinite(this.refreshThreshold) || this.refreshThreshold < 0)
      throw new RangeError("eagerRefreshThresholdMillis must be a finite non-negative number");
  }

  get refreshHandler(): RefreshHandler | undefined {
    return this.handler;
  }

  set refreshHandler(handler: RefreshHandler | undefined) {
    if (this.handler !== handler) this.handlerCalls = { started: 0, applied: 0 };
    this.handler = handler;
  }

  get credentials(): Credentials {
    return this.current;
  }

  set credentials(credentials: Credentials) {
    this.setCredentials(credentials);
  }

  setCredentials(credentials: Credentials) {
    this.retryable = new WeakMap();
    this.handlerCalls = { started: 0, applied: 0 };
    this.current = credentials;
    this.snapshot = { ...credentials };
    this.pending = undefined;
  }

  private syncCredentials() {
    if (
      this.snapshot.access_token !== this.current.access_token ||
      this.snapshot.refresh_token !== this.current.refresh_token
    )
      this.setCredentials(this.current);
  }

  on(event: "tokens", listener: (tokens: Credentials) => void) {
    if (event === "tokens") this.listeners.add(listener);
    return this;
  }

  off(event: "tokens", listener: (tokens: Credentials) => void) {
    if (event === "tokens") this.listeners.delete(listener);
    return this;
  }

  generateAuthUrl(options: GenerateAuthUrlOpts = {}) {
    if (options.code_challenge_method && !options.code_challenge)
      throw new Error("code_challenge is required");
    const params = form({
      response_type: "code",
      ...options,
      client_id: options.client_id || this.options.clientId,
      redirect_uri: options.redirect_uri || this.options.redirectUri,
      code_challenge_method:
        options.code_challenge_method ?? (options.code_challenge ? "S256" : undefined),
    });
    return "https://accounts.google.com/o/oauth2/v2/auth?" + params;
  }

  async generateCodeVerifierAsync() {
    const codeVerifier = base64url(crypto.getRandomValues(new Uint8Array(96)));
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(codeVerifier));
    return { codeVerifier, codeChallenge: base64url(new Uint8Array(digest)) };
  }

  getToken(input: string | GetTokenOptions, callback: TokenCallback<Credentials>): void;
  getToken(input: string | GetTokenOptions): Promise<{ tokens: Credentials; res: Response }>;
  getToken(input: string | GetTokenOptions, callback?: TokenCallback<Credentials>) {
    const result = this.getTokenAsync(input);
    if (!callback) return result;
    void result.then(
      ({ tokens, res }) => callback(null, tokens, res),
      (error) =>
        callback(error, null, error?.response instanceof Response ? error.response : undefined),
    );
  }

  private async getTokenAsync(input: string | GetTokenOptions) {
    const opts = typeof input === "string" ? { code: input } : input;
    const result = await this.exchange(
      form({
        client_id: opts.client_id || this.options.clientId,
        client_secret: this.options.clientSecret,
        redirect_uri: opts.redirect_uri || this.options.redirectUri,
        code: opts.code,
        code_verifier: opts.codeVerifier,
        grant_type: "authorization_code",
      }),
    );
    this.notify(result.tokens);
    return result;
  }

  async getRequestHeaders(_url?: string | URL): Promise<Headers> {
    this.syncCredentials();
    const { token } = await this.getAccessToken();
    const headers = this.authorization(token);
    const { access_token, refresh_token, expiry_date } = this.credentials;
    if (access_token === token && refresh_token && expiry_date == null)
      this.retryable.set(headers, this.credentials);
    return headers;
  }

  async getRequestHeadersForRetry(_url: URL, previous: Headers): Promise<Headers | undefined> {
    this.syncCredentials();
    const sent = this.retryable.get(previous);
    if (!sent) return;
    if (this.credentials === sent) await this.refreshAccessToken();
    this.syncCredentials();
    if (!this.retryable.has(previous) || !this.credentials.access_token) return;
    return this.authorization(this.credentials.access_token);
  }

  private authorization(token: string) {
    const headers = new Headers({
      authorization: (this.credentials.token_type || "Bearer") + " " + token,
    });
    if (this.quotaProjectId) headers.set("x-goog-user-project", this.quotaProjectId);
    return headers;
  }

  getAccessToken(callback: TokenCallback<string>): void;
  getAccessToken(): Promise<{ token: string; res?: Response }>;
  getAccessToken(callback?: TokenCallback<string>) {
    const result = this.getAccessTokenAsync();
    if (!callback) return result;
    void result.then(({ token, res }) => callback(null, token, res), callback);
  }

  protected async getAccessTokenAsync(): Promise<{ token: string; res?: Response }> {
    const { access_token, expiry_date } = this.credentials;
    if (access_token && (expiry_date == null || expiry_date > Date.now() + this.refreshThreshold)) {
      return { token: access_token };
    }
    if (!this.credentials.refresh_token && this.refreshHandler && this.supportsRefreshHandler())
      return this.runRefreshHandler(this.refreshHandler);
    const { credentials, res } = await this.refreshAccessToken();
    if (!credentials.access_token) throw new Error("Missing access token");
    return { token: credentials.access_token, res };
  }

  protected supportsRefreshHandler() {
    return true;
  }

  private async runRefreshHandler(handler: RefreshHandler) {
    this.syncCredentials();
    const calls = this.handlerCalls;
    const id = ++calls.started;
    const result = await withDeadline(this.timeout, () => handler.call(this));
    const { access_token, expiry_date } = result ?? {};
    if (typeof access_token !== "string" || !/^[!-~]+$/.test(access_token))
      throw new Error("No valid access token returned by refreshHandler");
    if (!Number.isFinite(expiry_date) || expiry_date <= Date.now())
      throw new Error("Invalid expiry_date returned by refreshHandler");
    this.syncCredentials();
    if (this.handlerCalls !== calls) throw new Error("Credentials changed during token refresh");
    // Concurrent callers each get their own token. A slower, older call cannot roll back the cache.
    if (id > calls.applied) {
      calls.applied = id;
      this.current = { access_token, expiry_date };
      this.snapshot = { ...this.current };
    }
    return { token: access_token };
  }

  refreshAccessToken(callback: TokenCallback<Credentials>): void;
  refreshAccessToken(): Promise<{ credentials: Credentials; res: Response }>;
  refreshAccessToken(callback?: TokenCallback<Credentials>) {
    const result = this.refreshAccessTokenAsync();
    if (!callback) return result;
    void result.then(({ credentials, res }) => callback(null, credentials, res), callback);
  }

  private refreshAccessTokenAsync() {
    this.syncCredentials();
    const shared = joinPending(this.pending, this.timeout);
    if (shared) return shared;
    const expires = Date.now() + this.timeout;
    const operation = withDeadline(this.timeout, (signal) => this.requestRefresh(signal))
      .then(({ tokens, res }) => {
        this.syncCredentials();
        if (this.pending?.promise !== operation)
          throw new Error("Credentials changed during token refresh");
        this.current = {
          ...tokens,
          refresh_token: tokens.refresh_token ?? this.credentials.refresh_token,
        };
        this.snapshot = { ...this.current };
        const credentials = this.credentials;
        this.notify(credentials);
        return { credentials, res };
      })
      .finally(() => {
        if (this.pending?.promise === operation) this.pending = undefined;
      });
    this.pending = { promise: operation, expires };
    return operation;
  }

  private notify(tokens: Credentials) {
    for (const listener of this.listeners) {
      try {
        listener({ ...tokens });
      } catch {
        console.error("OAuth2 tokens listener failed");
      }
    }
  }

  protected async requestRefresh(signal?: AbortSignal) {
    const refresh_token = this.credentials.refresh_token;
    if (!refresh_token) throw new Error("No refresh token available");
    return this.exchange(
      form({
        client_id: this.options.clientId,
        client_secret: this.options.clientSecret,
        grant_type: "refresh_token",
        refresh_token,
      }),
      signal,
    );
  }

  verifyIdToken(options: VerifyIdTokenOptions): Promise<LoginTicket>;
  verifyIdToken(
    options: VerifyIdTokenOptions,
    callback: (err: Error | null, ticket?: LoginTicket) => void,
  ): void;
  verifyIdToken(
    options: VerifyIdTokenOptions,
    callback?: (err: Error | null, ticket?: LoginTicket) => void,
  ) {
    this.verifier ??= new GoogleTokenVerifier(this.options.fetch ?? globalThis.fetch, this.timeout);
    const result = this.verifier.verify({
      ...options,
      audience: options.audience ?? this.options.clientId,
    });
    if (!callback) return result;
    void result.then((ticket) => callback(null, ticket), callback);
  }

  request<T = unknown>(options: GoogleRequestOptions): Promise<GaxiosResponse<T>>;
  request<T = unknown>(options: GoogleRequestOptions, callback: BodyResponseCallback<T>): void;
  request<T = unknown>(options: GoogleRequestOptions, callback?: BodyResponseCallback<T>) {
    const result = apiRequest(this, this.options.fetch ?? globalThis.fetch, options) as Promise<
      GaxiosResponse<T>
    >;
    if (!callback) return result;
    void result.then((response) => callback(null, response), callback);
  }

  async getTokenInfo(accessToken: string): Promise<TokenInfo> {
    const { data, res } = await this.post("https://oauth2.googleapis.com/tokeninfo", {
      headers: {
        authorization: "Bearer " + accessToken,
        "content-type": "application/x-www-form-urlencoded;charset=UTF-8",
      },
    });
    const { scope, expires_in, email_verified, ...info } = data ?? {};
    if (typeof scope !== "string" || !Number.isFinite(Number(expires_in)) || !(expires_in > 0))
      throw new OAuth2Error("invalid_token_response", res.status);
    return {
      ...info,
      ...(email_verified == null
        ? {}
        : { email_verified: email_verified === true || email_verified === "true" }),
      scopes: scope.split(" ").filter(Boolean),
      expiry_date: Date.now() + expires_in * 1000,
    };
  }

  revokeToken(token: string, callback: RevokeCallback): void;
  revokeToken(token: string): Promise<Response>;
  revokeToken(token: string, callback?: RevokeCallback) {
    const result = this.revoke(token);
    if (!callback) return result;
    void result.then((res) => callback(null, res), callback);
  }

  revokeCredentials(callback: RevokeCallback): void;
  revokeCredentials(): Promise<Response>;
  revokeCredentials(callback?: RevokeCallback) {
    const token = this.credentials.access_token;
    this.setCredentials({});
    const result = token
      ? this.revokeToken(token)
      : Promise.reject(new Error("No access token to revoke."));
    if (!callback) return result;
    void result.then((res) => callback(null, res), callback);
  }

  private async revoke(token: string) {
    const { res } = await this.post("https://oauth2.googleapis.com/revoke", {
      body: new URLSearchParams({ token }),
    });
    return res;
  }

  protected async exchange(
    body: URLSearchParams,
    signal?: AbortSignal,
  ): Promise<{ tokens: Credentials; res: Response }> {
    signal?.throwIfAborted();
    const { data, res } = signal
      ? await this.send(tokenEndpoint, { body }, signal)
      : await this.post(tokenEndpoint, { body });
    if (typeof data?.access_token !== "string" || !data.access_token)
      throw new OAuth2Error("invalid_token_response", res.status);
    const { expires_in, ...tokens } = data;
    if (expires_in != null) {
      if (!Number.isFinite(expires_in) || expires_in <= 0)
        throw new OAuth2Error("invalid_token_response", res.status);
      tokens.expiry_date = Date.now() + expires_in * 1000;
    }
    return { tokens, res };
  }

  private async post(url: string, init: RequestInit) {
    return withDeadline(this.timeout, (signal) => this.send(url, init, signal));
  }

  private async send(url: string, init: RequestInit, signal: AbortSignal) {
    const fetcher = this.options.fetch ?? globalThis.fetch;
    const res = await fetcher(url, { ...init, method: "POST", redirect: "manual", signal });
    const data = await res
      .clone()
      .json()
      .catch(() => null);
    if (!res.ok || data?.error) {
      throw new OAuth2Error(
        typeof data?.error === "string" && data.error ? data.error : "invalid_token_response",
        res.status,
        typeof data?.error_description === "string" ? data.error_description : undefined,
      );
    }
    return { res, data };
  }
}

function form(options: GenerateAuthUrlOpts) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(options)) {
    if (value !== undefined)
      params.set(key, Array.isArray(value) ? value.join(" ") : String(value));
  }
  return params;
}

export function base64url(bytes: Uint8Array) {
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
