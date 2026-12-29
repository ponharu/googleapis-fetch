# @ponharu/googleapis-fetch-sheets

Standalone Fetch client for Sheets v4 with TypeScript declarations and built-in authentication.
Install with `npm install @ponharu/googleapis-fetch-sheets`.

```ts
import { auth, sheets } from "@ponharu/googleapis-fetch-sheets";

export function createClient(accessToken: string) {
  const user = new auth.OAuth2();
  user.setCredentials({ access_token: accessToken });
  return sheets({ version: "v4", auth: user });
}
```

Use a token with the scopes required by your Sheets operation.

## Switch from `@googleapis/sheets`

```diff
- import { sheets } from "@googleapis/sheets";
+ import { sheets } from "@ponharu/googleapis-fetch-sheets";
```

[Authentication](https://github.com/ponharu/googleapis-fetch/blob/main/docs/auth.md) · [API coverage](https://github.com/ponharu/googleapis-fetch/blob/main/docs/coverage.md) · [Migration guide](https://github.com/ponharu/googleapis-fetch/blob/main/docs/migration.md)
