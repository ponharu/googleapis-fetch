import { test, expect } from "vitest";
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
