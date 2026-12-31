import { test, expect, vi } from "vitest";
import { google, GoogleApis, auth, withResponseStatus, calendar_v3 } from "../src/index.js";
import { admin, VERSIONS } from "../src/admin.generated.js";
import { recordRequests } from "../../../test/record-requests.js";
test("the status view keeps the service and its live global defaults", async () => {
  const google = new GoogleApis();
  const client = google.calendar("v3");
  const calendar = withResponseStatus(client);
  expect(calendar).toBe(client);
  google.options({
    fetch: async () => Response.json({ message: "gone" }, { status: 410 }),
    validateStatus: (status) => status === 410,
  });
  await expect(calendar.events.list({ calendarId: "primary" })).resolves.toMatchObject({
    status: 410,
    data: { message: "gone" },
  });
});

test("aggregate factories keep their own defaults and accept local overrides", async () => {
  const { fetch, calls } = recordRequests();
  expect(google.auth.OAuth2).toBe(auth.OAuth2);
  expect(google.calendar("v3").events).toBeDefined();
  const first = new GoogleApis();
  const existing = first.calendar("v3");
  first.options({
    fetch,
    params: { fields: "id", quotaUser: "default" },
    headers: { "X-Test": "global" },
  });
  const second = new GoogleApis({ fetch });
  const params: calendar_v3.Params$Resource$Events$List = {
    calendarId: "primary",
    fields: "items",
  };
  await first
    .calendar({
      version: "v3",
      params: { fields: "summary", quotaUser: undefined },
      headers: { "X-Test": "local" },
    })
    .events.list(params);
  await second.calendar("v3").events.list({ calendarId: "primary" });
  await existing.events.list({ calendarId: "primary" });
  expect(calls[2].url.searchParams.get("fields")).toBe("id");
  expect(calls[0].url.searchParams.get("fields")).toBe("items");
  expect(calls[0].url.searchParams.get("quotaUser")).toBe("default");
  expect(calls[0].headers.get("X-Test")).toBe("local");
  expect(calls[1].url.search).toBe("");
  expect(calls[1].headers.has("X-Test")).toBe(false);
});

test("preserves iterable headers from JavaScript callers at each request layer", async () => {
  const { fetch, calls } = recordRequests();
  const iterable = (key: string) => new Map([[key, "kept"]]) as unknown as HeadersInit;
  const client = new GoogleApis({ fetch, headers: iterable("X-Global") });
  const calendar = client.calendar({ version: "v3", headers: iterable("X-Local") });
  await calendar.events.list(
    { calendarId: "primary", headers: iterable("If-Match") },
    { headers: iterable("X-Option") },
  );
  for (const name of ["X-Global", "X-Local", "If-Match", "X-Option"]) {
    expect(calls[0].headers.get(name)).toBe("kept");
  }
});

test("undefined service options inherit live global options", async () => {
  const { fetch, calls } = recordRequests();
  const api = new GoogleApis({ fetch, auth: "first", rootUrl: "https://example.org/" });
  const drive = api.drive({ version: "v3", auth: undefined, rootUrl: undefined, fetch: undefined });
  await drive.files.list();
  expect(calls[0].url.origin).toBe("https://example.org");
  expect(calls[0].url.searchParams.get("key")).toBe("first");
  api.options({ fetch, auth: "second" });
  await drive.files.list();
  expect(calls[1].url.searchParams.get("key")).toBe("second");
});

test.each([
  ["fetch", "fetchImplementation"],
  ["fetchImplementation", "fetch"],
] as const)("resolves %s and %s at each scope", async (outer, inner) => {
  const transport = (name: string) => async () => Response.json({ nextPageToken: name });
  const client = new GoogleApis({ [outer]: transport("global") });
  const drive = client.drive({ version: "v3", [inner]: transport("service") });
  expect((await drive.files.list({}, { [outer]: transport("request") })).data.nextPageToken).toBe(
    "request",
  );
  expect((await drive.files.list({}, { [outer]: undefined })).data.nextPageToken).toBe("service");
  const both = { fetch: transport("fetch"), fetchImplementation: transport("other") };
  expect((await drive.files.list({}, both)).data.nextPageToken).toBe("fetch");
  expect((await client.drive("v3").files.list()).data.nextPageToken).toBe("global");
});

