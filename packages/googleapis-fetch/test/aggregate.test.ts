import { test, expect, vi } from "vitest";
import { google, GoogleApis, auth, type calendar_v3 } from "../src/index.js";
import { recordRequests } from "../../../test/record-requests.js";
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
