# TypeScript guide

Use the default client when migrating existing code. Choose [StrictClient](#check-required-parameters-in-typescript) to catch missing request parameters at compile time. See the [generated type comparison](types.md) for differences from the Google client.

## TypeScript options and callbacks

The aggregate and standalone packages export `GlobalOptions` for client defaults,
`MethodOptions` for individual calls, `StreamMethodOptions` for streaming responses
and `BodyResponseCallback<T>` for callbacks. Import them directly or through the
`Common` namespace. Service packages expose `Common` for types only. The aggregate
package also exposes [authentication constructors](auth.md#explicit-credentials) at runtime.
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

To reuse generated parameters, pass their type to the options interface. Without
a type argument, `params` remains an optional dictionary with `unknown` values.

```ts
import type { calendar_v3, GlobalOptions, MethodOptions } from "googleapis-fetch";

const params: calendar_v3.Params$Resource$Events$List = { calendarId: "primary", maxResults: 5 };
const defaults: GlobalOptions<typeof params> = { params };
const service: calendar_v3.Options<typeof params> = { version: "v3", params };
const request: MethodOptions<typeof params> = { params };
```

## Select the response type

A service factory or constructor can set a default `responseType` for promises and
callbacks. The request option takes precedence. An omitted or `undefined` value
inherits the service setting.

```ts
import { google } from "googleapis-fetch";

const drive = google.drive({ version: "v3", responseType: "text" });
const text = await drive.files.list();
text.data.toUpperCase();
drive.files.list({}, { responseType: "json" }, (_, result) => {
  console.log(result?.data.files);
});
```

Keep literal types with `as const` or `satisfies` when storing options separately.
An optional or widened response type can produce a union. TypeScript cannot track
later mutations or dynamic defaults such as `google.options()`. Pass the desired
`responseType` on the request to make the choice explicit.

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

For download methods, `StrictClient` and `withResponseStatus` check `alt` in the
first argument, then `params.alt` in request options, then `params.alt` in service
options. An `undefined` value inherits the next setting. When `alt` might select
media, the data is `unknown` unless you request `"arraybuffer"`, `"blob"`, `"stream"`
or `"text"`. Parsing a download as JSON does not guarantee metadata.

To request metadata despite dynamic or widened defaults, pass `alt: "json"` in
the first argument and `responseType: "json"` in the second. Media-only methods
such as `files.export` have no metadata schema. For compatibility, ordinary calls
without either type check retain their schema type even when `alt` selects media.

This annotation has no runtime cost. It checks the first argument even if you supply defaults
through `params`. Use the original client for calls that rely on those defaults and for helpers
that expect the default service type. At runtime the client still checks for missing or null parameters after merging defaults. Validate dynamic
input and request bodies separately. Google enforces service-specific constraints.

## Narrow responses by status

Import `withResponseStatus` from the same package as the service.
Pass the original service or resource to `withResponseStatus(client)` before applying
any `StrictClient` annotation. The helper returns the same instance with status-aware
promise and callback types as `StrictClient<typeof client, "required", "status">`.
Pass `"enums"` as the second argument to check enum values too.

```ts
import { google, withResponseStatus } from "googleapis-fetch";

const calendar = withResponseStatus(google.calendar("v3"));
const params = { calendarId: "primary", eventId: "event" };
const result = await calendar.events.get(params);
if (result.status === 304) {
  // Use the cached event. result.data is "".
} else if (result.status === 200 && result.data) {
  console.log(result.data.summary);
}

calendar.events.get(params, { validateStatus: () => true }, (error, response) => {
  if (response?.status === 404) console.log(response.data); // unknown
});
```

For default and JSON reads, 204 and 205 return `undefined`, and 304 returns `""`.
For other 2xx responses, a missing body returns `undefined`. An empty text stream or
an empty stream without a content type returns `""` by default, even for methods
with no declared response. Use `responseType: "json"` to read these as `undefined`.

The client normally rejects statuses outside 2xx and 304. A request, client or global
`validateStatus` can admit them, so their data stays `unknown` even when the call
omits the validator. Check the status before using schema fields.

Explicit text, stream, Blob and ArrayBuffer reads keep their requested representation
even for accepted errors. On 204, 205 and 304 they return an empty string, `null`,
an empty Blob or an empty ArrayBuffer, respectively. The download rules above still apply.

This view only changes static checks. It assumes successful metadata responses use
the documented JSON format. A custom endpoint
returning `application/octet-stream` can produce a Blob even for a zero-length stream.
Set an explicit response type for binary data and validate untrusted payloads at runtime.

## Check parameter values

Use `StrictClient<T, "enums">` to check required parameters and the values listed in
Discovery for method parameters. Parameter descriptions appear in editors in every mode when available.

```ts
import { google, type StrictClient } from "googleapis-fetch";

const client = google.calendar("v3");
const calendar: StrictClient<typeof client, "enums"> = client;
await calendar.events.list({
  calendarId: "primary",
  orderBy: "updated",
  eventTypes: ["birthday", "focusTime"],
});
```

The check applies to promises and callbacks, including each item of a repeated
parameter. Narrow dynamic strings before passing them. The default client and
`StrictClient<T>` still accept arbitrary strings for these parameters. Request bodies
retain their existing types, including nullable fields. Validate inputs at runtime
for constraints such as date formats, combinations of parameters and values missing
from the pinned definitions. See [explicit credentials](auth.md#explicit-credentials)
for a separate check on authentication options.

## Response metadata

Service promises, callbacks and HTTP errors (`ApiError.response`) carry the original
Fetch response's `ok`, `url`, `redirected` and `type`. A resolved 304 or an accepted
404 still has `ok: false`. After a redirect, `url` is the final URL. A synthetic
Response can have an empty URL. The value of `type` depends on the transport.

`Common.GaxiosResponse<T>`, `Common.GaxiosResponseWithHTTP2<T>` and
`Common.GaxiosPromise<T>` describe this subset. Both response names use Fetch
headers and provide parsed data, without Gaxios body methods or an HTTP/2
request object. The config contains only the request URL and method. URLs can
include sensitive query parameters. Handwritten `ApiResponse<T>` values may omit
the four metadata fields. `Common.APIRequestContext` and `Common.GoogleConfigurable`
describe the service context and its client options.
