# TypeScript guide

Use the default client when migrating existing code. Choose [StrictClient](#check-required-parameters-in-typescript) to catch missing request parameters at compile time. See the [generated type comparison](types.md) for differences from the Google client.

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
that expect the default service type. At runtime the client still checks for missing or null parameters after merging defaults. Validate dynamic
input and request bodies separately. Google enforces service-specific constraints.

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
