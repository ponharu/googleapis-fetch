import type { GoogleRequestOptions } from "./api-request.js";
import { JWT, type JWTOptions } from "./jwt.js";
import { OAuth2Client } from "./oauth2.js";
export { JWT, type JWTOptions } from "./jwt.js";
export {
  OAuth2Client,
  OAuth2Client as OAuth2,
  OAuth2Error,
  CodeChallengeMethod,
  type Credentials,
  type TokenInfo,
  type GenerateAuthUrlOpts,
  type GetTokenOptions,
  type OAuth2ClientOptions,
} from "./oauth2.js";

export interface CredentialBody {
  client_email?: string;
  private_key?: string;
  universe_domain?: string;
}

export interface JWTInput extends CredentialBody {
  type?: string;
  private_key_id?: string;
  client_id?: string;
  client_secret?: string;
  refresh_token?: string;
  project_id?: string;
  quota_project_id?: string;
}

export interface GoogleAuthOptions {
  credentials?: JWTInput;
  authClient?: OAuth2Client;
  apiKey?: string;
  clientOptions?: JWTOptions;
  scopes?: string | string[];
  projectId?: string;
  keyFile?: string;
  keyFilename?: string;
}

/** Exactly one supported source of explicit credentials. */
export type StrictGoogleAuthOptions = GoogleAuthOptions & {
  clientOptions?: JWTOptions & { keyFile?: never };
  keyFile?: never;
  keyFilename?: never;
} & (
    | { apiKey: string; authClient?: never; credentials?: never }
    | { authClient: OAuth2Client; apiKey?: never; credentials?: never }
    | {
        credentials:
          | { type?: "service_account"; client_email: string; private_key: string }
          | {
              type: "authorized_user";
              client_id: string;
              client_secret: string;
              refresh_token: string;
            };
        apiKey?: never;
        authClient?: never;
      }
  );

class ApiKeyClient extends JWT {
  constructor(
    private readonly apiKey: string,
    private readonly settings?: JWTOptions,
  ) {
    super(settings);
  }
  override createScoped(scopes: string | string[]): JWT {
    return new ApiKeyClient(this.apiKey, { ...this.settings, scopes });
  }
  override async getRequestHeaders() {
    return new Headers({ "x-goog-api-key": this.apiKey });
  }
  protected override async getAccessTokenAsync(): Promise<never> {
    throw new Error("API keys cannot issue access tokens");
  }
}

export class GoogleAuth {
  private client?: OAuth2Client;

  constructor(private readonly options: GoogleAuthOptions = {}) {}

  async request<T = unknown>(options: GoogleRequestOptions) {
    return (await this.getClient()).request<T>(options);
  }

  async authorizeRequest(options: { url?: string | URL; headers?: HeadersInit } = {}) {
    const credentials = await this.getRequestHeaders(options.url);
    const headers =
      options.headers instanceof Headers ? options.headers : new Headers(options.headers);
    credentials.forEach((value, name) => headers.set(name, value));
    return Object.assign(options, { headers });
  }

  async getRequestHeaders(url?: string | URL) {
    return (await this.getClient()).getRequestHeaders(url);
  }

  async getRequestHeadersForRetry(url: URL, previous: Headers) {
    return (await this.getClient()).getRequestHeadersForRetry(url, previous);
  }

  async getAccessToken() {
    return (await (await this.getClient()).getAccessToken()).token;
  }

  getCredentials(): Promise<CredentialBody>;
  getCredentials(callback: (error: Error | null, credentials?: CredentialBody) => void): void;
  getCredentials(callback?: (error: Error | null, credentials?: CredentialBody) => void) {
    const result = this.getCredentialsAsync();
    if (!callback) return result;
    void result.then((credentials) => callback(null, credentials), callback);
  }

  private async getCredentialsAsync(): Promise<CredentialBody> {
    await this.getClient();
    const { credentials } = this.options;
    if (!credentials) throw new Error("getCredentials requires explicit JSON credentials");
    const { client_email, private_key, universe_domain } = credentials;
    return { client_email, private_key, universe_domain };
  }

  async getProjectId() {
    const id = this.options.projectId ?? this.options.credentials?.project_id;
    if (!id) throw new Error("No project ID provided");
    return id;
  }

  async getClient(): Promise<OAuth2Client> {
    if (this.client) return this.client;
    const { authClient, credentials, apiKey, keyFile, keyFilename } = this.options;
    if (keyFile || keyFilename)
      throw new Error("File credentials are unsupported. Pass credentials directly.");
    if ([authClient, credentials, apiKey].filter(Boolean).length !== 1)
      throw new Error(
        "Supply exactly one of credentials, authClient or apiKey. Automatic credential discovery is unsupported.",
      );
    if (authClient) this.client = authClient;
    else if (apiKey) this.client = this.fromAPIKey(apiKey);
    else if (credentials) this.client = this.fromJSON(credentials);
    else throw new Error("Missing credentials");
    return this.client;
  }

  fromAPIKey(apiKey: string, options = this.options.clientOptions): JWT {
    if (!apiKey) throw new Error("Missing API key");
    return new ApiKeyClient(apiKey, options);
  }

  fromJSON(
    json: JWTInput & { client_email: string; private_key: string; type?: "service_account" },
    options?: JWTOptions,
  ): JWT;
  fromJSON(json: JWTInput, options?: JWTOptions): OAuth2Client;
  fromJSON(json: JWTInput, clientOptions = this.options.clientOptions): OAuth2Client {
    const { scopes } = this.options;
    const quotaProjectId = json.quota_project_id ?? clientOptions?.quotaProjectId;
    if (json.type === "authorized_user") {
      const { client_id, client_secret, refresh_token } = json;
      if (!client_id || !client_secret || !refresh_token)
        throw new Error("Incomplete authorized_user credentials");
      const client = new OAuth2Client({
        ...clientOptions,
        quotaProjectId,
        clientId: client_id,
        clientSecret: client_secret,
      });
      client.setCredentials({ refresh_token });
      return client;
    }
    if (json.type && json.type !== "service_account")
      throw new Error("Unsupported credential type: " + json.type);
    if (!json.client_email || !json.private_key)
      throw new Error("Missing service account client_email or private_key");
    return new JWT({
      ...clientOptions,
      quotaProjectId,
      email: json.client_email,
      key: json.private_key,
      keyId: json.private_key_id,
      scopes: scopes ?? clientOptions?.scopes,
    });
  }
}

export class AuthPlus extends GoogleAuth {
  OAuth2 = OAuth2Client;
  OAuth2Client = OAuth2Client;
  JWT = JWT;
  GoogleAuth = GoogleAuth;

  override getClient(options?: GoogleAuthOptions) {
    return options === undefined ? super.getClient() : new GoogleAuth(options).getClient();
  }
}

export const auth = /* @__PURE__ */ new AuthPlus();
export { LoginTicket, type VerifyIdTokenOptions, type TokenPayload } from "./login.js";
export type { GoogleRequestOptions } from "./api-request.js";
