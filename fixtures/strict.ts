import { admin, VERSIONS } from "googleapis/admin";
import { drive as focusedDrive } from "googleapis/drive";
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
  MethodOptions as DriveOptions,
} from "@googleapis/drive";
import {
  type ApiError,
  isApiError,
  calendar_v3,
  google,
  withResponseStatus,
  type StrictClient,
} from "googleapis";
import {
  drive,
  drive_v3,
  withResponseStatus as driveWithStatus,
  type StrictClient as StrictDrive,
} from "@googleapis/drive";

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
  api.files.get({ fileId: "item", alt: "json" }, metadata);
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

export async function checkStatuses(options: { responseType?: "blob" }, alt: string) {
  const client = google.calendar({ version: "v3", validateStatus: () => true });
  const events = withResponseStatus(client, "enums").events;
  const resource = withResponseStatus(new calendar_v3.Resource$Events(events.context));
  const fromResource = await resource.list({ calendarId: "primary" });
  if (fromResource.status === 304) {
    const _cache: "" = fromResource.data;
  }
  const params = { calendarId: "primary", eventId: "event" };
  // @ts-expect-error A status-aware client still checks required parameters
  await events.get({ calendarId: "primary" });
  // @ts-expect-error Enum checks also apply in the status-aware view
  await events.list({ calendarId: "primary", orderBy: "invalid" });
  const result = await events.get(params);
  // @ts-expect-error A client default can admit an error response
  result.data?.summary?.toUpperCase();
  if (result.status === 304) {
    const _empty: "" = result.data;
    // @ts-expect-error A conditional read has no event
    result.data.summary?.toUpperCase();
  }
  if (result.status === 200) {
    // @ts-expect-error Optional chaining still permits an empty string
    result.data?.summary?.toUpperCase();
    if (result.data) result.data.summary?.toUpperCase();
  }
  const parsed = await events.get(params, { responseType: "json" });
  if (parsed.status === 200) {
    // @ts-expect-error Even a JSON response can be empty
    parsed.data.summary?.toUpperCase();
    parsed.data?.summary?.toUpperCase();
  }
  if (result.status === 204 || result.status === 205) {
    const _empty: undefined = result.data;
  }
  const deleted = await events.delete(params);
  if (deleted.status === 200) {
    const _empty: "" | undefined = deleted.data;
    // @ts-expect-error A void method can return an empty text body
    const _missing: undefined = deleted.data;
  }
  const parsedDelete = await events.delete(params, { responseType: "json" });
  if (parsedDelete.status === 200) {
    const _empty: undefined = parsedDelete.data;
  }
  const custom = await events.get(params, { validateStatus: (status) => status === 999 });
  if (custom.status === 999) {
    // @ts-expect-error A custom transport status has no guaranteed schema
    custom.data?.summary?.toUpperCase();
  }
  events.get(params, { validateStatus: (status) => status === 404 || status === 200 }, (_, res) => {
    if (res?.status === 404) {
      // @ts-expect-error The validator makes no guarantees about the error body
      res.data?.summary?.toUpperCase();
    }
    if (res?.status === 200 && res.data) res.data.summary?.toUpperCase();
  });
  events.get(params, (_, res) => {
    if (res?.status === 304) {
      const _empty: "" = res.data;
    }
  });
  const files = drive("v3");
  const api = driveWithStatus(files);
  const media = { fileId: "item", alt: "media" } as const;
  // @ts-expect-error Status is a response view, not a parameter-checking mode
  driveWithStatus(files, "status");
  const list = await api.files.list();
  if (list.status === 200 && list.data) list.data.files?.map((file) => file.id);
  api.files.list((_, res) => {
    if (res?.status === 200 && res.data) res.data.files?.map((file) => file.id);
    // @ts-expect-error Global options could admit a non-success response
    res?.data?.files?.slice();
  });
  const metadataOnly: BodyResponseCallback<drive_v3.Schema$File> = (_, res) => res?.data.id?.trim();
  // @ts-expect-error A metadata-only callback cannot handle a conditional read
  api.files.get({ fileId: "item" }, metadataOnly);
  const json = await api.files.get(media, { responseType: "json" });
  if (json.status === 200) {
    // @ts-expect-error Parsing a download as JSON does not establish its schema
    json.data?.id?.toUpperCase();
  }
  const download = await api.files.get(media, options);
  if (download.status === 200) {
    // @ts-expect-error The optional Blob representation can be omitted
    download.data.size.toFixed();
  }
  const ambiguous = await api.files.get({ fileId: "item", alt });
  if (ambiguous.status === 200) {
    // @ts-expect-error A successful download may contain arbitrary media
    ambiguous.data?.id?.toUpperCase();
  }
  const bytes = await api.files.get(media, { responseType: "arraybuffer" });
  bytes.data.byteLength.toFixed();
  api.files.get(media, { responseType: "stream" }, (_, res) => {
    if (res?.status === 304) {
      const _empty: null = res.data;
    }
    res?.data?.getReader();
  });
  const blob = await api.files.get(media, { responseType: "blob" });
  blob.data.size.toFixed();
  const text = await api.files.get(media, { responseType: "text", validateStatus: () => true });
  if (text.status === 204) {
    const _empty: "" = text.data;
  }
  text.data.toUpperCase();
}

