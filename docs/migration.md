# Migrating from the Google Node.js clients

Install the Fetch client alongside the Google client. Change the import in one file, run
your tests, then move the next file. Each import shows which implementation the file uses.
You can keep unsupported services on the Google client.

## 1. Choose the matching package

Check the [supported services and versions](../README.md#choose-a-client) and the
[compatibility guide](compatibility.md). Choose the example that matches your current import.

### From `googleapis`

```sh
npm install googleapis-fetch
```

```diff
- import { google } from "googleapis";
+ import { google } from "googleapis-fetch";

 const calendar = google.calendar({ version: "v3", auth });
 const { data } = await calendar.events.list({ calendarId: "primary" });
```

### From `@googleapis/calendar`

```sh
npm install @ponharu/googleapis-fetch-calendar
```

```diff
- import { calendar } from "@googleapis/calendar";
+ import { calendar } from "@ponharu/googleapis-fetch-calendar";

 const client = calendar({ version: "v3", auth });
 const { data } = await client.events.list({ calendarId: "primary" });
```

Both examples assume you already have a compatible [auth client](#3-check-authentication-and-transport).
Use the [package list](../README.md#choose-a-client) to match your service and version.

- For Drive, import `drive` from `@ponharu/googleapis-fetch-drive` and keep calling
  `drive({ version: "v3", auth }).files.list()`.
- For Admin, BigQuery, Classroom, Drive Activity, OAuth2 and YouTube, install `googleapis-fetch`. Use `google` or
  import a single factory from a subpath such as `googleapis-fetch/classroom`.

## 2. Update imports in the files you want to migrate

Use your editor's find and replace on the **exact quoted package name**. For example,
replace `"googleapis"` with `"googleapis-fetch"`. Check single-quoted imports, type imports,
re-exports, dynamic imports and `require()` calls too. Review deep imports separately.
Paths inside the Google client may have no matching export.

If a file uses both supported and unsupported services, give the Fetch import a local name
and switch only the calls you have checked.

```ts
import { google } from "googleapis";
import { google as fetchGoogle } from "googleapis-fetch";

const calendar = fetchGoogle.calendar("v3");
const storage = google.storage("v1");
```

The two clients have separate defaults. Calling `google.options({ auth })` configures only the
Google client in this example. Pass `auth` to `fetchGoogle.calendar({ version: "v3", auth })`
or configure `fetchGoogle.options({ auth })` separately.

When moving a handler to Cloudflare Workers, keep Node-only dependencies out of the Worker's
import graph. You can leave the Cloud Storage code in a separate Node.js entry point.

### Reading Sheets values

The [type comparison](types.md) lists field differences. Sheets cells are `unknown`
because the API can return different value types. Check each value before using string methods.

```ts
const { data } = await fetchGoogle.sheets("v4").spreadsheets.values.get({
  spreadsheetId,
  range: "Sheet1!A1",
});
const cell = data.values?.[0]?.[0];
const text = typeof cell === "string" ? cell.trim() : undefined;
```

### YouTube

Use `google.youtube("v3")` or import the factory directly. An API key is enough to read
public video metadata. Pass arrays for repeated parameters such as `part` and `id`.

```ts
import { youtube } from "googleapis-fetch/youtube";

export async function publicVideos(apiKey: string, ids: string[]) {
  const api = youtube({ version: "v3", auth: apiKey });
  const { data } = await api.videos.list({ part: ["snippet", "statistics"], id: ids });
  return data.items ?? [];
}
```

For private data or uploads, pass an OAuth2 client authorized by the user with the
[scopes required by the operation](https://developers.google.com/youtube/v3/guides/authentication).
For `videos.insert` and `captions.insert`, supply metadata as `requestBody` and the file as
`media: { mimeType, body }` for a single multipart request. For `thumbnails.set`, use
`videoId` and `media` without a request body. For large videos, use the optional
[resumable upload helper](helpers.md#youtube-video-uploads) to continue from an acknowledged
offset after a connection loss.

### BigQuery

Use `google.bigquery({ version: "v2", auth })` with the aggregate client or import
the factory directly. This query reads the first cell of the initial response.

```ts
import { bigquery, type OAuth2Client } from "googleapis-fetch/bigquery";

export async function firstCell(projectId: string, auth: OAuth2Client) {
  const api = bigquery({ version: "v2", auth });
  const { data } = await api.jobs.query({
    projectId,
    requestBody: { query: "SELECT 1", useLegacySql: false },
  });
  const value = data.rows?.[0]?.f?.[0]?.v;
  return typeof value === "string" ? value : undefined;
}
```

Cell values and `Schema$JsonValue` are `unknown`. Check their types before use.
Rows sent via `tabledata.insertAll` can contain JSON nulls. For an incomplete query or
more pages, use `jobs.getQueryResults` with the returned job reference and any page token.
Pass project and table IDs directly, including a domain prefix or partition decorator.
For load jobs, `jobs.insert` accepts job metadata in `requestBody` and bytes in
`media.body`. The generated client does not manage resumable upload sessions.

### Admin SDK

Keep the exact version string when changing the import. Each version has its own resources.
The examples below assume an OAuth client with permissions for the selected operations.

```ts
import { google, type OAuth2Client } from "googleapis-fetch";

export function adminClients(auth: OAuth2Client) {
  return {
    directory: google.admin({ version: "directory_v1", auth }),
    reports: google.admin({ version: "reports_v1", auth }),
    transfer: google.admin({ version: "datatransfer_v1", auth }),
  };
}
```

For a focused import, use `import { admin } from "googleapis-fetch/admin"` and call
`admin({ version: "directory_v1", auth }).users.list({ customer: "my_customer" })`.
This subpath includes all three Admin versions. Subpath factories only use the options
you pass to them. Keep the root import if you rely on `google.options()`.

## 3. Check authentication and transport

The Fetch client does not discover credentials automatically, even in Node.js. Pass credentials
explicitly. To reuse an existing auth client, check that `getRequestHeaders(url)` returns a
promise that resolves to Fetch `Headers` or a plain object with string header values.
For clients returning plain objects, pass the client directly as `auth`. The `ClientAuth`
type still describes API keys and clients returning Fetch `Headers`.

Here is a complete Calendar request using an existing OAuth access token.

```ts
import { google } from "googleapis-fetch";

export async function listEvents(accessToken: string) {
  const auth = new google.auth.OAuth2();
  auth.setCredentials({ access_token: accessToken });
  const calendar = google.calendar({ version: "v3", auth });
  return (await calendar.events.list({ calendarId: "primary" })).data;
}
```

For the standalone client, see the [Calendar example](../README.md#read-a-calendar).

| Existing dependency                               | Migration check                                                                                                                                                 |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Automatic credential discovery or a key file path | Load trusted credentials in the application and provide them to [GoogleAuth](auth.md). External account credentials are unsupported.                            |
| Bearer token                                      | Set OAuth credentials as above. A string in `auth` goes into the URL as an API key. Configure refresh credentials for long-lived sessions.                      |
| Node.js HTTP agent or transport interceptors      | Pass a custom `fetch(url, init)` function to the service. Check proxy and timeout behavior separately.                                                          |
| Node.js streams                                   | Uploads accept Web streams or async iterables of bytes or strings. A download with `responseType: "stream"` returns a Web `ReadableStream` or `null` in `data`. |
| Response headers and HTTP error classes           | Read headers with `headers.get(name)`. Check HTTP status and response data instead of relying on a Gaxios class identity.                                       |
| Application retries                               | Review [failure behavior](failures.md) and narrow GET and HEAD retries with `retryConfig.httpMethodsToRetry`. Set `retry: false` if another layer owns retries. |

### Call a JSON API without a generated client

For a REST endpoint such as Cloud Natural Language, enable the API and supply
a client with the required permissions and scopes. Pass the JSON payload in
`data` and query parameters in `params`. Keep the endpoint fixed in application code.

```ts
import { type Auth } from "googleapis-fetch";

export async function analyzeSentiment(auth: Auth.GoogleAuth, content: string) {
  const { data } = await auth.request<{ documentSentiment?: { score?: number } }>({
    method: "POST",
    url: "https://language.googleapis.com/v1/documents:analyzeSentiment",
    data: { document: { type: "PLAIN_TEXT", content } },
  });
  return data.documentSentiment?.score;
}
```

The response type is supplied by the caller. Check the
[request restrictions](auth.md#make-an-authenticated-google-api-request) before
switching endpoints. Keep a dedicated client for streaming or media uploads.

## 4. Verify the migration and remove unused dependencies

Run your type checker and tests. Compare pagination, error handling and token refresh.
Try a read-only call in the target runtime and check any stream adapters.

Once the last use of an original package is gone, remove that package with
`npm uninstall googleapis` or `npm uninstall @googleapis/calendar`, as appropriate.
Run the tests again after removal. Commit the manifest, lockfile and application edits
together so you can revert the change and run `npm ci` to restore the previous installation.

## Optional: keep existing imports with an npm alias

If every use of a package can switch together, an npm alias lets you keep the old import
name. Choose one of these commands **instead of** installing the new package under its own name.

For `googleapis` run

```sh
npm install --save-exact googleapis@npm:googleapis-fetch
```

For `@googleapis/calendar` run

```sh
npm install --save-exact @googleapis/calendar@npm:@ponharu/googleapis-fetch-calendar
```

Check the alias in `package.json` and the resolved version in the lockfile. The old import
name now resolves to the Fetch client in this application. The same compatibility checks
still apply. Keep separate package names if you need both clients side by side.
