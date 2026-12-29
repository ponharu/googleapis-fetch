import { test, expect } from "vitest";
import { sheets, type sheets_v4 } from "../src/index.js";
import { recordRequests } from "../../../test/record-requests.js";
test("encode a range as one segment and add a sheet", async () => {
  const { fetch, calls } = recordRequests();
  const { spreadsheets } = sheets({ version: "v4", fetch });
  const spreadsheetId = "sheet";
  await spreadsheets.values.get({ spreadsheetId, range: "Jan 1!A1:B3" });
  expect(calls[0].url.pathname).toBe("/v4/spreadsheets/sheet/values/Jan%201!A1%3AB3");
  const requestBody: sheets_v4.Schema$BatchUpdateSpreadsheetRequest = {
    requests: [{ addSheet: { properties: { title: "New" } } }],
  };
  await spreadsheets.batchUpdate({ spreadsheetId, requestBody });
  expect(calls[1].body).toBe(JSON.stringify(requestBody));
});
