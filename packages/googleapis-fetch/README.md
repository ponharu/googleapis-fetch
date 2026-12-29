# googleapis-fetch

Use Calendar, Chat, Classroom, Docs, Drive, Drive Activity, Forms, Gmail, Meet, OAuth2,
People, Sheets, Slides and Tasks through one TypeScript entry point. Install with `npm install googleapis-fetch`.

```ts
import { google } from "googleapis-fetch";

export function createClients(accessToken: string) {
  const auth = new google.auth.OAuth2();
  auth.setCredentials({ access_token: accessToken });
  return {
    calendar: google.calendar({ version: "v3", auth }),
    drive: google.drive({ version: "v3", auth }),
  };
}
```

Use a token authorized for both services. For standalone packages, examples and compatibility
limits, see the [SDK guide](https://github.com/ponharu/googleapis-fetch#readme).

## Switch from `googleapis`

```diff
- import { google } from "googleapis";
+ import { google } from "googleapis-fetch";
```

Check [authentication and transport differences](https://github.com/ponharu/googleapis-fetch/blob/main/docs/migration.md#3-check-authentication-and-transport) before switching.
