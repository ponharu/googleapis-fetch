import { expect, it } from "vitest";
import { calendar } from "../src/index.js";
import { paginate, watch, stopWatch, sync } from "../src/helpers.js";
it("replaces partial expired results with a complete snapshot", async () => {
  const queries: URLSearchParams[] = [];
  const responses = [
    Response.json({ items: [{ id: "discard" }], nextPageToken: "stale" }),
    new Response(
      new ReadableStream({
        start(controller) {
          controller.error(new TypeError("interrupted"));
        },
      }),
      { status: 410 },
    ),
    Response.json({ items: [{ id: "a" }], nextPageToken: "two" }),
    Response.json({ items: [{ id: "b" }], nextSyncToken: "new" }),
  ];
  const client = calendar({
    version: "v3",
    fetch: async (url) => {
      queries.push(url.searchParams);
      return responses.shift()!;
    },
  });
  expect(await sync(client, "primary", { syncToken: "old" })).toEqual({
    fullSync: true,
    items: [{ id: "a" }, { id: "b" }],
    nextSyncToken: "new",
  });
  expect(queries.map((p) => p.get("showDeleted"))).toEqual(["true", "true", null, null]);
  expect(queries.map((p) => [p.get("pageToken"), p.get("syncToken")])).toEqual([
    [null, "old"],
    ["stale", "old"],
    [null, null],
    ["two", null],
  ]);
});
it("returns cancellations for incremental updates", async () => {
  const client = calendar({
    version: "v3",
    fetch: async (url) => {
      expect(url.searchParams.get("showDeleted")).toBe("true");
      return Response.json({ items: [{ status: "cancelled" }], nextSyncToken: "next" });
    },
  });
  expect(await sync(client, "primary", { syncToken: "prior" })).toEqual({
    fullSync: false,
    items: [{ status: "cancelled" }],
    nextSyncToken: "next",
  });
});
it("prevents token cycles", async () => {
  const iterator = paginate(async () => ({ data: { nextPageToken: "same" } }), "same");
  await iterator.next();
  await expect(iterator.next()).rejects.toThrow("Repeated");
});
it("starts and stops a webhook", async () => {
  const requests: unknown[] = [];
  const client = calendar({
    version: "v3",
    fetch: async (_, init) => {
      requests.push(JSON.parse(init.body as string));
      return Response.json({});
    },
  });
  const channel = { address: "https://example.org/notify", id: "channel" };
  await watch(client, "primary", channel);
  await stopWatch(client, "channel", "resource");
  expect(requests).toEqual([
    { ...channel, type: "web_hook" },
    { id: "channel", resourceId: "resource" },
  ]);
});

it("does not yield an uncached 304 as a final page", async () => {
  const iterator = paginate(async () => ({ status: 304, data: { nextPageToken: undefined } }));
  await expect(iterator.next()).rejects.toThrow("304");
});
