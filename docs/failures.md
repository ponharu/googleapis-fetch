# Calendar failure behavior

Run `bun install --frozen-lockfile`, `bun run build`, then `node scripts/compare-failures.mjs`. The script prints the rows and checks them against this table in CI. It uses Calendar v3 events (list, insert, update and delete) with default request options and a loopback server. No Google credentials or live API calls are needed.

Each row starts with a fresh client. Numbers show HTTP responses in order. After a failure, a second request receives 200 with a sample object. For 401 and 403, both clients start with an access token and refresh token but no expiry. The server accepts only the renewed token. The last three rows use empty bodies with a JSON content type.

| Method | First status | `googleapis` 191.0.0          | Fetch                         |
| ------ | ------------ | ----------------------------- | ----------------------------- |
| GET    | 503          | 503 → 200 → success           | 503 → 200 → success           |
| POST   | 503          | 503 → error                   | 503 → error                   |
| PUT    | 503          | 503 → 200 → success           | 503 → error                   |
| DELETE | 503          | 503 → 200 → success           | 503 → error                   |
| GET    | 401          | 401 → refresh → 200 → success | 401 → refresh → 200 → success |
| POST   | 401          | 401 → refresh → 200 → success | 401 → error                   |
| PUT    | 401          | 401 → refresh → 200 → success | 401 → error                   |
| DELETE | 401          | 401 → refresh → 200 → success | 401 → error                   |
| GET    | 403          | 403 → refresh → 200 → success | 403 → refresh → 200 → success |
| POST   | 403          | 403 → refresh → 200 → success | 403 → error                   |
| PUT    | 403          | 403 → refresh → 200 → success | 403 → error                   |
| DELETE | 403          | 403 → refresh → 200 → success | 403 → error                   |
| GET    | 408          | 408 → 200 → success           | 408 → 200 → success           |
| GET    | 429          | 429 → 200 → success           | 429 → 200 → success           |
| GET    | 501          | 501 → 200 → success           | 501 → error                   |
| GET    | 400          | 400 → error                   | 400 → error                   |
| GET    | 404          | 404 → error                   | 404 → error                   |
| GET    | 200          | 200 → data: `""`              | 200 → data: `undefined`       |
| GET    | 304          | 304 → data: `""`              | 304 → data: `""`              |
| DELETE | 204          | 204 → data: `""`              | 204 → data: `undefined`       |

Fetch restricts automatic retries and OAuth recovery to bodyless GET and HEAD requests to avoid repeating writes. Before retrying a failed write yourself, check whether the change already took effect. Fetch also limits default status retries to 408, 429, 500, 502, 503 and 504. A 501 indicates an unsupported operation, so Fetch returns the error immediately.

For an empty 200 or 204, check the status before accessing response data. Code that checks only for an empty string will miss `undefined`. For 304, reuse the cached representation. See [request behavior](compatibility.md) for retry and recovery rules.
