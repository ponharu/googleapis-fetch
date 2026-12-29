# @ponharu/googleapis-fetch-docs

Standalone Fetch client for Docs v1 with TypeScript declarations and built-in authentication.
Install with `npm install @ponharu/googleapis-fetch-docs`.

```ts
import { auth, docs } from "@ponharu/googleapis-fetch-docs";

export function createClient(accessToken: string) {
  const user = new auth.OAuth2();
  user.setCredentials({ access_token: accessToken });
  return docs({ version: "v1", auth: user });
}
```

Use a token with the scopes required by your Docs operation.

## Switch from `@googleapis/docs`

```diff
- import { docs } from "@googleapis/docs";
+ import { docs } from "@ponharu/googleapis-fetch-docs";
```

[Authentication](https://github.com/ponharu/googleapis-fetch/blob/main/docs/auth.md) · [API coverage](https://github.com/ponharu/googleapis-fetch/blob/main/docs/coverage.md) · [Migration guide](https://github.com/ponharu/googleapis-fetch/blob/main/docs/migration.md)
