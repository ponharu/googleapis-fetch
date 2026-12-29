# @ponharu/googleapis-fetch-calendar

Standalone Fetch client for Calendar v3 with TypeScript declarations and built-in authentication.
Install with `npm install @ponharu/googleapis-fetch-calendar`.

```ts
import { auth, calendar } from "@ponharu/googleapis-fetch-calendar";

export function createClient(accessToken: string) {
  const user = new auth.OAuth2();
  user.setCredentials({ access_token: accessToken });
  return calendar({ version: "v3", auth: user });
}
```

Use a token with the scopes required by your Calendar operation.

## Switch from `@googleapis/calendar`

```diff
- import { calendar } from "@googleapis/calendar";
+ import { calendar } from "@ponharu/googleapis-fetch-calendar";
```

[Authentication](https://github.com/ponharu/googleapis-fetch/blob/main/docs/auth.md) · [API coverage](https://github.com/ponharu/googleapis-fetch/blob/main/docs/coverage.md) · [Migration guide](https://github.com/ponharu/googleapis-fetch/blob/main/docs/migration.md)
