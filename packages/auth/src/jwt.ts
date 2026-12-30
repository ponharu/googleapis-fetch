import {
  OAuth2Client,
  base64url,
  tokenEndpoint,
  type Credentials,
  type OAuth2ClientOptions,
} from "./oauth2.js";

export interface JWTOptions extends OAuth2ClientOptions {
  email?: string;
  key?: string;
  keyId?: string;
  keyFile?: string;
  scopes?: string | string[];
  subject?: string;
  additionalClaims?: Record<string, unknown>;
}

export class JWT extends OAuth2Client {
  private readonly config: JWTOptions;

  constructor(
    options?: JWTOptions | string,
    keyFile?: string,
    key?: string,
    scopes?: string | string[],
    subject?: string,
    keyId?: string,
  ) {
    const config =
      typeof options === "object"
        ? options
        : { email: options, keyFile, key, scopes, subject, keyId };
    super(config);
    if (config.keyFile) throw new Error("keyFile is unsupported. Pass a PKCS#8 PEM key directly.");
    this.config = config;
  }

  authorize(callback: (err: Error | null, result?: Credentials) => void): void;
  authorize(): Promise<Credentials>;
  authorize(callback?: (err: Error | null, result?: Credentials) => void) {
    const result = this.authorizeAsync();
    if (!callback) return result;
    void result.then((credentials) => callback(null, credentials), callback);
  }

  private async authorizeAsync() {
    await this.getAccessToken();
    return this.credentials;
  }

  createScoped(scopes: string | string[]) {
    return new JWT({ ...this.config, scopes });
  }

  protected override async requestRefresh(signal?: AbortSignal) {
    const { email, key, keyId, scopes, subject, additionalClaims } = this.config;
    const scope = Array.isArray(scopes) ? scopes.join(" ") : scopes;
    if (!email || !key || !scope) throw new Error("JWT requires email, key and scopes");
    const iat = Math.floor(Date.now() / 1000);
    const header = encode({ alg: "RS256", typ: "JWT", kid: keyId });
    const claims = encode({
      ...additionalClaims,
      iss: email,
      sub: subject,
      scope,
      aud: tokenEndpoint,
      iat,
      exp: iat + 3600,
    });
    const message = header + "." + claims;
    const pem = key
      .replace("-----BEGIN PRIVATE KEY-----", "")
      .replace("-----END PRIVATE KEY-----", "")
      .replace(/\s/g, "");
    const privateKey = await crypto.subtle.importKey(
      "pkcs8",
      Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)),
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const signature = await crypto.subtle.sign(
      "RSASSA-PKCS1-v1_5",
      privateKey,
      new TextEncoder().encode(message),
    );
    return this.exchange(
      new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: message + "." + base64url(new Uint8Array(signature)),
      }),
      signal,
    );
  }
}

function encode(value: unknown) {
  return base64url(new TextEncoder().encode(JSON.stringify(value)));
}
