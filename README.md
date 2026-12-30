# googleapis-fetch

[![Test](https://github.com/ponharu/googleapis-fetch/actions/workflows/test.yml/badge.svg)](https://github.com/ponharu/googleapis-fetch/actions/workflows/test.yml)

A lightweight, zero-dependency drop-in replacement for googleapis, built on Fetch.

Full compatibility is a work in progress.

Choose a [standalone package](#choose-a-client) for one service or use the `google` namespace
for all 14 clients. Try the [offline examples](examples/README.md) in Node.js, Cloudflare Workers, Bun or Deno.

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

Using `@googleapis/calendar`? Install just the Calendar client instead.

```sh
npm install @ponharu/googleapis-fetch-calendar
```

```diff
- import { calendar } from "@googleapis/calendar";
+ import { calendar } from "@ponharu/googleapis-fetch-calendar";

 const client = calendar({ version: "v3" });
```

You can migrate one file at a time. Check [compatibility](docs/compatibility.md) before
switching. The [migration guide](docs/migration.md) covers credentials, streams and how
to use both clients side by side.

## Read a calendar

With the standalone Calendar client, pass an OAuth access token authorized to read the current user's events.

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

Read events from `data.items`. If `data.nextPageToken` is present, pass it as `pageToken` in the
next call. This example uses an existing token. See [authentication](docs/auth.md) for consent,
refresh tokens, service accounts and API keys. A string passed directly as `auth` is an API key.

## Choose a client

The aggregate package includes every client below. Install `googleapis-fetch` for Classroom, Drive Activity or OAuth2. Import a factory from the subpath in the table to use a single service. For example, `import { classroom } from "googleapis-fetch/classroom"` lets you call `classroom({ version: "v1", auth }).courses.list()`. The OAuth2 API exposes user information and token metadata. Use `google.auth.OAuth2` to obtain credentials.

| Service        | Version | Package or import path                                              |
| -------------- | ------- | ------------------------------------------------------------------- |
| Calendar       | v3      | [`@ponharu/googleapis-fetch-calendar`](packages/calendar/README.md) |
| Chat           | v1      | [`@ponharu/googleapis-fetch-chat`](packages/chat/README.md)         |
| Classroom      | v1      | `googleapis-fetch/classroom`                                        |
| Docs           | v1      | [`@ponharu/googleapis-fetch-docs`](packages/docs/README.md)         |
| Drive          | v3      | [`@ponharu/googleapis-fetch-drive`](packages/drive/README.md)       |
| Drive Activity | v2      | `googleapis-fetch/driveactivity`                                    |
| Forms          | v1      | [`@ponharu/googleapis-fetch-forms`](packages/forms/README.md)       |
| Gmail          | v1      | [`@ponharu/googleapis-fetch-gmail`](packages/gmail/README.md)       |
| Meet           | v2      | [`@ponharu/googleapis-fetch-meet`](packages/meet/README.md)         |
| OAuth2         | v2      | `googleapis-fetch/oauth2`                                           |
| People         | v1      | [`@ponharu/googleapis-fetch-people`](packages/people/README.md)     |
| Sheets         | v4      | [`@ponharu/googleapis-fetch-sheets`](packages/sheets/README.md)     |
| Slides         | v1      | [`@ponharu/googleapis-fetch-slides`](packages/slides/README.md)     |
| Tasks          | v1      | [`@ponharu/googleapis-fetch-tasks`](packages/tasks/README.md)       |

[API coverage](docs/coverage.md) lists the pinned Discovery revisions and generated routes.
Compare generated requests in the [route matrix](docs/matrix.md). The [compatibility guide](docs/compatibility.md)
explains which behaviors have been compared with the Google Node.js clients.

## TypeScript options and callbacks

The aggregate and standalone packages export `GlobalOptions` for client defaults,
`MethodOptions` for individual calls, `StreamMethodOptions` for streaming responses
and `BodyResponseCallback<T>` for callbacks. Import them directly or through the
type-only `Common` namespace. These types describe the supported Fetch options.
Response headers use `Headers` and streams use Web Streams.

```ts
import type { Common, StreamMethodOptions } from "googleapis-fetch";

const options: StreamMethodOptions = { responseType: "stream" };
const callback: Common.BodyResponseCallback<ReadableStream<Uint8Array> | null> = (
  error,
  response,
) => {
  if (error) return console.error(error);
  const reader = response?.data?.getReader();
};
```

## Check required parameters in TypeScript

Import `StrictClient` from the same package as your service. Annotate the service instance
to require the path and query parameters marked required by the pinned Discovery document.

```ts
import { google, type StrictClient } from "googleapis-fetch";

const client = google.calendar("v3");
const calendar: StrictClient<typeof client> = client;

await calendar.events.get({ calendarId: "primary", eventId: "event" });
// TypeScript rejects calendar.events.get({ calendarId: "primary" }) without eventId.
```

Standalone packages export the same type. Methods with no required parameters still accept
calls with no arguments or just a callback.

```ts
import { drive, type StrictClient } from "@ponharu/googleapis-fetch-drive";

const client = drive("v3");
const api: StrictClient<typeof client> = client;
await api.files.list();
const file = await api.files.get({ fileId: "item" });
const bytes = await api.files.get(
  { fileId: "item", alt: "media" },
  { responseType: "arraybuffer" },
);
```

For methods that support downloads, `StrictClient` infers the metadata schema when
the first argument omits `alt` or specifies `"json"`. With `alt: "media"` or a general
string, the content is `unknown` unless you request `"arraybuffer"`, `"blob"`, `"stream"`
or `"text"` as the response type. This also applies to media-only methods such as
`files.export`. Pass `alt` directly for downloads because the type checker cannot see
values supplied through `params` defaults.

This annotation has no runtime cost. It checks the first argument even if you supply defaults
through `params`. Use the original client for calls that rely on those defaults and for helpers
that expect the default service type. At runtime the
client still checks for missing or null parameters after merging defaults. Validate dynamic
input and request bodies separately. Google enforces service-specific constraints.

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

See [optional helpers](docs/helpers.md) for higher-level operations and
[benchmarks](docs/benchmarks.md) for measurements and methodology.

## Support

For a reproducible bug, [open an issue](https://github.com/ponharu/googleapis-fetch/issues/new)
with the package version, runtime and a synthetic example. Follow the
[security policy](SECURITY.md) for private reports and the supported release policy.

[Contributing](CONTRIBUTING.md) · [Apache-2.0 license](LICENSE)
