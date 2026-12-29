import { expect, it } from "vitest";
import { createService, type Method, type StandardParameters } from "../src/index.js";

it("applies record credentials last without changing defaults or caller headers", async () => {
  const headers = new Headers({ authorization: "placeholder", trace: "keep" });
  const credentials = Object.freeze({ Authorization: "Bearer default" });
  const api = createService<{ read: Method<StandardParameters, unknown> }>(
    { rootUrl: "https://example.org/", methods: { read: { httpMethod: "GET", path: "items" } } },
    {
      headers,
      auth: { getRequestHeaders: async () => credentials },
      fetch: async (_, init) => Response.json(Object.fromEntries(new Headers(init.headers))),
    },
  );
  const auth = { getRequestHeaders: async () => ({ Authorization: "Bearer override" }) };
  const expected = { authorization: "Bearer override", trace: "keep" };
  expect((await api.read({}, { auth })).data).toEqual(expected);
  expect((await api.read({ auth })).data).toEqual(expected);
  expect((await api.read()).data).toEqual({ authorization: "Bearer default", trace: "keep" });
  expect(headers.get("authorization")).toBe("placeholder");
});

it("supplies normalized headers to recovery and replaces the original record", async () => {
  const api = createService<{ read: Method<StandardParameters, unknown> }>(
    { rootUrl: "https://example.org/", methods: { read: { httpMethod: "GET", path: "items" } } },
    {
      auth: {
        getRequestHeaders: async () => ({ Authorization: "Bearer old", stale: "remove" }),
        getRequestHeadersForRetry: async (_, previous) => {
          expect(previous.get("authorization")).toBe("Bearer old");
          return Object.freeze({ Authorization: "Bearer new" });
        },
      },
      fetch: async (_, init) => {
        const headers = new Headers(init.headers);
        if (headers.has("stale")) return new Response(null, { status: 401 });
        return Response.json(Object.fromEntries(headers));
      },
    },
  );
  expect((await api.read({ headers: { trace: "keep" } })).data).toEqual({
    authorization: "Bearer new",
    trace: "keep",
  });
});
