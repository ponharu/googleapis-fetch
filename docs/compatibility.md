# Compatibility

The [coverage table](coverage.md) counts generated routes. A route is not a guarantee that every argument, credential or response works like the Node.js SDK.

## Route comparisons

The [generated compatibility matrix](matrix.md) compares basic requests made by the built clients with the pinned Google Node.js client. Run `bun run build` and `bun run test:routes` to check the matrix offline. Missing methods in the reference client are reported separately. Matching a route does not establish parity for every optional argument or response type.

Run `node scripts/transfers.mjs` after building to check Drive uploads and downloads against both clients. It sends synthetic binary chunks through a local HTTP server, checks multipart metadata and bytes independently of the random boundary, and verifies the downloaded bytes.

## Public types

The [type comparison](types.md) checks namespace exports, schema fields and operation parameters against the pinned Google client. It separates name coverage, matching annotations and TypeScript assignability. Run `node scripts/compare-types.mjs` after building to check the table and listed differences.

## Resource constructors

The [runtime comparison](types.md#runtime-exports) separates type-only names from JavaScript exports for each version. CI checks this table with the type comparison command above. To reuse a service context, pass `client.context` to a resource constructor such as `new calendar_v3.Resource$Events(client.context)`. Nested resources share that context.

Treat `context._options` as read-only. For clients created through `google`, it returns the effective options at access time, including current global defaults. Change defaults with `google.options()`. Fetch omits the SDK's internal `context.google` reference and keeps context non-enumerable to avoid copying credentials when spreading or serializing the client. Do not log context directly. Methods are bound to each instance. Overriding methods on a subclass prototype or patching a resource prototype does not replace these instance methods. Constructor names can differ.

## Source coverage

Run `bun run test:coverage` for statements, branches, functions and lines in package source. The V8 report includes the shared runtime, authentication and optional helpers. It excludes generated clients, whose route coverage is tracked separately. Open `coverage/index.html` for the per-file report. CI checks minimum coverage of 90% for statements, lines and functions and 80% for branches. These numbers describe unit tests, excluding the separate HTTP comparison scripts.

## Request defaults and media

`google.getSupportedAPIs()` returns a fresh map of generated services to version arrays. Calling `google.options()` clears global defaults even for existing services. Local service options and separate `GoogleApis` instances retain their settings.

Service options set to `undefined` inherit the current global defaults. A parameter set to `undefined` inherits the configured value. Explicit values such as `false`, `0` and `""` override defaults. An explicit `key` takes precedence over a string API key supplied through `auth`.

Plain objects merge by field at every level. For example, if `params.requestBody` supplies a Calendar event's start and end, pass `requestBody: { summary: "Meeting" }` to keep both dates. Arrays merge by index. With YouTube defaults of `part: ["id", "status"]`, passing `part: ["snippet"]` sends both `snippet` and `status`. To send fewer entries, omit the array from the defaults and supply it per call. Media bodies and class instances are replaced as a whole.

When overriding `rootUrl`, use a bare origin for parity with the pinned Node SDK.
Fetch preserves a path prefix such as `/gateway/` for proxies and Drive upload sessions.
The Node client resolves the request path from the origin. The YouTube resumable helper
uses the Google upload endpoint directly.

Use `fetchImplementation` to supply the API transport on `google.options()`, the service, or an individual request. The request wins over the service, which wins over global defaults, even when mixing `fetchImplementation` with the existing `fetch` alias. At the same level, `fetch` wins. Neither option changes how credentials are obtained. Configure token exchanges on the authentication client separately.

The [transport inventory](../test/transport-options.ts) checks option names and retry settings against the pinned Node declarations during type checking. It covers the documented subset of each option, including `responseType` on services and requests. TypeScript can accept extra properties when you pass a variable. For example, `cache` is ignored even if the call compiles. After building, run `node scripts/compare-core.mjs` to check transport selection, retries, aborts, deadlines and the `cache` difference with and without OAuth on loopback.

Pass conditional headers such as `If-Match` in the first argument's `headers` object or in the second argument. Parameter headers take precedence over option headers. Credentials from an authentication client are applied last.

Set `onUploadProgress` globally, on a service or on a request. The most specific callback receives `{ bytesRead }` as a multipart upload reads a Web stream or async iterable (including Node readable streams). The count starts at zero for each request and increases by the size of each nonempty media chunk in bytes, using UTF-8 for text. It excludes metadata and MIME boundaries and does not measure server acknowledgement. Simple uploads and buffered multipart bodies (strings, byte arrays and Blobs) produce no events. Throwing from the callback stops the stream.

Uploads use `media.mimeType` first, then a typed Blob's content type, then `requestBody.mimeType`. With none of these, strings use `text/plain` and other bodies use `application/octet-stream`. Specify `media.mimeType` when converting a file to a different format.

For conditional reads, pass `If-None-Match` and check `response.status` before using `response.data`. A 304 response resolves with the server headers and an empty string in default or JSON mode. Reuse your cached data in this case. The SDK does not cache resources for you.

Set `validateStatus` on a client or request to replace the default success rule (2xx and 304). An accepted status uses the selected `responseType` and skips status-based retries and credential recovery. A rejected status follows the usual retry and error handling rules.

Bodyless GET and HEAD requests share a retry budget across transport failures, HTTP 408, 429, 500, 502, 503 and 504, and interrupted reads of successful buffered responses. Fetch failures qualify on `TypeError` or an explicit `retryable: true` flag, including native Workers disconnects. Explicit non-retryable errors, overload, abort and timeout errors stop the request. A retry starts the download over. Streams already handed to the caller are never replayed.

The default allows three retries. Use `retry: false` or `retryConfig: { httpMethodsToRetry: [] }` to disable transient retries. This list only narrows the supported GET and HEAD methods. Listing writes in JavaScript does not enable them. Retry count, initial delay and method list inherit independently from global, service and per-call settings. A later list replaces the earlier one. The filter does not disable OAuth recovery.

After building, `node scripts/runtime.mjs workers` tests native fetch against a loopback server that disconnects before headers and during JSON transfer.

Set `retryConfig.statusCodesToRetry` to replace the default HTTP list with inclusive
ranges such as `[[429, 429], [500, 504]]`. An empty list disables status retries.
A later list replaces the earlier one. A successful credential refresh takes precedence
over a configured 401 or 403 retry.

`noResponseRetries` limits retries after a transport failure before headers arrive.
Like the pinned client, it counts earlier retries against this limit. For example,
with a limit of one, retrying a 503 leaves no further retry for a dropped connection.
Zero disables retries before headers. Interrupted reads after headers still use the
overall retry budget. Omitting the limit keeps the existing Fetch retry budget.

If an HTTP retry delay would reach or exceed the remaining request timeout, the SDK returns the HTTP failure immediately. The budget includes time spent waiting for credentials and earlier attempts. A caller-provided signal has no visible deadline and can interrupt a wait at any time.

The request timeout and abort signal bound the wait for credentials, transport, retry delays and buffered bodies. A custom fetch function must honor `init.signal` to stop its own underlying work. If it returns a response after cancellation, the client discards the body.

For a streaming download, pass an explicit abort signal to stop reading after headers arrive.
When a custom transport ignores that signal, the client cancels the source and rejects
pending reads with the abort reason. This wrapper exposes a standard reader and does
not preserve byte-stream readers or a known length. Native Fetch handles its own
cancellation. The SDK does not add a deadline to returned streams, although the
transport may still honor the original timeout. Cancel the reader when stopping early.

After a rejected 401 or 403, an authentication client that supports credential recovery can replay a bodyless GET or HEAD once. This is independent of `retry` and leaves the remaining transient retry count unchanged. Supplying an explicit `Authorization` header disables recovery, even though the authentication client's credentials still take precedence on the initial request. If recovery fails on 403, the original `ApiError` includes the recovery error as its `cause`. On 401, the recovery error is returned directly.

JavaScript callers can pass `Date` objects as query values. The client converts them to ISO strings. For typed date-time parameters, pass an ISO string directly.

After building, run `node scripts/compare-core.mjs` to compare Drive uploads and Calendar requests, including conditional reads and retry filters, with the pinned Node.js client.

See the [failure comparison](failures.md) for observed retries, OAuth recovery and empty responses on Calendar reads and writes.

## Shared tests

The [migration examples](../fixtures/migration.ts) compile against both clients and packed installations with only import paths changed. Run `node scripts/compare-auth.mjs` after building to compare six authenticated reads against the pinned client on loopback. The runtime tests also exercise cancellation and delayed responses during a shared refresh.

After `bun run build`, run `node scripts/compatibility.mjs`. It type-checks the [same consumer](../fixtures/consumer.ts) against both sets of clients and executes each against a loopback HTTP server. It compares the HTTP method, decoded path, query pairs, JSON body, bearer credentials, response data including unknown fields, status and a response header. Calendar also checks a resource constructed from the client context, global and service defaults, per-call overrides, a callback with options, a missing event through both promises and callbacks, and rejection before transport with empty OAuth credentials. Error messages and classes can differ.

| Client         | Compared operations                                                            |
| -------------- | ------------------------------------------------------------------------------ |
| Admin          | Directory users.list, Reports activities.list, Data Transfer applications.list |
| BigQuery       | jobs.query, tabledata.insertAll                                                |
| Calendar       | events.list, events.get (404), standalone events.insert                        |
| Chat           | spaces.messages.list                                                           |
| Classroom      | courses.list                                                                   |
| Docs           | documents.get                                                                  |
| Drive          | files.get                                                                      |
| Drive Activity | activity.query                                                                 |
| Forms          | forms.responses.list                                                           |
| Gmail          | users.messages.list                                                            |
| Meet           | spaces.get                                                                     |
| OAuth2         | userinfo.get                                                                   |
| People         | people.get                                                                     |
| Sheets         | spreadsheets.values.get                                                        |
| Slides         | presentations.get                                                              |
| Tasks          | tasks.list                                                                     |
| YouTube        | videos.list with an API key and repeated part and id parameters                |

The transfer comparison checks multipart YouTube `videos.insert` and `captions.insert`
requests, including repeated `part` parameters. It also compares media-only thumbnail
uploads and binary caption downloads. The pinned Google client declares an optional empty `requestBody` for
`thumbnails.set`. The Discovery definition has no request schema for this upload,
so the Fetch declaration accepts `media` alone for the file.

The BigQuery comparison includes a domain-scoped project ID and a table partition decorator.
Run `node scripts/transfers.mjs` to compare multipart `jobs.insert` requests, including
the upload route, metadata and binary payload. See the [type report](types.md) for
differences in cell values, nested field nullability and media types.

These cases use synthetic responses. They do not establish Google account permissions, validate production service responses or cover every SDK overload.

## Differences to check before switching

- Only the listed services and versions are generated. Dynamic discovery is not provided.
- Pass explicit credentials. See [authentication](auth.md) for alternatives to file paths, application default credentials and metadata servers.
- Responses expose Web API Headers. Use `headers.get("content-type")`. Official header declarations may differ from runtime values. Errors expose a response with status and data, but do not inherit from GaxiosError.
- Without `responseType`, successful responses use the content type. JSON is parsed, text and untyped responses return strings, and other media return a Blob. Specify `responseType: "arraybuffer"` for raw bytes even when a file has no content type or contains JSON.
- Uploads accept Web streams and async iterables of bytes or strings, including Node readable streams. Streaming downloads return Web streams. Node transports, agents and HTTP/2 options are outside the API.
- Use `requestBody` in TypeScript. At runtime, an object passed as `resource` is also accepted as the body of a write when `requestBody` is omitted and the method does not require a parameter named `resource`.
- TypeScript may require narrowing for unconstrained values, such as Sheets cells typed as unknown. Service-specific validation is performed by Google.
- Optional [helpers](helpers.md) have their own API.

## Distribution checks

`node scripts/pack.mjs` uses npm to create and install local tarballs under the official module names in an isolated directory. It tests ESM and CommonJS entry points and checks separate ESM and CommonJS declarations with TypeScript. This exercises local substitution, not registry availability.

`node scripts/runtime.mjs workers` runs the aggregate client on local workerd without a Node compatibility flag. The test generates a temporary key, verifies a signed JWT, simulates token exchange and calls Calendar through an injected Fetch function. Replace `workers` with `node`, `bun` or `deno` to exercise the same case elsewhere.