export async function checkDefaults(
  responseType: "text" | "blob",
  optional: { responseType?: "blob" },
  params: { alt?: string },
) {
  const file = { fileId: "item" };
  const original: calendar_v3.Options = { version: "v3" };
  const calendar: calendar_v3.Calendar = google.calendar(original);
  // @ts-expect-error A service option typo should not be silently accepted
  google.calendar({ version: "v3", responsetype: "text" });
  // @ts-expect-error The same check applies to versioned constructors
  new calendar_v3.Calendar({ timeout: 500, responsetype: "text" });
  // @ts-expect-error Check nested retry options on ordinary requests
  await calendar.events.list({}, { retryConfig: { retry: 1, unknownSetting: true } });
  const stored = { version: "v3", responseType: "text", label: "sample" } as const;
  const service = google.calendar(stored);
  (await service.events.list()).data.toUpperCase();
  const override = await service.events.list({}, { ...optional, validateStatus: (s) => s === 200 });
  // @ts-expect-error The optional override can inherit text
  override.data.size.toFixed();
  const variable: { responseType?: "blob"; timeout: number; label: string } = {
    timeout: 500,
    label: "sample",
  };
  const optionalResult = await service.events.list({}, variable);
  // @ts-expect-error An absent responseType inherits the service text format
  optionalResult.data.size.toFixed();
  service.events.list({}, variable, (_, response) => {
    // @ts-expect-error The callback also receives text without an explicit format
    response?.data.size.toFixed();
  });
  const dynamicParams: Record<string, unknown> = { alt: "media" };
  const dynamicService = withResponseStatus(google.drive({ version: "v3", params: dynamicParams }));
  const dynamicFile = await dynamicService.files.get(file);
  if (dynamicFile.status === 200 && dynamicFile.data) {
    // @ts-expect-error An unknown alt value cannot guarantee metadata
    dynamicFile.data.name?.trim();
  }
  class Files extends drive_v3.Resource$Files {}
  const plain: drive_v3.Drive = new drive_v3.Drive({ timeout: 500 });
  (await new Files(plain.context).get(file)).data.id?.toUpperCase();
  const client = google.drive({ version: "v3", responseType: "text" });
  (await client.files.list()).data.toUpperCase();
  client.files.list((_, r) => r?.data.toUpperCase());
  client.files.get(file, (_, r) => r?.data.toUpperCase());
  (await client.files.get(file, { responseType: "json" })).data.id?.toUpperCase();
  client.files.get(file, optional, (_, r) => {
    // @ts-expect-error An optional override can inherit text
    r?.data.size.toFixed();
  });
  const strict: StrictClient<typeof client> = client;
  strict.files.get(file, { responseType: undefined }, (_, r) => r?.data.toUpperCase());
  const either = (await strict.files.get(file, optional)).data;
  // @ts-expect-error Missing override inherits text
  either.size.toFixed();
  if (typeof either !== "string") either.size.toFixed();
  const status = withResponseStatus(client);
  status.files.get(file, (_, r) => {
    if (r?.status === 304) {
      const _empty: "" = r.data;
    }
    if (r?.status === 400) r.data.toUpperCase();
  });
  const widened = focusedDrive({ version: "v3", responseType });
  // @ts-expect-error The service can return a Blob
  (await widened.files.list()).data.toUpperCase();
  const constructed = new drive_v3.Drive({ responseType: "text" });
  (await constructed.files.list()).data.toUpperCase();
  const standalone = new drive_v3.Drive({ responseType: "stream" });
  const resource = new drive_v3.Resource$Files(standalone.context);
  (await resource.get(file)).data?.getReader();
  (await new VERSIONS.directory_v1({ responseType: "text" }).users.list()).data.toUpperCase();
  (
    await google.admin({ version: "reports_v1", responseType: "blob" }).activities.list()
  ).data.size.toFixed();
  (
    await admin({ version: "datatransfer_v1", responseType: "arraybuffer" }).transfers.list()
  ).data.byteLength.toFixed();

  const download = drive({ version: "v3", params: { alt: "media" } });
  const api: StrictDrive<typeof download> = download;
  // @ts-expect-error Inherited media content has no guaranteed schema
  (await api.files.get(file)).data.id?.toUpperCase();
  (await api.files.get(file, { params: { alt: "json" } })).data.id?.toUpperCase();
  (
    await api.files.get({ ...file, alt: "json" }, { params: { alt: "media" } })
  ).data.id?.toUpperCase();
  api.files.get(file, { params }, (_, r) => {
    // @ts-expect-error Optional alt can inherit media
    r?.data.id?.toUpperCase();
  });
  const view = driveWithStatus(download);
  const media = await view.files.get(file, { responseType: "json", params: { alt: undefined } });
  // @ts-expect-error Parsing JSON does not guarantee metadata for a media download
  if (media.status === 200) media.data?.id?.toUpperCase();
  view.files.get(file, { params: { alt: "json" }, responseType: "json" }, (_, r) => {
    if (r?.status === 200) r.data?.id?.toUpperCase();
  });
  // @ts-expect-error Nested request parameters can select media
  (
    await strict.files.get(file, { responseType: "json", params: { alt: "media" } })
  ).data.id?.toUpperCase();
  const dynamic = drive({ version: "v3", params });
  const dynamicView: StrictDrive<typeof dynamic> = dynamic;
  // @ts-expect-error Widened alt can select media
  (await dynamicView.files.get(file)).data.id?.toUpperCase();
}

