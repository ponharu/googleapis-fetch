# @ponharu/googleapis-fetch-docs

Standalone Fetch client for Docs v1 with TypeScript declarations and built-in authentication.
After the first npm release, install with `npm install @ponharu/googleapis-fetch-docs`.

```ts
import { auth, docs } from "@ponharu/googleapis-fetch-docs";

export function createClient(accessToken: string) {
  const user = new auth.OAuth2();
  user.setCredentials({ access_token: accessToken });
  return docs({ version: "v1", auth: user });
}
```

Use a token with the scopes required by your Docs operation.

[Authentication](https://github.com/ponharu/googleapis-fetch/blob/main/docs/auth.md) · [API coverage](https://github.com/ponharu/googleapis-fetch/blob/main/docs/coverage.md) · [Migration](https://github.com/ponharu/googleapis-fetch/blob/main/docs/migration.md)
