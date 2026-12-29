import { test, expect } from "vitest";
import { meet } from "../src/index.js";
import { recordRequests } from "../../../test/record-requests.js";
test("page through participant sessions", async () => {
  const { fetch, calls } = recordRequests({ nextPageToken: "more" });
  const { participants } = meet({ version: "v2", fetch }).conferenceRecords;
  const parent = "conferenceRecords/abc/participants/p";
  const page = await participants.participantSessions.list({ parent, pageToken: "next" });
  expect(page.data.nextPageToken).toBe("more");
  expect(calls[0].url.href).toBe(
    "https://meet.googleapis.com/v2/conferenceRecords/abc/participants/p/participantSessions?pageToken=next",
  );
});