export function inspectFailure(error: unknown) {
  if (!isApiError(error)) return;
  const failure: ApiError = error;
  const status: number = failure.status;
  const headers: Headers = failure.response.headers;
  const errors: unknown[] | undefined = failure.errors;
  // @ts-expect-error The server payload must be narrowed before use.
  const message = error.response.data.message;
  return { status, headers, errors, message };
}

export async function checkGeneratedDefaults(params: drive_v3.Params$Resource$Files$Get) {
  const client = drive({ version: "v3", params });
  const api: StrictDrive<typeof client> = client;
  const file = { fileId: "item" };
  // @ts-expect-error Defaults cannot satisfy a required fileId
  await api.files.get({});
  // @ts-expect-error The generated interface permits media downloads
  (await api.files.get(file)).data.id?.toUpperCase();
  interface JsonParams extends drive_v3.Params$Resource$Files$Get {
    alt: "json";
  }
  const json: JsonParams = { alt: "json" };
  (await api.files.get(file, { params: json })).data.id?.toUpperCase();
  const metadata = drive({ version: "v3", params: json });
  const strict: StrictDrive<typeof metadata> = metadata;
  (await strict.files.get(file)).data.id?.toUpperCase();
  // @ts-expect-error Per-call parameters may override the service's JSON default
  (await strict.files.get(file, { params })).data.id?.toUpperCase();
  // @ts-expect-error Global params must be an object
  google.options({ params: "invalid" });
  // @ts-expect-error Service params must be an object
  drive({ version: "v3", params: 1 });
  // @ts-expect-error Call params must be an object
  await strict.files.get(file, { params: false });
}

declare module "@googleapis/drive" {
  namespace drive_v3 {
    interface Options {
      traceId?: string;
    }
  }
}

export async function checkAnnotatedDefaults(
  params: calendar_v3.Params$Resource$Events$List,
  file: drive_v3.Params$Resource$Files$Get,
) {
  const defaults: GlobalOptions<typeof params> = { params };
  google.options(defaults);
  const options: calendar_v3.Options<typeof params> = { version: "v3", params };
  options.params?.maxResults?.toFixed();
  const request: Common.MethodOptions<typeof params> = { params };
  await google.calendar(options).events.list({}, request);
  new calendar_v3.Calendar(defaults);
  new calendar_v3.Calendar(() => request);

  const settings: drive_v3.Options<typeof file> = { version: "v3", params: file, traceId: "list" };
  const client = drive(settings);
  const strict: StrictDrive<typeof client> = client;
  // @ts-expect-error Typed defaults cannot replace a required fileId
  await strict.files.get({});
  // @ts-expect-error Optional generated params can still request media
  (await strict.files.get({ fileId: "item" })).data.id?.toUpperCase();
  const stream: StreamMethodOptions<typeof file> = { responseType: "stream", params: file };
  (await strict.files.get({ fileId: "item" }, stream)).data?.getReader();
  const json = { alt: "json" } as const;
  const metadata: drive_v3.Options<typeof json> = { version: "v3", params: json };
  const service = new drive_v3.Drive(metadata);
  const api: StrictDrive<typeof service> = service;
  (await api.files.get({ fileId: "item" })).data.id?.toUpperCase();
  const method: DriveOptions<typeof file> = { params: file };
  // @ts-expect-error A typed request may override JSON with media
  (await api.files.get({ fileId: "item" }, method)).data.id?.toUpperCase();
  // @ts-expect-error Only parameter objects are supported
  const _invalid: GlobalOptions<number> = { params: 1 };
}

export function readDefaults(
  options: GlobalOptions,
  request: MethodOptions,
  key: string,
  params: drive_v3.Params$Resource$Files$Get,
) {
  const client = new drive_v3.Drive({ params });
  const service: drive_v3.Options = { version: "v3", traceId: "list" };
  // @ts-expect-error Arbitrary dictionary values remain unknown
  service.params?.[key].toString();
  const defaults: Record<string, unknown> | undefined = client.context._options.params;
  const global: Record<string, unknown> | undefined = options.params;
  return [
    defaults,
    global,
    options.params?.arbitraryKey,
    request.params?.[key],
    client.context._options.params?.[key],
  ];
}

export const mockResponse: Common.ApiResponse<string> = {
  data: "sample",
  status: 200,
  statusText: "OK",
  headers: new Headers(),
  config: { url: new URL("https://example.test"), method: "GET" },
};
