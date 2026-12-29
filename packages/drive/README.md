# @ponharu/googleapis-fetch-drive

Standalone Fetch client for Drive v3 with TypeScript declarations and built-in authentication.
Install with `npm install @ponharu/googleapis-fetch-drive`.

```ts
import { auth, drive } from "@ponharu/googleapis-fetch-drive";

export function createClient(accessToken: string) {
  const user = new auth.OAuth2();
  user.setCredentials({ access_token: accessToken });
  return drive({ version: "v3", auth: user });
}
```

Use a token with the scopes required by your Drive operation.

## Switch from `@googleapis/drive`

```diff
- import { drive } from "@googleapis/drive";
+ import { drive } from "@ponharu/googleapis-fetch-drive";
```

[Authentication](https://github.com/ponharu/googleapis-fetch/blob/main/docs/auth.md) · [API coverage](https://github.com/ponharu/googleapis-fetch/blob/main/docs/coverage.md) · [Migration guide](https://github.com/ponharu/googleapis-fetch/blob/main/docs/migration.md)
