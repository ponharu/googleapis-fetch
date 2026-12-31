import { Auth, classroom_v1, Common, google } from "googleapis";
import {
  AuthPlus,
  calendar,
  calendar_v3,
  type BodyResponseCallback,
  type GlobalOptions,
  type MethodOptions,
  type StreamMethodOptions,
} from "@googleapis/calendar";

// Both clients must type-check this file without type assertions or diagnostic suppression.
type NotAny<T> = 0 extends 1 & T ? false : true;

export async function readEvent(auth: Auth.OAuth2Client) {
  const defaults: GlobalOptions = { auth, timeout: 5000 };
  const api = calendar({ ...defaults, version: "v3" });
  const options: MethodOptions = { validateStatus: (status) => status === 200 || status === 304 };
  const params = { calendarId: "primary", eventId: "event" };
  const callback: BodyResponseCallback<calendar_v3.Schema$Event> = (error, response) => {
    if (error) return;
    response?.data.summary?.toUpperCase();
  };
  api.events.get(params, callback);
  const event = await api.events.get(params, { timeout: options.timeout });
  const typed: NotAny<typeof event.data> = true;
  const summary: string | null | undefined = event.data.summary;
  return { typed, summary };
}

export async function readFiles() {
  const options: Common.MethodOptions = {
    timeout: 1000,
    validateStatus: (status) => status === 200,
  };
  const client = google.drive("v3");
  const list = await client.files.list({}, { ...options, responseType: "json" });
  const stream: StreamMethodOptions = { responseType: "stream" };
  const file = await client.files.get({ fileId: "item", alt: "media" }, stream);
  const typed: NotAny<typeof list.data> = true;
  return { typed, files: list.data.files, status: file.status };
}

export async function tokens(client: Auth.OAuth2Client, token: string) {
  const info = await client.getTokenInfo(token);
  const typed: NotAny<typeof info> = true;
  const scopes: string[] = info.scopes;
  const expiry: number = info.expiry_date;
  const status: number = (await client.revokeToken(token)).status;
  return { typed, scopes, expiry, status };
}

export async function credentials() {
  const client = await google.auth.getClient({
    credentials: {
      type: "authorized_user",
      client_id: "example",
      client_secret: "synthetic",
      refresh_token: "synthetic",
    },
  });
  const typed: NotAny<typeof client> = true;
  const headers = await client.getRequestHeaders();
  return { typed, headers };
}

export async function readCell(spreadsheetId: string) {
  const versions: Record<string, string[]> = google.getSupportedAPIs();
  google.options();
  if (!versions.sheets?.includes("v4")) return;
  const { data } = await google.sheets("v4").spreadsheets.values.get({
    spreadsheetId,
    range: "Sheet1!A1",
  });
  const typed: NotAny<typeof data> = true;
  const cell: unknown = data.values?.[0]?.[0];
  return { typed, text: typeof cell === "string" ? cell.trim() : undefined };
}

export async function googleLogin(client: Auth.OAuth2Client, idToken: string, audience: string) {
  const options: Auth.VerifyIdTokenOptions = { idToken, audience };
  const ticket: Auth.LoginTicket = await client.verifyIdToken(options);
  const payload: Auth.TokenPayload | undefined = ticket.getPayload();
  const subject: string | null = ticket.getUserId();
  const result = await client.request<{ id: string }>({
    url: "https://www.googleapis.com/oauth2/v2/userinfo",
  });
  const typed: NotAny<typeof result.data> = true;
  return { subject, payload, typed, id: result.data.id };
}

export async function authenticatedFiles(authClient: Auth.OAuth2Client) {
  const auth = new google.auth.GoogleAuth({ authClient });
  const url = new URL("https://www.googleapis.com/drive/v3/files");
  const options = await auth.authorizeRequest({ url, headers: { trace: "example" } });
  const headers = new Headers(options.headers);
  const { data } = await auth.request<{ files: { id: string }[] }>({
    url,
    params: { fields: "files(id)" },
    timeout: 5000,
  });
  const typed: NotAny<typeof data> = true;
  const ids: string[] = data.files.map((file) => file.id);
  return { typed, headers, ids };
}