test("keeps OAuth refreshes on the credential transport", async () => {
  const refresh = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ access_token: "fresh" }));
  const auth = new google.auth.OAuth2({ clientId: "example", fetch: refresh });
  auth.setCredentials({ refresh_token: "synthetic" });
  const api = new GoogleApis({
    auth,
    fetchImplementation: async (url, init) =>
      Response.json({ name: url.pathname, id: new Headers(init.headers).get("authorization") }),
  });
  const result = await api.drive("v3").files.get({ fileId: "sample" });
  expect(result.data).toEqual({ name: "/drive/v3/files/sample", id: "Bearer fresh" });
  expect(refresh).toHaveBeenCalledOnce();
});

test("exports the shared auth constructors and structured token failures", async () => {
  const { Auth } = await import("../src/index.js");
  expect(Auth.OAuth2Client).toBe(google.auth.OAuth2);
  expect(Auth.JWT).toBe(google.auth.JWT);
  expect(Auth.GoogleAuth).toBe(google.auth.GoogleAuth);
  const client = new Auth.OAuth2Client({
    fetch: vi.fn<typeof fetch>().mockResolvedValue(
      Response.json(
        {
          error: "invalid_grant",
          error_description: "Expired",
          extra: "ignored",
        },
        { status: 400 },
      ),
    ),
  });
  const error = await client.getToken("code").catch((e: unknown) => e);
  expect(error).toBeInstanceOf(Auth.OAuth2Error);
  if (!(error instanceof Auth.OAuth2Error)) throw error;
  expect(error.response).toEqual({
    status: 400,
    data: { error: "invalid_grant", error_description: "Expired" },
  });
  expect(error.error).toBe("invalid_grant");
});

test("isolates client defaults across requests with and without overrides", async () => {
  const { fetch, calls } = recordRequests();
  const params = Object.freeze({
    fields: "items",
    headers: Object.freeze({ "X-Query": "default" }),
  });
  const headers = new Headers({ "X-Client": "initial" });
  const api = new GoogleApis({ fetch });
  const calendar = api.calendar({ version: "v3", params, headers });
  const input = Object.freeze({ calendarId: "primary" });
  await calendar.events.list(input);
  headers.set("X-Client", "next");
  api.options({ fetch, headers: { "X-Global": "added" }, params: { maxResults: 5 } });
  await calendar.events.list(input, {
    headers: { "X-Client": "once" },
    params: { fields: "summary" },
  });
  await calendar.events.list(input);
  expect(calls.map((c) => c.headers.get("X-Client"))).toEqual(["initial", "once", "next"]);
  expect(calls.map((c) => c.headers.get("X-Global"))).toEqual([null, "added", "added"]);
  expect(calls.map((c) => c.url.searchParams.get("fields"))).toEqual(["items", "summary", "items"]);
  expect(calls.map((c) => c.url.searchParams.get("maxResults"))).toEqual([null, "5", "5"]);
  for (const call of calls) {
    expect(call.headers.get("X-Query")).toBe("default");
    expect(call.url.searchParams.has("headers")).toBe(false);
  }
});

test("ignores an absent parameter bag from JavaScript callers", async () => {
  const { fetch, calls } = recordRequests();
  const api = new GoogleApis({ fetch, params: { quotaUser: "default" } });
  const drive = api.drive({ version: "v3", params: null as unknown as Record<string, unknown> });
  await drive.files.list();
  expect(calls[0].url.searchParams.get("quotaUser")).toBe("default");
});

