# Migrating from the Google Node.js clients

An npm alias keeps your import name while changing the package npm installs. It does not translate
calls or provide the entire Google Node.js API. The first release is pending. Use the commands
below once the target packages have been published.

## 1. Check your calls

Match every service and version to the [coverage table](coverage.md). Check the
[compatibility guide](compatibility.md) for behavioral differences. Inventory deep imports,
credential sources, stream consumers and code that inspects errors. Keep any unsupported
services on the existing client. If you need both implementations, install the Fetch package
under its own name and migrate individual imports.

## 2. Replace a dependency

Start with a clean commit containing your existing manifest and lockfile. Choose the command
that matches the import in your application. Run it from that application's package directory.

For `import { google } from "googleapis"`, install the aggregate client.

```sh
npm install --save-exact googleapis@npm:googleapis-fetch
```

For `import { calendar } from "@googleapis/calendar"`, install the standalone client.

```sh
npm install --save-exact @googleapis/calendar@npm:@ponharu/googleapis-fetch-calendar
```

For another supported service, replace `calendar` on both sides with its lowercase name from
the [package list](../README.md#choose-a-client). Inspect the manifest and lockfile to confirm
the alias and resolved version. Check each package version independently.

## 3. Adapt authentication and transport

For example, keep the Calendar import and supply an explicit OAuth client for each user.

```ts
import { auth, calendar } from "@googleapis/calendar";

export async function listEvents(accessToken: string) {
  const user = new auth.OAuth2();
  user.setCredentials({ access_token: accessToken });
  const client = calendar({ version: "v3", auth: user });
  return (await client.events.list({ calendarId: "primary" })).data;
}
```

With the aggregate alias, import `{ google }` from `googleapis` and use `new google.auth.OAuth2()`
and `google.calendar({ version: "v3", auth: user })`.

| Existing dependency                               | Migration check                                                                                                                                                 |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Automatic credential discovery or a key file path | Load trusted credentials in the application and provide them to [GoogleAuth](auth.md). External account credentials are unsupported.                            |
| Bearer token                                      | Set OAuth credentials as above. A string in `auth` goes into the URL as an API key. Configure refresh credentials for long-lived sessions.                      |
| Node.js HTTP agent or transport interceptors      | Pass a custom `fetch(url, init)` function to the service. Check proxy and timeout behavior separately.                                                          |
| Node.js streams                                   | Uploads accept Web streams or async iterables of bytes or strings. A download with `responseType: "stream"` returns a Web `ReadableStream` or `null` in `data`. |
| Response headers and HTTP error classes           | Read headers with `headers.get(name)`. Check HTTP status and response data instead of relying on a Gaxios class identity.                                       |
| Application retries                               | Review bodyless GET and HEAD retries. Set `retry: false` if another layer owns retries.                                                                         |

## 4. Verify and roll back

Run your type checker and tests against the changed lockfile. Compare request URLs, bodies,
pagination and failure handling with synthetic responses before trying a read-only operation
in your target runtime. Check token refresh and any stream adapters separately.

Keep the dependency changes and related application edits in one migration commit. To roll back,
revert that commit, run `npm ci` with the restored lockfile and rerun the original tests.
