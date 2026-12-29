# @ponharu/googleapis-fetch-gmail

Standalone Fetch client for Gmail v1 with TypeScript declarations and built-in authentication.
Install with `npm install @ponharu/googleapis-fetch-gmail`.

```ts
import { auth, gmail } from "@ponharu/googleapis-fetch-gmail";

export function createClient(accessToken: string) {
  const user = new auth.OAuth2();
  user.setCredentials({ access_token: accessToken });
  return gmail({ version: "v1", auth: user });
}
```

Use a token with the scopes required by your Gmail operation.

## Switch from `@googleapis/gmail`

```diff
- import { gmail } from "@googleapis/gmail";
+ import { gmail } from "@ponharu/googleapis-fetch-gmail";
```

[Authentication](https://github.com/ponharu/googleapis-fetch/blob/main/docs/auth.md) · [API coverage](https://github.com/ponharu/googleapis-fetch/blob/main/docs/coverage.md) · [Migration guide](https://github.com/ponharu/googleapis-fetch/blob/main/docs/migration.md)
