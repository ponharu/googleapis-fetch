import { test, expect } from "vitest";
import { calendar, type calendar_v3 } from "../src/index.js";
import { recordRequests } from "../../../test/record-requests.js";
test("list changes and watch a calendar", async () => {
  const { calls, fetch } = recordRequests({ items: [{ summary: "Call" }] });
  const { events } = calendar({ version: "v3", fetch });
  const calendarId = "a/b";
  const params: calendar_v3.Params$Resource$Events$List = { calendarId, syncToken: "token" };
  const { data } = await events.list(params);
  expect(data.items?.[0]?.summary).toBe("Call");
  expect(calls[0].url.href).toBe(
    "https://www.googleapis.com/calendar/v3/calendars/a%2Fb/events?syncToken=token",
  );
  await events.patch({ calendarId, eventId: "item", requestBody: { summary: "Revised" } });
  expect(calls[1]).toMatchObject({ method: "PATCH", body: '{"summary":"Revised"}' });
  await events.watch({ calendarId, requestBody: { id: "channel", type: "web_hook" } });
  expect(calls[2].url.pathname).toMatch(/events\/watch$/);
});
