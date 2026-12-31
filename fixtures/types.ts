import {
  type oauth2_v2,
  Auth,
  GoogleApis,
  drive_v3,
  type sheets_v4,
  type gmail_v1,
} from "googleapis";
import { calendar_v3 } from "@googleapis/calendar";

// Compile only. Both clients must accept the same constructors, overloads and schema fields.
export async function checkTypes(rootUrl: string) {
  const auth = new Auth.OAuth2Client();
  const credentials: Auth.Credentials = { access_token: "synthetic" };
  auth.setCredentials(credentials);
  const client = new GoogleApis({ rootUrl, auth });
  const params: oauth2_v2.Params$$Tokeninfo = {};
  await client.oauth2("v2").tokeninfo(params);
  const drive = new drive_v3.Drive({ rootUrl });
  const calendar = new calendar_v3.Calendar({ rootUrl });
  const request: drive_v3.Params$Resource$Files$Create = {
    requestBody: { name: "example", parents: ["folder"] },
    fields: "id,name",
  };
  const file: drive_v3.Schema$File = (await drive.files.create(request)).data;
  const name: string | null | undefined = file.name;

  const values: sheets_v4.Schema$ValueRange = { values: [["count", 3, true]] };
  const update: sheets_v4.Params$Resource$Spreadsheets$Values$Update = {
    spreadsheetId: "sheet",
    range: "A1:C1",
    valueInputOption: "RAW",
    requestBody: values,
  };
  const result = await client.sheets("v4").spreadsheets.values.update(update);
  const cells: number | null | undefined = result.data.updatedCells;

  const messages = client.gmail("v1").users.messages;
  const list: gmail_v1.Params$Resource$Users$Messages$List = { userId: "me", labelIds: ["INBOX"] };
  messages.list(list, { timeout: 2000 }, (error, response) => {
    if (error) throw error;
    const message: gmail_v1.Schema$Message | undefined = response?.data.messages?.[0];
    return message?.threadId;
  });
  calendar.events.get({ calendarId: "primary", eventId: "event" }, (error, response) => {
    if (error) throw error;
    const event: calendar_v3.Schema$Event | undefined = response?.data;
    return event?.start?.date;
  });
  const settings = await calendar.settings.list();
  // @ts-expect-error Repeated labels require an array.
  list.labelIds = "INBOX";
  // @ts-expect-error A numeric update count cannot be consumed as text.
  const text: string | null | undefined = result.data.updatedCells;
  return { name, cells, text, token: settings.data.nextPageToken };
}

export function checkAuthCallbacks(client: Auth.OAuth2Client, jwt: Auth.JWT) {
  client.getToken("code", (error, tokens) => {
    if (!error && tokens) client.setCredentials(tokens);
  });
  client.refreshAccessToken((error, credentials) => {
    if (!error) return credentials?.access_token;
  });
  client.getAccessToken((error, token) => {
    if (!error) return token?.toUpperCase();
  });
  jwt.authorize((error, credentials) => {
    if (!error) return credentials?.expiry_date;
  });
}

export function transport(fetchImplementation: typeof fetch) {
  const options = { fetchImplementation };
  const api = new GoogleApis(options);
  api.options({ fetchImplementation });
  const drive = api.drive({ version: "v3", fetchImplementation });
  void drive.files.list({}, options);
  void drive.files.list({}, { fetchImplementation });
}
