# @ponharu/googleapis-fetch-tasks

Standalone Fetch client for Tasks v1 with TypeScript declarations and built-in authentication.
Install with `npm install @ponharu/googleapis-fetch-tasks`.

```ts
import { auth, tasks } from "@ponharu/googleapis-fetch-tasks";

export function createClient(accessToken: string) {
  const user = new auth.OAuth2();
  user.setCredentials({ access_token: accessToken });
  return tasks({ version: "v1", auth: user });
}
```

Use a token with the scopes required by your Tasks operation.

## Switch from `@googleapis/tasks`

```diff
- import { tasks } from "@googleapis/tasks";
+ import { tasks } from "@ponharu/googleapis-fetch-tasks";
```

[Authentication](https://github.com/ponharu/googleapis-fetch/blob/main/docs/auth.md) · [API coverage](https://github.com/ponharu/googleapis-fetch/blob/main/docs/coverage.md) · [Migration guide](https://github.com/ponharu/googleapis-fetch/blob/main/docs/migration.md)
