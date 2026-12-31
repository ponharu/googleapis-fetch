# googleapis-fetch

[![Test](https://github.com/ponharu/googleapis-fetch/actions/workflows/test.yml/badge.svg)](https://github.com/ponharu/googleapis-fetch/actions/workflows/test.yml)

A lightweight, zero-dependency drop-in replacement for googleapis, built on Fetch.

Use the same Google API calls in Cloudflare Workers, Node.js, Bun and Deno.
Full compatibility is a work in progress. Check [what changes](docs/compatibility.md#differences-to-check-before-switching) before migrating.

[Quick start](#read-a-calendar) · [17 services](#choose-a-client) · [Migration](docs/migration.md) · [Examples](examples/README.md) · [Benchmarks](docs/benchmarks.md)

## Switch from googleapis

Install [googleapis-fetch](https://www.npmjs.com/package/googleapis-fetch) and change the import.
For supported calls, the rest of your code can stay the same.

```sh
npm install googleapis-fetch
```

```diff
- import { google } from "googleapis";
+ import { google } from "googleapis-fetch";

 const calendar = google.calendar("v3");
```

You can [migrate one file at a time](docs/migration.md). If you use a service package
such as `@googleapis/calendar`, [switch its import](docs/migration.md#from-googleapiscalendar)
and install the matching standalone package below.

## Read a calendar

For a single service, install just its client. This example reads up to ten events
from the user's primary calendar with an existing OAuth access token.

```sh
npm install @ponharu/googleapis-fetch-calendar
```

```ts
import { auth, calendar } from "@ponharu/googleapis-fetch-calendar";

export async function firstPage(accessToken: string) {
  const user = new auth.OAuth2();
  user.setCredentials({ access_token: accessToken });
  const client = calendar({ version: "v3", auth: user });

  const { data } = await client.events.list(
    { calendarId: "primary", maxResults: 10 },
    { timeout: 5_000 },
  );
  return data;
}
```

Read events from `data.items`. Pass `data.nextPageToken` as `pageToken` for the next page.

**Authentication** — Use `setCredentials` for a bearer token. A string passed directly
as `auth` is an API key. See [authentication](docs/auth.md) for consent, refresh tokens
and service accounts.

## Choose a client

- **Keep existing calls** — Use `google` from `googleapis-fetch` to access all 17 services
  and share defaults through `google.options()`.
- **Bundle selected services** — Import a factory from `googleapis-fetch/<service>`.
  Pass options to the factory directly. These clients do not inherit `google.options()`.
- **Install one service** — Use a standalone package from the table if available.

```ts
import { calendar, OAuth2Client } from "googleapis-fetch/calendar";
import { drive } from "googleapis-fetch/drive";

export function clients(accessToken: string) {
  const auth = new OAuth2Client();
  auth.setCredentials({ access_token: accessToken });
  return {
    calendar: calendar({ version: "v3", auth }),
    drive: drive({ version: "v3", auth }),
  };
}
```

| Service        | Version                                         | Import from                      | Standalone package                                                  |
| -------------- | ----------------------------------------------- | -------------------------------- | ------------------------------------------------------------------- |
| Admin          | `directory_v1`, `reports_v1`, `datatransfer_v1` | `googleapis-fetch/admin`         | —                                                                   |
| BigQuery       | `v2`                                            | `googleapis-fetch/bigquery`      | —                                                                   |
| Calendar       | `v3`                                            | `googleapis-fetch/calendar`      | [`@ponharu/googleapis-fetch-calendar`](packages/calendar/README.md) |
| Chat           | `v1`                                            | `googleapis-fetch/chat`          | [`@ponharu/googleapis-fetch-chat`](packages/chat/README.md)         |
| Classroom      | `v1`                                            | `googleapis-fetch/classroom`     | —                                                                   |
| Docs           | `v1`                                            | `googleapis-fetch/docs`          | [`@ponharu/googleapis-fetch-docs`](packages/docs/README.md)         |
| Drive          | `v3`                                            | `googleapis-fetch/drive`         | [`@ponharu/googleapis-fetch-drive`](packages/drive/README.md)       |
| Drive Activity | `v2`                                            | `googleapis-fetch/driveactivity` | —                                                                   |
| Forms          | `v1`                                            | `googleapis-fetch/forms`         | [`@ponharu/googleapis-fetch-forms`](packages/forms/README.md)       |
| Gmail          | `v1`                                            | `googleapis-fetch/gmail`         | [`@ponharu/googleapis-fetch-gmail`](packages/gmail/README.md)       |
| Meet           | `v2`                                            | `googleapis-fetch/meet`          | [`@ponharu/googleapis-fetch-meet`](packages/meet/README.md)         |
| OAuth2         | `v2`                                            | `googleapis-fetch/oauth2`        | —                                                                   |
| People         | `v1`                                            | `googleapis-fetch/people`        | [`@ponharu/googleapis-fetch-people`](packages/people/README.md)     |
| Sheets         | `v4`                                            | `googleapis-fetch/sheets`        | [`@ponharu/googleapis-fetch-sheets`](packages/sheets/README.md)     |
| Slides         | `v1`                                            | `googleapis-fetch/slides`        | [`@ponharu/googleapis-fetch-slides`](packages/slides/README.md)     |
| Tasks          | `v1`                                            | `googleapis-fetch/tasks`         | [`@ponharu/googleapis-fetch-tasks`](packages/tasks/README.md)       |
| YouTube Data   | `v3`                                            | `googleapis-fetch/youtube`       | —                                                                   |

See [YouTube](docs/migration.md#youtube) for public video metadata and authentication.
For large files, see [resumable video uploads](docs/helpers.md#youtube-video-uploads).
See [BigQuery](docs/migration.md#bigquery) for a query example and how to read cell values.
For [Admin SDK](docs/migration.md#admin-sdk), the version selects Directory, Reports or
Data Transfer. The OAuth2 API provides user information and token metadata. Use
`google.auth.OAuth2` to obtain credentials.

## Guides

| I want to…                              | Start here                                                                        |
| --------------------------------------- | --------------------------------------------------------------------------------- |
| Move a Node.js handler to Workers       | [Migration checklist](docs/migration.md) · [Offline examples](examples/README.md) |
| Require parameters at compile time      | [StrictClient, request options and callbacks](docs/typescript.md)                 |
| Paginate, sync events or resume uploads | [Service helpers](docs/helpers.md)                                                |
| Check a specific API call               | [API coverage](docs/coverage.md) · [Route comparison](docs/matrix.md)             |
| Compare bundle size and request time    | [Benchmarks](docs/benchmarks.md)                                                  |

## Request behavior

- Pass path and query parameters in the first argument and JSON payloads under `requestBody`.
  The optional second argument accepts headers, a timeout in milliseconds and an `AbortSignal`.
- Await the response or supply a callback. Responses include `data`, `status` and Fetch `Headers`.
  HTTP failures expose the status and response on an `ApiError`.
- Bodyless GET and HEAD requests can retry transient failures up to three times by default.
  Set `retry: false` to handle transient retries yourself, or limit them to one method with
  `retryConfig: { httpMethodsToRetry: ["GET"] }`. See the [failure comparison](docs/failures.md)
  for differences in write behavior, credential recovery and empty responses.
- Use Web streams for streaming downloads and uploads. Check your runtime's support for streaming
  request bodies. Node.js HTTP agents and automatic credential discovery are unsupported.

### Handling HTTP errors

Use `isApiError` to narrow an unknown exception across service packages and module formats.
The guard and `ApiError` are available from the aggregate, focused and standalone service imports.

```ts
import { calendar, isApiError } from "googleapis-fetch/calendar";

try {
  await calendar("v3").events.list({ calendarId: "primary" });
} catch (error) {
  if (!isApiError(error)) throw error;
  console.error(error.status, error.message, error.response.headers.get("retry-after"));
}
```

`error.response.data` is `unknown`. Check its shape before using it. If reading the body
fails, the data is `undefined` and the response still includes the HTTP status, headers and
request configuration. The read failure is available as `error.cause` unless credential
recovery already failed on a 403. In that case the recovery failure remains the cause.

## Support

For a reproducible bug, [open an issue](https://github.com/ponharu/googleapis-fetch/issues/new)
with the package version, runtime and a synthetic example. Follow the
[security policy](SECURITY.md) for private reports and the supported release policy.

[Contributing](CONTRIBUTING.md) · [Apache-2.0 license](LICENSE)
