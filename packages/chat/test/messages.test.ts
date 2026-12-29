import { test, expect } from "vitest";
import { chat } from "../src/index.js";
import { recordRequests } from "../../../test/record-requests.js";
test("expand a space name when posting", async () => {
  const { fetch, calls } = recordRequests();
  await chat({ version: "v1", fetch }).spaces.messages.create({
    parent: "spaces/A",
    requestBody: { text: "Hello" },
  });
  expect(calls[0].url.href).toBe("https://chat.googleapis.com/v1/spaces/A/messages");
  expect(calls[0].body).toBe('{"text":"Hello"}');
});
