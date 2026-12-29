import { expect, it } from "vitest";
import { chat } from "../src/index.js";
import { reply } from "../src/helpers.js";
it("only posts to the specified thread", async () => {
  const thread = "spaces/a/threads/b";
  const client = chat({
    version: "v1",
    fetch: async (url, init) => {
      expect(url.searchParams.get("messageReplyOption")).toBe("REPLY_MESSAGE_OR_FAIL");
      expect(JSON.parse(init.body as string)).toEqual({ thread: { name: thread }, text: "hi" });
      return Response.json({});
    },
  });
  await reply(client, "spaces/a", thread, "hi");
});
