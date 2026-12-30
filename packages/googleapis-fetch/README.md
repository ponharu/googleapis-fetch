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

For a smaller bundle, import a factory from `googleapis-fetch/classroom`,
`googleapis-fetch/driveactivity` or `googleapis-fetch/oauth2`. Each shares the root
package's `auth` object within the same module format.

```ts
import { classroom } from "googleapis-fetch/classroom";

const client = classroom("v1");
```

See the [bundle comparison](https://github.com/ponharu/googleapis-fetch/blob/main/docs/benchmarks.md#choose-a-bundle).
For standalone packages, examples and compatibility
limits, see the [SDK guide](https://github.com/ponharu/googleapis-fetch#readme).

Copyright 2026 ponharu. Licensed under [Apache-2.0](https://github.com/ponharu/googleapis-fetch/blob/main/LICENSE).
