import { withDeadline, joinPending, type Pending } from "./deadline.js";
export interface VerifyIdTokenOptions {
  idToken: string;
  audience?: string | string[];
  maxExpiry?: number;
}

export interface TokenPayload {
  iss: string;
  sub: string;
  aud: string;
  exp: number;
  iat: number;
  at_hash?: string;
  email_verified?: boolean;
  azp?: string;
  email?: string;
  profile?: string;
  picture?: string;
  name?: string;
  given_name?: string;
  family_name?: string;
  nonce?: string;
  hd?: string;
  locale?: string;
}

export class LoginTicket {
  constructor(
    private readonly envelope?: string,
    private readonly payload?: TokenPayload,
  ) {}
  getEnvelope() {
    return this.envelope;
  }
  getPayload() {
    return this.payload;
  }
  getUserId() {
    return this.payload?.sub ?? null;
  }
  getAttributes() {
    return { envelope: this.envelope, payload: this.payload };
  }
}

type GoogleKey = JsonWebKey & { kid: string };
type Keys = { keys: GoogleKey[]; expires: number; fetched: number };

export class GoogleTokenVerifier {
  private cached?: Keys;
  private pending?: Pending<Keys>;

  constructor(
    private readonly fetcher: typeof fetch,
    private readonly timeout: number,
  ) {}

  async verify({ idToken, audience, maxExpiry = 86400 }: VerifyIdTokenOptions) {
    const audiences = Array.isArray(audience) ? [...audience] : [audience];
    if (!audiences.length || audiences.some((a) => typeof a !== "string" || !a.trim()))
      throw new Error("Expected a Google client ID");
    if (!Number.isFinite(maxExpiry) || maxExpiry <= 0) throw new RangeError("Invalid maxExpiry");
    if (typeof idToken !== "string" || idToken.length > 16384) throw invalid();
    const parts = idToken.split(".");
    if (parts.length !== 3) throw invalid();
    const [header, claims, sig] = parts;
    const { alg, kid, crit } = parse(header);
    if (alg !== "RS256" || typeof kid !== "string" || !kid || crit !== undefined) throw invalid();
    const signature = decode(sig);
    const jwk = await this.findKey(kid);
    if (!jwk) throw invalid();
    const key = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const bytes = new TextEncoder().encode(header + "." + claims);
    if (!(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, bytes))) throw invalid();
    const payload = parse(claims);
    const { iss, aud, sub, iat, exp, nbf } = payload;
    const now = Date.now() / 1000;
    if (
      (iss !== "accounts.google.com" && iss !== "https://accounts.google.com") ||
      typeof aud !== "string" ||
      !audiences.includes(aud) ||
      typeof sub !== "string" ||
      !sub ||
      !Number.isSafeInteger(iat) ||
      !Number.isSafeInteger(exp) ||
      iat > now + 300 ||
      exp <= now ||
      exp <= iat ||
      exp >= now + maxExpiry ||
      (nbf !== undefined && (!Number.isSafeInteger(nbf) || nbf > now)) ||
      (payload.email_verified !== undefined && typeof payload.email_verified !== "boolean")
    )
      throw invalid();
    return new LoginTicket(header, payload);
  }

  private async findKey(kid: string) {
    const now = Date.now();
    const match = (key: GoogleKey) => key.kid === kid;
    if (this.cached && this.cached.expires > now) {
      const known = this.cached.keys.find(match);
      // Bound extra downloads when many tokens reference an unknown key.
      if (known || now - this.cached.fetched < 60000) return known;
    }
    const shared = joinPending(this.pending, this.timeout);
    if (shared) return (await shared).keys.find(match);
    const promise = withDeadline(this.timeout, (signal) => this.download(signal))
      .then((keys) => {
        if (this.pending?.promise !== promise) throw new Error("Signing key request superseded");
        this.cached = keys;
        return keys;
      })
      .finally(() => {
        if (this.pending?.promise === promise) this.pending = undefined;
      });
    this.pending = { promise, expires: now + this.timeout };
    return (await promise).keys.find(match);
  }

  private async download(signal: AbortSignal): Promise<Keys> {
    const fetcher = this.fetcher;
    const response = await fetcher("https://www.googleapis.com/oauth2/v3/certs", {
      redirect: "manual",
      signal,
    });
    if (!response.ok) throw new Error("Unable to fetch Google signing keys");
    const { keys } = await response.json();
    const control = response.headers.get("cache-control") ?? "";
    const ttl = Number(/(?:^|,)\s*max-age=(\d+)/i.exec(control)?.[1] ?? 0);
    const age = Number(response.headers.get("age") ?? 0);
    const fetched = Date.now();
    const seconds = /no-store|no-cache/i.test(control)
      ? 0
      : Math.max(0, Math.min(86400, ttl - Math.max(0, age)));
    return {
      keys: keys.filter((k: GoogleKey) => k.kty === "RSA" && k.use === "sig" && k.alg === "RS256"),
      fetched,
      expires: fetched + seconds * 1000,
    };
  }
}

function invalid() {
  return new Error("Invalid Google ID token");
}

function parse(part: string) {
  try {
    const object = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(decode(part)));
    if (object && typeof object === "object" && !Array.isArray(object)) return object;
  } catch {
    /* Avoid including token contents in errors. */
  }
  throw invalid();
}

function decode(part: string) {
  if (!/^[\w-]+$/.test(part) || part.length % 4 === 1) throw invalid();
  return Uint8Array.from(atob(part.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
}
