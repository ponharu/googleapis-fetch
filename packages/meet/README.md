# @ponharu/googleapis-fetch-meet

Standalone Fetch client for Meet v2 with TypeScript declarations and built-in authentication.
After the first npm release, install with `npm install @ponharu/googleapis-fetch-meet`.

```ts
import { auth, meet } from "@ponharu/googleapis-fetch-meet";

export function createClient(accessToken: string) {
  const user = new auth.OAuth2();
  user.setCredentials({ access_token: accessToken });
  return meet({ version: "v2", auth: user });
}
```

Use a token with the scopes required by your Meet operation.

[Authentication](https://github.com/ponharu/googleapis-fetch/blob/main/docs/auth.md) · [API coverage](https://github.com/ponharu/googleapis-fetch/blob/main/docs/coverage.md) · [Migration](https://github.com/ponharu/googleapis-fetch/blob/main/docs/migration.md)
