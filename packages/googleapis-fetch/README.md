# googleapis-fetch

Use Calendar, Chat, Docs, Drive, Forms, Gmail, Meet, People, Sheets, Slides and Tasks through
one TypeScript entry point. After the first npm release, install with `npm install googleapis-fetch`.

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
