import { expect, it, vi } from "vitest";
import { createService, type Method, type ClientOptions } from "../src/index.js";

it("retains falsy and repeated query values without mutating client defaults", async () => {
  const defaults = Object.freeze({ limit: 10, enabled: true, fields: "id", label: ["initial"] });
  const client = makeClient({
    params: defaults,
    fetch: async (url) => Response.json([...url.searchParams]),
  });
  const { data } = await client.read(
    { enabled: false, label: ["a", "b"], limit: 0, empty: "", skip: null },
    { params: { fields: "name", limit: 5 } },
  );
  expect(data).toEqual([
    ["limit", "0"],
    ["enabled", "false"],
    ["fields", "name"],
    ["label", "a"],
    ["label", "b"],
    ["empty", ""],
  ]);
  expect((await client.read()).data).toEqual([
    ["limit", "10"],
    ["enabled", "true"],
    ["fields", "id"],
    ["label", "initial"],
  ]);
});

it("merges headers case-insensitively and applies the selected credential last", async () => {
  const headers = new Headers({ "X-Trace": "client", "x-keep": "yes" });
  const client = makeClient({
    headers,
    auth: { getRequestHeaders: async () => new Headers({ authorization: "Bearer fixture" }) },
    fetch: async (_, init) => Response.json(Object.fromEntries(new Headers(init.headers))),
  });
  expect(
    (await client.read({}, { headers: { "x-trace": "request", Authorization: "placeholder" } }))
      .data,
  ).toEqual({ "x-keep": "yes", "x-trace": "request", authorization: "Bearer fixture" });
  expect(headers.get("x-trace")).toBe("client");
});

it("honors explicit text and arraybuffer modes even for structured JSON", async () => {
  const fetcher = vi.fn(async () => Response.json({ ok: true }));
  const client = makeClient({ fetch: fetcher });
  expect((await client.read({}, { responseType: "text" })).data).toBe('{"ok":true}');
  expect(
    new TextDecoder().decode((await client.read({}, { responseType: "arraybuffer" })).data),
  ).toBe('{"ok":true}');
  expect((await client.read()).data).toEqual({ ok: true });
});

function makeClient(options: ClientOptions) {
  return createService<{ read: Method<Record<string, unknown>, unknown> }>(
    { rootUrl: "https://example.org/", methods: { read: { httpMethod: "GET", path: "items" } } },
    options,
  );
}
