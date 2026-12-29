import { expect, it } from "vitest";
import { tasks } from "../src/index.js";
import { complete, reopen } from "../src/helpers.js";
it("clears the completion timestamp on reopen", async () => {
  const changes: unknown[] = [];
  const client = tasks({
    version: "v1",
    fetch: async (_, init) => {
      changes.push(JSON.parse(init.body as string));
      return Response.json({});
    },
  });
  await complete(client, "list", "task");
  await reopen(client, "list", "task");
  expect(changes).toEqual([{ status: "completed" }, { status: "needsAction", completed: null }]);
});
