# Authentication

Pass an `auth` option to a service or an individual request. A string is an API key sent in the
`key` query parameter. To use a header instead, pass `new google.auth.GoogleAuth({ apiKey })`.
Custom clients can implement `getRequestHeaders(url)` and return a promise of Fetch `Headers`
or a plain `Record<string, string>`. Credentials override matching request headers without
changing the original objects. The optional `getRequestHeadersForRetry(url, previous)` hook
receives the original `Headers` instance or a `Headers` snapshot of the record. It can return
fresh credentials in the same format or `undefined` to skip recovery.

Token requests never follow redirects, so credentials stay at the token endpoint. Non-2xx
responses raise `OAuth2Error` with the status and any OAuth error details exposed by Fetch.

The aggregate package also exports `Auth`. For example, `import { Auth } from "googleapis-fetch"`
lets you use `new Auth.OAuth2Client()`, `Auth.JWT`, `Auth.GoogleAuth` and the `Auth.Credentials` type.
This namespace covers the SDK's supported clients, not every class in google-auth-library.

To detect a revoked grant, check `error instanceof Auth.OAuth2Error` and
`error.response.data.error === "invalid_grant"`. The response includes the status and OAuth
error fields only. The same values are available directly on the error.

`OAuth2Client.getToken`, `refreshAccessToken`, `getAccessToken` and `JWT.authorize` accept an
error-first callback as the last argument. Omit the callback to receive a promise. A token
exchange returns a Fetch `Response` on success. On failure, read OAuth details from the error.

## Quota projects

Set `quotaProjectId` on an OAuth2 or JWT client to send `x-goog-user-project` on API
requests, including retries. For trusted `authorized_user` and `service_account` JSON,
`quota_project_id` takes precedence over `GoogleAuth`'s `clientOptions.quotaProjectId`.
The configured project overrides a matching request header. Without a quota project,
the request header is preserved. The client does not read the environment or infer a
quota project from `project_id`.

## User consent

The OAuth2 constructor accepts Google client settings directly. Nonempty `clientId`,
`clientSecret` and `redirectUri` take precedence over `client_id`, `client_secret` and
the first entry in `redirect_uris`, respectively.

Create a separate client for each user. Save the verifier and a fresh random state in the user's
session before redirecting to the consent page.

```ts
const client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();
const url = client.generateAuthUrl({
  scope: ["https://www.googleapis.com/auth/drive.readonly"],
  access_type: "offline",
  state,
  code_challenge: codeChallenge,
  code_challenge_method: "S256",
});
```

On the callback, verify the returned state against the session before exchanging the code.
Restore the original verifier from that session.

```ts
const { tokens } = await client.getToken({ code, codeVerifier });
client.setCredentials(tokens);
const drive = google.drive({ version: "v3", auth: client });
```

Persist the refresh token securely. Google may omit it on subsequent exchanges. On a later
request, restore the user's credentials with `client.setCredentials({ refresh_token })`.
The client refreshes tokens within five minutes of expiry by default and shares concurrent
refresh-token exchanges. Set `eagerRefreshThresholdMillis` in the object form of the constructor to change
the interval. Use a finite, non-negative number of milliseconds. Zero defers refresh
until expiry. An access token without `expiry_date` (Unix milliseconds) is used as supplied.
If a bodyless GET or HEAD using that token fails with 401 or 403 and a refresh token is available,
the client can refresh and replay the request once. Concurrent failures share the refresh.
Explicit authorization headers and responses accepted by `validateStatus` bypass recovery.

Token requests have their own 30-second deadline, including reading the response body.
Set `tokenTimeoutMillis` on an OAuth2 or JWT client, or under `GoogleAuth.clientOptions`,
to change it. Cancelling one API request stops that caller waiting for a shared refresh.
If the exchange times out, callers receive a `TimeoutError` and a later request can try again.

## Use short-lived access tokens

If your application obtains tokens from a separate provider, assign a handler to an
OAuth2 client without a refresh token. Return a nonempty access token and a future
expiry time in Unix milliseconds.

```ts
declare const provider: { getToken(): Promise<{ token: string; expiresAt: Date }> };

const client = new google.auth.OAuth2();
client.refreshHandler = async () => {
  const { token, expiresAt } = await provider.getToken();
  return { access_token: token, expiry_date: expiresAt.getTime() };
};
```