test("reset clears live defaults without changing service options or another client", async () => {
  const { fetch, calls } = recordRequests();
  const defaults = { auth: "key", headers: { "X-Test": "default" }, params: { fields: "id" } };
  const api = new GoogleApis(defaults);
  const other = new GoogleApis(defaults);
  const drive = api.drive({ version: "v3", fetch, params: { quotaUser: "local" } });
  await drive.files.list();
  expect(api.options()).toBeUndefined();
  await drive.files.list();
  await api.drive({ version: "v3", fetch }).files.list();
  await other.drive({ version: "v3", fetch }).files.list();
  expect(calls.map(({ url }) => url.searchParams.get("key"))).toEqual(["key", null, null, "key"]);
  expect(calls.map(({ url }) => url.searchParams.get("fields"))).toEqual(["id", null, null, "id"]);
  expect(calls.map(({ url }) => url.searchParams.get("quotaUser"))).toEqual([
    "local",
    "local",
    null,
    null,
  ]);
  expect(calls.map(({ headers }) => headers.get("X-Test"))).toEqual([
    "default",
    null,
    null,
    "default",
  ]);
});

test("reports only generated versions and returns independent objects and arrays", () => {
  const supported = google.getSupportedAPIs();
  expect(supported).toEqual({
    admin: ["directory_v1", "reports_v1", "datatransfer_v1"],
    calendar: ["v3"],
    chat: ["v1"],
    classroom: ["v1"],
    docs: ["v1"],
    drive: ["v3"],
    bigquery: ["v2"],
    driveactivity: ["v2"],
    forms: ["v1"],
    gmail: ["v1"],
    meet: ["v2"],
    oauth2: ["v2"],
    people: ["v1"],
    sheets: ["v4"],
    slides: ["v1"],
    tasks: ["v1"],
    youtube: ["v3"],
  });
  supported.drive.push("v2");
  supported.other = ["v1"];
  const fresh = google.getSupportedAPIs();
  expect(fresh.drive).toEqual(["v3"]);
  expect(fresh.other).toBeUndefined();
  expect(new GoogleApis().getSupportedAPIs()).toEqual(fresh);
});

test("merges retry fields across live defaults, services and calls", async () => {
  let calls = 0;
  const fetch = async () =>
    ++calls % 2 === 1 ? new Response(null, { status: 503 }) : Response.json({ files: [] });
  const client = new GoogleApis({ fetch, retryConfig: { retry: 0 } });
  const drive = client.drive({ version: "v3", retryConfig: { retryDelay: 0 } });
  await expect(drive.files.list({}, { retryConfig: { retry: undefined } })).rejects.toMatchObject({
    status: 503,
  });
  expect(calls).toBe(1);
  calls = 0;
  client.options({ fetch, retryConfig: { retry: 1, httpMethodsToRetry: [] } });
  await expect(drive.files.list({}, { retryConfig: { retryDelay: 1 } })).rejects.toMatchObject({
    status: 503,
  });
  expect(calls).toBe(1);
  calls = 0;
  expect(
    (await drive.files.list({}, { retryConfig: { httpMethodsToRetry: ["GET"] } })).data.files,
  ).toEqual([]);
  expect(calls).toBe(2);
});

test("Admin isolates resources and constructors by version", () => {
  const directory = google.admin("directory_v1");
  const reports = google.admin({ version: "reports_v1" });
  const transfer = admin("datatransfer_v1");
  expect(directory).toBeInstanceOf(VERSIONS.directory_v1);
  expect(reports).toBeInstanceOf(VERSIONS.reports_v1);
  expect(transfer).toBeInstanceOf(VERSIONS.datatransfer_v1);
  // @ts-expect-error Reports resources are unavailable in Directory.
  expect(directory.activities).toBeUndefined();
  // @ts-expect-error Data Transfer resources are unavailable in Reports.
  expect(reports.transfers).toBeUndefined();
  // @ts-expect-error Directory resources are unavailable in Data Transfer.
  expect(transfer.users).toBeUndefined();
  // @ts-expect-error Unsupported version passed from JavaScript.
  expect(() => google.admin("v1")).toThrow("Expected admin");
  // @ts-expect-error Object prototype keys are not versions.
  expect(() => admin({ version: "constructor" })).toThrow("Expected admin");
});