export async function listCourses(authClient: Auth.OAuth2Client) {
  const auth = new google.auth.GoogleAuth({ authClient });
  const client = new classroom_v1.Classroom({});
  const { data } = await client.courses.list({ auth, pageSize: 10 });
  const typed: NotAny<typeof data> = true;
  const first: string | null | undefined = data.courses?.[0]?.name;
  return { typed, first };
}

export async function serviceAccount(client_email: string, private_key: string) {
  const auth = new google.auth.GoogleAuth({
    credentials: {
      type: "service_account",
      client_email,
      private_key,
      universe_domain: "googleapis.com",
    },
    scopes: ["https://www.googleapis.com/auth/drive.readonly"],
  });
  const credentials = await auth.getCredentials();
  const typed: NotAny<typeof credentials> = true;
  const email: string | undefined = credentials.client_email;
  const domain: string | undefined = credentials.universe_domain;
  return { typed, email, domain, matchesKey: credentials.private_key === private_key };
}

export async function analyzeSentiment(auth: Auth.GoogleAuth, content: string) {
  const { data } = await auth.request<{ documentSentiment?: { score?: number } }>({
    method: "POST",
    url: "https://language.googleapis.com/v1/documents:analyzeSentiment",
    data: { document: { type: "PLAIN_TEXT", content } },
  });
  const typed: NotAny<typeof data> = true;
  const score: number | undefined = data.documentSentiment?.score;
  return { typed, score };
}

export async function resourceOverloads() {
  const client = calendar("v3");
  const events: calendar_v3.Resource$Events = new calendar_v3.Resource$Events(client.context);
  const params = { calendarId: "primary" };
  const callback: BodyResponseCallback<calendar_v3.Schema$Events> = (error, response) => {
    if (!error) response?.data.items?.[0]?.summary?.toUpperCase();
  };
  const withParams: void = events.list(params, callback);
  const withOptions: void = events.list(params, { timeout: 1000 }, callback);
  const callbackOnly: void = client.colors.get((error, response) => {
    if (!error) response?.data.updated?.toUpperCase();
  });
  const colors = await client.colors.get();
  const typed: NotAny<typeof colors.data> = true;
  return { typed, withParams, withOptions, callbackOnly, updated: colors.data.updated };
}

export async function listEventsWithDefaults() {
  const params: calendar_v3.Params$Resource$Events$List = { calendarId: "primary", maxResults: 5 };
  google.options({ params });
  const client = calendar({ version: "v3", params });
  const response = await client.events.list({ calendarId: "primary" }, { params });
  return response.data.items;
}

export async function explicitClients() {
  const auth: Common.AuthPlus = new Common.AuthPlus();
  const service = new AuthPlus();
  const client = google.auth.fromJSON({
    type: "service_account",
    client_email: "app@example.org",
    private_key: "synthetic",
  });
  if (client instanceof Common.JWT) client.scopes = ["scope"];
  const apiKey: Common.JWT = google.auth.fromAPIKey("synthetic");
  const oauth: Common.OAuth2Client = new google.auth.OAuth2({
    client_id: "example",
    client_secret: "synthetic",
    redirect_uris: ["https://example.org/callback"],
  });
  const provider = new Common.GoogleAuth({ authClient: oauth });
  return [
    await auth.getClient({ apiKey: "synthetic" }),
    provider,
    apiKey,
    client,
    service.fromAPIKey("synthetic"),
  ];
}

export async function responseMetadata(pending: Common.GaxiosPromise<calendar_v3.Schema$Events>) {
  const client = google.calendar("v3");
  const context: Common.APIRequestContext = client.context;
  const configurable: Common.GoogleConfigurable = context;
  const params = { calendarId: "primary" };
  const response: Common.GaxiosResponse<calendar_v3.Schema$Events> = await pending;
  const done: Common.BodyResponseCallback<calendar_v3.Schema$Events> = (_, result) => {
    if (!result) return;
    const callback: Common.GaxiosResponseWithHTTP2<calendar_v3.Schema$Events> = result;
    callback.url.toUpperCase();
  };
  client.events.list(params, done);
  const { ok, url, redirected, type } = await client.events.list(params);
  const metadata: [boolean, string, boolean, ResponseType] = [ok, url, redirected, type];
  return { configurable, metadata, items: response.data.items };
}
