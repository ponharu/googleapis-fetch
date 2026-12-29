import { test, expect } from "vitest";
import { docs, type docs_v1 } from "../src/index.js";
import { recordRequests } from "../../../test/record-requests.js";
test("use one document identifier for reads and edits", async () => {
  const { fetch, calls } = recordRequests();
  const { documents } = docs({ version: "v1", fetch });
  const documentId = "doc";
  await documents.get({ documentId });
  const edit: docs_v1.Schema$Request = { insertText: { location: { index: 1 }, text: "Hello" } };
  await documents.batchUpdate({ documentId, requestBody: { requests: [edit] } });
  expect(calls.map((c) => c.url.pathname)).toEqual([
    "/v1/documents/doc",
    "/v1/documents/doc:batchUpdate",
  ]);
  expect(calls[1].body).toContain("insertText");
});
