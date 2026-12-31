# googleapis-fetch

A lightweight, zero-dependency drop-in replacement for googleapis, built on Fetch.

Full compatibility is a work in progress. Check [supported services](https://github.com/ponharu/googleapis-fetch#choose-a-client) and [migration differences](https://github.com/ponharu/googleapis-fetch/blob/main/docs/migration.md) before switching.

```sh
npm install googleapis-fetch
```

## Switch from `googleapis`

```diff
- import { google } from "googleapis";
+ import { google } from "googleapis-fetch";
```

## Use Calendar and Drive

```ts
import { google } from "googleapis-fetch";

export function createClients(accessToken: string) {
  const auth = new google.auth.OAuth2();
  auth.setCredentials({ access_token: accessToken });
  return {
    calendar: google.calendar({ version: "v3", auth }),
    drive: google.drive({ version: "v3", auth }),
  };
}
```

Use a token authorized for both services.

## Import just the services you use

Each service has a subpath. Within the same module format, the subpaths and root share
authentication constructors. Pass options to each factory directly. Use the root
`google` object for global defaults.

```ts
import { admin } from "googleapis-fetch/admin";
import { calendar } from "googleapis-fetch/calendar";

export const directory = admin("directory_v1");
export const calendarClient = calendar("v3");
```

See the [bundle comparison](https://github.com/ponharu/googleapis-fetch/blob/main/docs/benchmarks.md#choose-a-bundle).
For standalone packages, examples and compatibility
limits, see the [SDK guide](https://github.com/ponharu/googleapis-fetch#readme).
