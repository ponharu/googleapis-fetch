import { expect, it } from "vitest";
import { people } from "../src/index.js";
import { warmup } from "../src/helpers.js";
it("warms the contact search cache with an empty query", async () => {
  const client = people({
    version: "v1",
    fetch: async (url) => {
      expect(url.searchParams.get("query")).toBe("");
      expect(url.searchParams.get("readMask")).toBe("names");
      return Response.json({});
    },
  });
  await warmup(client, "names");
});
