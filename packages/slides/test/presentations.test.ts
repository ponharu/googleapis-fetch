import { test, expect } from "vitest";
import { slides, type slides_v1 } from "../src/index.js";
import { recordRequests } from "../../../test/record-requests.js";
test("read a presentation and create a slide", async () => {
  const { fetch, calls } = recordRequests();
  const { presentations } = slides({ version: "v1", fetch });
  const presentationId = "deck";
  await presentations.get({ presentationId });
  const edit: slides_v1.Schema$Request = { createSlide: { insertionIndex: 0 } };
  await presentations.batchUpdate({ presentationId, requestBody: { requests: [edit] } });
  expect(calls[0].url.pathname).toBe("/v1/presentations/deck");
  expect(calls[1].body).toContain("createSlide");
});
