# @ponharu/googleapis-fetch-slides

Standalone Fetch client for Slides v1 with TypeScript declarations and built-in authentication.
After the first npm release, install with `npm install @ponharu/googleapis-fetch-slides`.

```ts
import { auth, slides } from "@ponharu/googleapis-fetch-slides";

export function createClient(accessToken: string) {
  const user = new auth.OAuth2();
  user.setCredentials({ access_token: accessToken });
  return slides({ version: "v1", auth: user });
}
```

Use a token with the scopes required by your Slides operation.

[Authentication](https://github.com/ponharu/googleapis-fetch/blob/main/docs/auth.md) · [API coverage](https://github.com/ponharu/googleapis-fetch/blob/main/docs/coverage.md) · [Migration](https://github.com/ponharu/googleapis-fetch/blob/main/docs/migration.md)
