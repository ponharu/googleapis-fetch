# @ponharu/googleapis-fetch-forms

Standalone Fetch client for Forms v1 with TypeScript declarations and built-in authentication.
Install with `npm install @ponharu/googleapis-fetch-forms`.

```ts
import { auth, forms } from "@ponharu/googleapis-fetch-forms";

export function createClient(accessToken: string) {
  const user = new auth.OAuth2();
  user.setCredentials({ access_token: accessToken });
  return forms({ version: "v1", auth: user });
}
```

Use a token with the scopes required by your Forms operation.

## Switch from `@googleapis/forms`

```diff
- import { forms } from "@googleapis/forms";
+ import { forms } from "@ponharu/googleapis-fetch-forms";
```

[Authentication](https://github.com/ponharu/googleapis-fetch/blob/main/docs/auth.md) · [API coverage](https://github.com/ponharu/googleapis-fetch/blob/main/docs/coverage.md) · [Migration guide](https://github.com/ponharu/googleapis-fetch/blob/main/docs/migration.md)
