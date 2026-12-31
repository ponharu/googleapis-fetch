import type {
  Auth,
  StrictGoogleAuthOptions,
  Common,
  GlobalOptions,
  MethodOptions,
  BodyResponseCallback,
  StreamMethodOptions,
} from "googleapis";
import type {
  StrictGoogleAuthOptions as DriveAuthOptions,
  Common as DriveCommon,
  drive_v3,
  MethodOptions as DriveOptions,
} from "@googleapis/drive";
import { calendar_v3, google, type StrictClient } from "googleapis";
import { drive, type StrictClient as StrictDrive } from "@googleapis/drive";

export async function checkStrictClients(options: { responseType?: "text" }) {
  const calendar = google.calendar("v3");
  const strict: StrictClient<typeof calendar> = calendar;
  new calendar_v3.Resource$Events(strict.context);
  const driveClient = drive("v3");
  const standalone: StrictDrive<typeof driveClient> = driveClient;

  await calendar.events.get();
  await calendar.events.get({ eventId: "event" });
  await driveClient.files.get();

  const params = { calendarId: "primary", eventId: "event", fields: "summary" };
  const event = await strict.events.get(params);
  event.data.summary?.toUpperCase();
  // @ts-expect-error JSON response is an Event
  event.data.toUpperCase();
  strict.events.get(params, (error, response) => response?.data.summary?.toUpperCase());
  strict.events.get(params, { responseType: "text" }, (error, response) => {
    response?.data.toUpperCase();
    // @ts-expect-error Text responses have no Event fields
    response?.data.summary?.toUpperCase();
  });
  const list = await strict.events.list(params, options);
  // @ts-expect-error Missing responseType returns the JSON list
  list.data.toUpperCase();
  if (typeof list.data === "string") list.data.toUpperCase();
  else list.data.items?.map((item) => item.id);
  strict.events.list(params, options, (_, response) => {
    // @ts-expect-error Missing responseType returns the JSON list
    response?.data.toUpperCase();
    if (typeof response?.data === "string") response.data.toUpperCase();
    else response?.data.items?.map((item) => item.id);
  });
  const bytes = await standalone.files.get({ fileId: "item" }, { responseType: "arraybuffer" });
  bytes.data.slice(0);
  await standalone.files.list();
  standalone.files.list((error, response) => response?.data.files?.map((file) => file.id));
  await standalone.files.list(undefined, { responseType: "blob" });
  // @ts-expect-error Missing calendarId
  void strict.events.get({ eventId: "event" });
  // @ts-expect-error Missing eventId in callback form
  void strict.events.get({ calendarId: "primary" }, () => {});
  // @ts-expect-error Missing fileId
  void standalone.files.get();
  // @ts-expect-error Callback alone does not provide fileId
  void standalone.files.get(() => {});
  // @ts-expect-error Undefined cannot replace required params
  void standalone.files.get(undefined, { responseType: "text" });
  // @ts-expect-error Incorrect parameter type
  void standalone.files.get({ fileId: 1 });
}

// Applications may forward untyped options from JavaScript.
export async function checkLooseOptions(options: any) {
  const calendar = google.calendar("v3");
  const response = await calendar.events.get({ calendarId: "primary", eventId: "event" }, options);
  return response.data;
}

export async function checkMedia(
  alt: string,
  optional: { alt?: string; fileId: string },
  options: { responseType?: "blob" },
) {
  const defaults: GlobalOptions = { timeout: 1000 };
  const settings: Common.GlobalOptions = defaults;
  const client = drive({ version: "v3", ...settings });
  const api: StrictDrive<typeof client> = client;
  const media = { fileId: "item", alt: "media" } as const;
  const metadata: DriveCommon.BodyResponseCallback<drive_v3.Schema$File> = (_, response) =>
    response?.data.id?.toUpperCase();
  api.files.get({ fileId: "item" }, metadata);
  (await api.files.get({ fileId: "item", alt: "json" })).data.id?.toUpperCase();
  (await client.files.get(media)).data.id?.toUpperCase();
  // @ts-expect-error Media content is not necessarily metadata
  (await api.files.get(media)).data.id?.toUpperCase();
  // @ts-expect-error A widened alt may select media
  (await api.files.get({ fileId: "item", alt })).data.id?.toUpperCase();
  // @ts-expect-error Optional alt may select media
  (await api.files.get(optional)).data.id?.toUpperCase();
  // @ts-expect-error Optional responseType may be absent
  (await api.files.get(media, options)).data.size.toFixed();
  // @ts-expect-error A metadata-only callback cannot handle media
  api.files.get(media, metadata);
  api.files.get(media, (_, response) => {
    // @ts-expect-error Download content is unknown
    response?.data.id?.toUpperCase();
  });
  api.files.get(media, { responseType: "text" }, (_, response) => {
    response?.data.toUpperCase();
    // @ts-expect-error Text responses have no metadata
    response?.data.id?.toUpperCase();
  });
  const stream: StreamMethodOptions = { responseType: "stream" };
  const request: DriveCommon.StreamMethodOptions = stream;
  const done: BodyResponseCallback<ReadableStream<Uint8Array> | null> = (_, response) =>
    response?.data?.getReader();
  api.files.get(media, request, done);
  const method: MethodOptions = stream;
  const local: DriveOptions = method;
  const opts: Common.MethodOptions = local;
  api.revisions.get({ ...media, revisionId: "1" }, opts, (_, response) => {
    // @ts-expect-error A download has no guaranteed revision fields
    response?.data.id?.toUpperCase();
  });
  (await api.files.get(media, { responseType: "blob" })).data.size.toFixed();
  const pdf = { fileId: "item", mimeType: "application/pdf" };
  // @ts-expect-error Export has no metadata schema
  (await api.files.export(pdf)).data.id?.toUpperCase();
  // @ts-expect-error Export needs an explicit response type to guarantee a Blob
  (await api.files.export(pdf, options)).data.size.toFixed();
  (await api.files.export(pdf, { responseType: "arraybuffer" })).data.byteLength.toFixed();
  const chat: StrictClient<ReturnType<typeof google.chat>> = google.chat("v1");
  // @ts-expect-error Chat also supports media downloads
  (
    await chat.media.download({ resourceName: "item", alt: "media" })
  ).data.resourceName?.toUpperCase();
}