The client reuses the token until it reaches the eager refresh interval. Like the Google
client, it calls the handler separately for concurrent reads that need a token. The
application owns persistence and any coordination between calls. Handler results
do not emit a `tokens` event. Replacing credentials or the handler invalidates pending
results. Cancelling an API request stops that caller waiting, but the handler can
still populate the cache. Results after `tokenTimeoutMillis` are discarded.

When both sources are configured, a refresh token takes precedence for both
`getAccessToken()` and `getRequestHeaders()`. Google's client prefers the handler
for headers, which can replace the stored refresh token. This package preserves
the grant. Explicit `refreshAccessToken()` still requires a refresh token on OAuth2
clients. A handler alone does not enable automatic retries after a 401 or 403.

## Inspect and revoke tokens

`await client.getTokenInfo(accessToken)` returns the granted `scopes` and an `expiry_date`
in Unix milliseconds. `revokeToken(token)` posts the token in a form body and leaves local
credentials intact. `revokeCredentials()` clears the client's credentials first and revokes
the current access token. Credentials stay cleared even if the request fails or no access
token was available. Both revocation methods return a promise of a Fetch `Response` or
accept an error-first callback with the response as its second argument.

## Explicit credentials

Service packages export `AuthPlus`, the class behind `google.auth`. The aggregate
package exports `Common.AuthPlus`, `Common.JWT`, `Common.OAuth2Client` and
`Common.GoogleAuth`. Create a client with `google.auth.fromAPIKey(key)` or
`google.auth.fromJSON(credentials)`. For a service account, set `client.scopes`
before the first request. Passing options to `AuthPlus.getClient` leaves the
instance's default credentials unchanged. When using `fromJSON` on a configured
`GoogleAuth` instance, its `scopes` take precedence over scopes passed to the method.

`GoogleAuth` accepts one of `authClient`, `apiKey`, or an in-memory `credentials` object.
Only use credentials from a trusted source. `await google.auth.getClient(options)` accepts
the same options. Each call requires explicit credentials to avoid sharing a
client across requests. Reuse the returned client for calls on behalf of the same user.

- For `authorized_user`, provide `type`, `client_id`, `client_secret`, and `refresh_token`.
- For `service_account`, provide `client_email` and a PKCS#8 PEM `private_key`. You can also set
  `private_key_id`. Supply the API scopes separately.

```ts
const auth = new google.auth.GoogleAuth({
  credentials,
  scopes: ["https://www.googleapis.com/auth/drive.readonly"],
});
const drive = google.drive({ version: "v3", auth });
```

To check the choice in TypeScript, use `StrictGoogleAuthOptions` from the aggregate or
standalone package. The aggregate also exports it as `Auth.StrictGoogleAuthOptions`.

```ts
import { google, type StrictGoogleAuthOptions } from "googleapis-fetch";

function createAuth(apiKey: string) {
  const options = { apiKey } satisfies StrictGoogleAuthOptions;
  return new google.auth.GoogleAuth(options);
}
```

This type requires one source and the fields listed above for JSON credentials.
It rejects `keyFile`, `keyFilename` and automatic credential discovery. Existing
constructor calls still compile with the original options. Validate untyped JSON,
empty strings and key contents at runtime.

For domain-wide delegation, set `clientOptions: { subject }` to an authorized user's email.
Alternatively use `new google.auth.JWT({ email, key, scopes, subject })`. The runtime needs
Web Crypto for signing and Fetch for the token exchange. Keep private keys on the server.

With explicit JSON credentials, `await auth.getCredentials()` returns a fresh object with
`client_email`, `private_key` and `universe_domain`. Treat it as a secret. Read only the
field you need, for example `const { client_email } = await auth.getCredentials()`.
Missing fields are `undefined`. An authorized user JSON file can supply `universe_domain`
even when it omits both service account fields. The method
also accepts an error-first callback. It rejects API keys and supplied clients because
there is no credential JSON to inspect. The domain field does not change API endpoints.

File paths, environment or metadata discovery, and external account credentials are unsupported.

## Verify a Google ID token

Use the client ID of the application that accepts the sign-in. Take it from trusted
configuration. Pass the ID token from the sign-in flow, not an OAuth access token.

```ts
const client = new google.auth.OAuth2(clientId);
const ticket = await client.verifyIdToken({ idToken, audience: clientId });
const subject = ticket.getUserId();
const claims = ticket.getPayload();
```

