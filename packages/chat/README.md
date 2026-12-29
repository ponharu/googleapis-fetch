# @ponharu/googleapis-fetch-chat

Standalone Fetch client for Chat v1 with TypeScript declarations and built-in authentication.
Install with `npm install @ponharu/googleapis-fetch-chat`.

```ts
import { auth, chat } from "@ponharu/googleapis-fetch-chat";

export function createClient(accessToken: string) {
  const user = new auth.OAuth2();
  user.setCredentials({ access_token: accessToken });
  return chat({ version: "v1", auth: user });
}
```

Use a token with the scopes required by your Chat operation.

## Switch from `@googleapis/chat`

```diff
- import { chat } from "@googleapis/chat";
+ import { chat } from "@ponharu/googleapis-fetch-chat";
```

[Authentication](https://github.com/ponharu/googleapis-fetch/blob/main/docs/auth.md) · [API coverage](https://github.com/ponharu/googleapis-fetch/blob/main/docs/coverage.md) · [Migration guide](https://github.com/ponharu/googleapis-fetch/blob/main/docs/migration.md)
