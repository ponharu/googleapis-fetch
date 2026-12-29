import { test, expect } from "vitest";
import { forms } from "../src/index.js";
import { recordRequests } from "../../../test/record-requests.js";
test("list responses and register a watch", async () => {
  const { fetch, calls } = recordRequests({ nextPageToken: "more" });
  const api = forms({ version: "v1", fetch }).forms;
  const formId = "form";
  const result = await api.responses.list({ formId, pageToken: "page" });
  expect(result.data.nextPageToken).toBe("more");
  expect(calls[0].url.searchParams.get("pageToken")).toBe("page");
  await api.watches.create({
    formId,
    requestBody: {
      watch: { eventType: "RESPONSES", target: { topic: { topicName: "projects/p/topics/t" } } },
    },
  });
  expect(calls[1].url.pathname).toBe("/v1/forms/form/watches");
  expect(calls[1].body).toContain("RESPONSES");
});