test("Admin versions use live defaults and local overrides", async () => {
  const { fetch, calls } = recordRequests();
  const api = new GoogleApis();
  const directory = api.admin("directory_v1");
  const reports = api.admin({ version: "reports_v1", params: { fields: "items" } });
  const transfer = api.admin("datatransfer_v1");
  api.options({ fetch, params: { fields: "id" } });
  await directory.users.list({});
  await reports.activities.list({ applicationName: "drive", userKey: "all" });
  await transfer.transfers.list({});
  expect(calls.map(({ url }) => url.searchParams.get("fields"))).toEqual(["id", "items", "id"]);
});

test("constructed resources share live defaults without serializing credentials", async () => {
  const { fetch, calls } = recordRequests();
  const api = new GoogleApis({ fetch, auth: "synthetic" });
  const client = api.calendar("v3");
  const events = new calendar_v3.Resource$Events(client.context);
  expect(client.events).toBeInstanceOf(calendar_v3.Resource$Events);
  expect(events.context).toBe(client.context);
  expect(events.context._options.auth).toBe("synthetic");
  for (const target of [client, client.events, events]) {
    expect(JSON.stringify(target)).not.toContain("synthetic");
    expect(Object.assign({}, target)).not.toHaveProperty("context");
  }
  api.options({ fetch, auth: "replacement" });
  await events.list({ calendarId: "primary" });
  expect(calls[0].url.searchParams.get("key")).toBe("replacement");
});

test("service response types and download parameters follow request precedence", async () => {
  const google = new GoogleApis({
    fetch: async (url) => Response.json({ alt: url.searchParams.get("alt") }),
  });
  const drive = google.drive({ version: "v3", responseType: "text", params: { alt: "media" } });
  const file = { fileId: "item" };
  expect((await drive.files.get(file, { responseType: undefined })).data).toBe('{"alt":"media"}');
  expect((await drive.files.get(file, { params: { alt: undefined } })).data).toBe(
    '{"alt":"media"}',
  );
  const request = { responseType: "json", params: { alt: "json" } } as const;
  expect((await drive.files.get(file, request)).data).toEqual({ alt: "json" });
  expect((await drive.files.get({ ...file, alt: "media" }, request)).data).toEqual({
    alt: "media",
  });
});

test("multipart progress uses the most specific callback and resets per request", async () => {
  const api = new GoogleApis();
  const events: string[] = [];
  const globalDrive = api.drive("v3");
  api.options({
    fetch: async (_, init) => {
      await new Response(init.body).arrayBuffer();
      return Response.json({});
    },
    onUploadProgress: ({ bytesRead }) => events.push("global " + bytesRead),
  });
  const service = api.drive({
    version: "v3",
    onUploadProgress: ({ bytesRead }) => events.push("service " + bytesRead),
  });
  const params = () => ({
    requestBody: { name: "test" },
    media: { body: new Blob(["abc"]).stream() },
  });
  await globalDrive.files.create(params());
  await service.files.create(params());
  await service.files.create(params(), {
    onUploadProgress: ({ bytesRead }) => events.push("request " + bytesRead),
  });
  expect(events).toEqual(["global 3", "service 3", "request 3"]);
});

test("inherits status ranges and network retry cutoffs separately", async () => {
  let calls = 0;
  const fetch = async () => {
    calls++;
    if (calls === 1) return new Response(null, { status: 418 });
    throw new TypeError("offline");
  };
  const client = new GoogleApis({
    fetch,
    retryConfig: { retryDelay: 0, statusCodesToRetry: [[418, 418]], noResponseRetries: 3 },
  });
  const drive = client.drive({ version: "v3", retryConfig: { noResponseRetries: 1 } });
  await expect(drive.files.list()).rejects.toThrow("offline");
  expect(calls).toBe(2);
  calls = 0;
  await expect(
    drive.files.list({}, { retryConfig: { statusCodesToRetry: [] } }),
  ).rejects.toMatchObject({ status: 418 });
  expect(calls).toBe(1);
});
