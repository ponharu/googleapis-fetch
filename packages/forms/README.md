# @ponharu/googleapis-fetch-forms

Standalone Fetch client for Forms v1 with TypeScript declarations and built-in authentication.
After the first npm release, install with `npm install @ponharu/googleapis-fetch-forms`.

```ts
import { auth, forms } from "@ponharu/googleapis-fetch-forms";

export function createClient(accessToken: string) {
  const user = new auth.OAuth2();
  user.setCredentials({ access_token: accessToken });
  return forms({ version: "v1", auth: user });
}
```

Use a token with the scopes required by your Forms operation.

[Authentication](https://github.com/ponharu/googleapis-fetch/blob/main/docs/auth.md) · [API coverage](https://github.com/ponharu/googleapis-fetch/blob/main/docs/coverage.md) · [Migration](https://github.com/ponharu/googleapis-fetch/blob/main/docs/migration.md)