An explicit audience can be a client ID or a list of accepted client IDs. If omitted,
the configured client ID is required. The verifier checks the RS256 signature with
[Google signing keys](https://accounts.google.com/.well-known/openid-configuration),
issuer, subject, audience and timestamps. It rejects expired tokens, allows up to
five minutes of clock skew on issuance and limits remaining lifetime to less than
24 hours by default (`maxExpiry` in seconds). Each client caches keys according to
the response cache lifetime, capped at a day. A missing key can trigger an early
refresh once a minute. Key requests use `tokenTimeoutMillis`.

Use the subject as the account identifier. Check your own sign-in flow's CSRF
protection and nonce and enforce any hosted-domain restriction on the verified
`hd` claim. See [Google's sign-in guide](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token).
Keep clients with user credentials scoped to one user. A callback receives
`(error, ticket)` instead of a returned promise.

## Make an authenticated Google API request

```ts
const { data } = await client.request<{ files: { id: string }[] }>({
  url: "https://www.googleapis.com/drive/v3/files",
  params: { fields: "files(id)" },
  timeout: 5000,
});
```

Configure access credentials on the client first. Use a trusted HTTPS URL on
a subdomain of `googleapis.com` with the default port. Redirects are not followed.
The JSON request helper accepts GET, HEAD, POST, PUT, PATCH and DELETE, query
parameters, headers, a JSON `data` body on writes, signal, timeout, retry settings
and `validateStatus`. A callback receives `(error, response)`. The response type
argument describes the expected data without runtime schema validation. Use a
service client for media, uploads and streaming.

The same JSON request options work with `await googleAuth.request<T>(options)` on
a configured `GoogleAuth` instance. This method returns a promise.
`await googleAuth.authorizeRequest({ url, headers })` prepares the supplied options
without sending a request. It sets Fetch headers on the same options object and
updates an existing Headers instance in place. Credentials override matching
header names. Only use trusted destinations and control redirects yourself
when sending the resulting headers.

## Credential lifetimes in Workers

Create the OAuth client inside the request handler and share it only among calls
for the same user in that invocation. Load that user's stored credentials with
`setCredentials`. If the provider rotates a refresh token, persist the update
from the `tokens` event before the handler finishes. Keep asynchronous saves
alive with [the execution context](https://developers.cloudflare.com/workers/runtime-apis/context/)
or await them before responding. Avoid putting user credentials in module-level
clients or global defaults.

A Worker can stop a fetch and its timer when the originating request ends. If a
client is shared, each caller waiting for token renewal or signing keys enforces
the remaining deadline independently. A waiter can receive `TimeoutError`.
A subsequent call after expiry starts fresh work. The SDK does not automatically
resend the token request. A new client also starts with an empty signing-key cache.

### Service accounts in Workers

Store the full service account JSON as a [Worker secret](https://developers.cloudflare.com/workers/configuration/secrets/)
named `SERVICE_ACCOUNT_JSON`. Grant the service account access to the target files.
Create the client inside the handler and reuse it for that invocation.

```ts
export async function listSharedFiles(env: { SERVICE_ACCOUNT_JSON: string }) {
  const auth = new google.auth.GoogleAuth({
    credentials: JSON.parse(env.SERVICE_ACCOUNT_JSON),
    scopes: ["https://www.googleapis.com/auth/drive.readonly"],
  });
  const drive = google.drive({ version: "v3", auth });
  return (await drive.files.list({ fields: "files(id,name)" })).data.files;
}
```

For a **fixed service account** reading the same shared files, you can reuse the client
across requests in one isolate. The [Worker example](../examples/worker-service-account.ts)
exports a reader with one fixed scope. It replaces the client when the secret changes.
Use a separate reader per scope and delegated subject. Keep user-specific OAuth credentials
inside the handler. A new isolate starts with an empty cache. Handle a possible
[refresh timeout](#credential-lifetimes-in-workers) if a request ends during renewal.

In local workerd, five sequential requests with a valid token lifetime used five token
exchanges with fresh clients and one with the shared reader. Run `bun run build` and
`node scripts/runtime.mjs workers` to repeat the comparison with simulated endpoints.
The test also switches accounts, scopes and subjects to check isolation.

Parsing once converts JSON newline escapes into real line breaks. If the key still
contains literal `\n`, correct the secret's encoding. Use an unencrypted RSA PKCS#8
PEM beginning with `-----BEGIN PRIVATE KEY-----`. PKCS#1 (`BEGIN RSA PRIVATE KEY`)
and encrypted PEM files cannot be imported by this signer. Never print the secret
or include the key in an error response.
