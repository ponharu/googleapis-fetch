import { test, expect } from "vitest";
import { gmail } from "../src/index.js";
import { recordRequests } from "../../../test/record-requests.js";
test("search, fetch and label messages", async () => {
  const { fetch, calls } = recordRequests({ messages: [{ id: "1" }] });
  const { messages } = gmail({ version: "v1", fetch }).users;
  const userId = "me";
  const result = await messages.list({ userId, q: "is:unread", labelIds: ["A", "B"] });
  const id = result.data.messages?.[0]?.id;
  if (!id) throw Error("Expected an ID from search");
  expect(calls[0].url.searchParams.getAll("labelIds")).toEqual(["A", "B"]);
  expect(calls[0].url.searchParams.get("q")).toBe("is:unread");
  await messages.get({ userId, id, format: "raw" });
  expect(calls[1].url.pathname).toBe("/gmail/v1/users/me/messages/1");
  await messages.modify({ userId, id, requestBody: { addLabelIds: ["A"] } });
  expect(calls[2]).toMatchObject({ method: "POST", body: '{"addLabelIds":["A"]}' });
});
