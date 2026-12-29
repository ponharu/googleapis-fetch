# @ponharu/googleapis-fetch-people

Standalone Fetch client for People v1 with TypeScript declarations and built-in authentication.
Install with `npm install @ponharu/googleapis-fetch-people`.

```ts
import { auth, people } from "@ponharu/googleapis-fetch-people";

export function createClient(accessToken: string) {
  const user = new auth.OAuth2();
  user.setCredentials({ access_token: accessToken });
  return people({ version: "v1", auth: user });
}
```

Use a token with the scopes required by your People operation.

## Switch from `@googleapis/people`

```diff
- import { people } from "@googleapis/people";
+ import { people } from "@ponharu/googleapis-fetch-people";
```

[Authentication](https://github.com/ponharu/googleapis-fetch/blob/main/docs/auth.md) · [API coverage](https://github.com/ponharu/googleapis-fetch/blob/main/docs/coverage.md) · [Migration guide](https://github.com/ponharu/googleapis-fetch/blob/main/docs/migration.md)