export async function checkAuth(client: Common.ClientAuth) {
  if (typeof client !== "string") {
    const credentials: Promise<Headers> = client.getRequestHeaders();
    (await credentials).get("authorization");
  }
  const auth = { getRequestHeaders: async () => ({ Authorization: "Bearer fixture" }) };
  const calendar = google.calendar({ version: "v3", auth });
  await calendar.events.list({ calendarId: "primary", auth });
  await drive("v3").files.list({}, { auth });
  // @ts-expect-error Header records require string values.
  google.options({ auth: { getRequestHeaders: async () => ({ count: 1 }) } });
}

export async function retryOptions() {
  const drive = google.drive({
    version: "v3",
    retryConfig: { httpMethodsToRetry: ["GET"] as const },
  });
  await drive.files.list({}, { retryConfig: { httpMethodsToRetry: [] } });
  // @ts-expect-error The filter cannot enable write retries
  await drive.files.list({}, { retryConfig: { httpMethodsToRetry: ["PUT"] } });
}

export async function checkEnums(orderBy: string) {
  const client = google.calendar("v3");
  const reports = google.admin("reports_v1");
  const strictReports: StrictClient<typeof reports, "enums"> = reports;
  await strictReports.activities.list({ userKey: "all", applicationName: "calendar" });
  // @ts-expect-error Reports requires a known application name in enum mode
  await strictReports.activities.list({ userKey: "all", applicationName: "unknown" });
  const required: StrictClient<typeof client> = client;
  const checked: StrictClient<typeof client, "enums"> = client;
  const calendarId = "primary";
  await client.events.list({ orderBy });
  await required.events.list({ calendarId, orderBy });
  await checked.events.list({
    calendarId,
    orderBy: "updated",
    eventTypes: ["default", "birthday"],
  });
  checked.events.list({ calendarId, eventTypes: ["focusTime"] }, (_, result) =>
    result?.data.items?.map((item) => item.id),
  );
  await checked.events.insert({ calendarId, requestBody: { summary: null } });
  // @ts-expect-error Required parameters remain mandatory
  await checked.events.list({ orderBy: "updated" });
  // @ts-expect-error Narrow dynamic values before using enum checks
  await checked.events.list({ calendarId, orderBy });
  // @ts-expect-error Invalid single value
  await checked.events.list({ calendarId, orderBy: "created" });
  // @ts-expect-error Every array item must be a supported event type
  checked.events.list({ calendarId, eventTypes: ["birthday", "other"] }, () => {});
  const files = drive("v3");
  const standalone: StrictDrive<typeof files, "enums"> = files;
  await standalone.files.list();
  standalone.files.list({ corpus: "user" }, { responseType: "text" }, (_, r) =>
    r?.data.toUpperCase(),
  );
  // @ts-expect-error Invalid enum in a callback call with options
  standalone.files.list({ corpus: "invalid" }, { responseType: "text" }, () => {});
}

export function checkCredentials(
  apiKey: string,
  private_key: string,
  authClient: Auth.OAuth2Client,
) {
  const options = { apiKey } satisfies Auth.StrictGoogleAuthOptions;
  new google.auth.GoogleAuth(options);
  void google.auth.getClient({ authClient } satisfies StrictGoogleAuthOptions);
  const _service: DriveAuthOptions = {
    credentials: { client_email: "example", private_key, project_id: "test" },
  };
  const _user: StrictGoogleAuthOptions = {
    credentials: {
      type: "authorized_user",
      client_id: "id",
      client_secret: "secret",
      refresh_token: "token",
    },
  };
  new google.auth.GoogleAuth();
  new google.auth.GoogleAuth({ keyFile: "example.json" });
  // @ts-expect-error Automatic credential discovery is unsupported
  const _automatic: StrictGoogleAuthOptions = { scopes: [] };
  // @ts-expect-error Select a single source
  const _conflict: StrictGoogleAuthOptions = { apiKey, authClient };
  const fromDisk = { apiKey, keyFile: "example.json" };
  // @ts-expect-error Files are unsupported even on pre-existing objects
  const _file: StrictGoogleAuthOptions = fromDisk;
  // @ts-expect-error JWT options also reject file-based credentials
  const _nested: StrictGoogleAuthOptions = { apiKey, clientOptions: { keyFile: "example.json" } };
  // @ts-expect-error keyFilename is also unsupported
  const _filename: StrictGoogleAuthOptions = { authClient, keyFilename: "example.json" };
  // @ts-expect-error Service accounts need both email and key
  const _incomplete: StrictGoogleAuthOptions = { credentials: { private_key } };
  const _invalidUser: StrictGoogleAuthOptions = {
    // @ts-expect-error Authorized users need a refresh token
    credentials: { type: "authorized_user", client_id: "id", client_secret: "secret" },
  };
}
