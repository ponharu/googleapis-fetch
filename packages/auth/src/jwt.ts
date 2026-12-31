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
  scopes?: string | string[];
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
    this.scopes = config.scopes;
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

  protected override supportsRefreshHandler() {
    return false;
  }

  protected override async requestRefresh(signal?: AbortSignal) {
    const { email, key, keyId, subject, additionalClaims } = this.config;
    const { scopes } = this;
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
    const privateKey = await importPrivateKey(key);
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

async function importPrivateKey(key: string) {
  if (key.includes("\\n"))
    throw new Error(
      "Use real line breaks in the PKCS#8 PEM key. Parse the service account JSON once.",
    );
  if (key.includes("-----BEGIN RSA PRIVATE KEY-----"))
    throw new Error(
      "PKCS#1 keys are unsupported. Supply a PKCS#8 PEM key beginning with BEGIN PRIVATE KEY.",
    );
  if (key.includes("-----BEGIN ENCRYPTED PRIVATE KEY-----"))
    throw new Error("Encrypted keys are unsupported. Supply an unencrypted PKCS#8 PEM key.");
  const pem = key
    .replace("-----BEGIN PRIVATE KEY-----", "")
    .replace("-----END PRIVATE KEY-----", "")
    .replace(/\s/g, "");
  try {
    return await crypto.subtle.importKey(
      "pkcs8",
      Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)),
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["sign"],
    );
  } catch {
    throw new Error(
      "Invalid service account key. Supply an unencrypted RSA private key in PKCS#8 PEM format.",
    );
  }
}

function encode(value: unknown) {
  return base64url(new TextEncoder().encode(JSON.stringify(value)));
}
