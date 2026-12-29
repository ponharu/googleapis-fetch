import { describe, expect, it, vi } from "vitest";
import {
  createService,
  type Method,
  type ClientOptions,
  type StandardParameters,
} from "../src/index.js";

interface Params extends StandardParameters {
  name: string;
  id: string;
  tags?: string[];
  requestBody?: { title: string };
}
interface Client {
  items: { update: Method<Params, { id: string }>; list: Method<StandardParameters, unknown> };
}

function service(options: ClientOptions) {
  return createService<Client>(
    {
      rootUrl: "https://api.example/v1/",
      resources: {
        items: {
          methods: {
            update: { path: "{+name}/items/{id}:update", httpMethod: "PATCH", required: ["id"] },
            list: { path: "items", httpMethod: "GET" },
          },
        },
      },
    },
    options,
  );
}

describe("request construction", () => {
  it("expands hierarchical names, protects segments and serializes query and body independently", async () => {
    const data = { id: "123", extension: [true] };
    const fetcher = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>(async () =>
      Response.json(data, { status: 201, headers: { etag: "v2" } }),
    );
    const client = service({
      fetch: fetcher,
      params: { fields: "id", prettyPrint: true },
      headers: { "X-Custom": "first" },
      auth: {
        async getRequestHeaders() {
          return new Headers({ authorization: "Bearer example" });
        },
      },
    });
    const response = await client.items.update(
      {
        name: "projects/one ?#",
        id: "a/b+c%",
        prettyPrint: false,
        tags: ["a b", "&"],
        requestBody: { title: "a" },
      },
      { headers: { "x-custom": "second" } },
    );
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url.pathname).toBe("/v1/projects/one%20%3F%23/items/a%2Fb%2Bc%25:update");
    expect([...url.searchParams]).toEqual([
      ["fields", "id"],
      ["prettyPrint", "false"],
      ["tags", "a b"],
      ["tags", "&"],
    ]);
    expect(init.method).toBe("PATCH");
    expect(init.body).toBe('{"title":"a"}');
    expect(Object.fromEntries(new Headers(init.headers))).toMatchObject({
      "content-type": "application/json",
      "x-custom": "second",
      authorization: "Bearer example",
    });
    expect(response.data).toEqual(data);
    expect(response.status).toBe(201);
    expect(response.headers.get("etag")).toBe("v2");
  });

  it("allows per-request auth, root and response overrides", async () => {
    const client = service({ auth: "default", fetch: async (url) => new Response(url.href) });
    const result = await client.items.list(
      { auth: "local" },
      { rootUrl: "https://custom.example", responseType: "text" },
    );
    expect(result.data).toBe("https://custom.example/items?key=local");
  });

  it("rejects invalid path parameters before fetching", async () => {
    const fetcher = vi.fn();
    const client = service({ fetch: fetcher });
    await expect(client.items.update({ name: "../other", id: "v" })).rejects.toThrow(
      "Invalid path",
    );
    await expect(client.items.update({ name: "x", id: "" })).rejects.toThrow("Missing path");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("invokes callbacks for successful and failed requests", async () => {
    const callback = vi.fn();
    const client = service({ fetch: async () => new Response(null, { status: 204 }) });
    expect(client.items.list(callback)).toBeUndefined();
    await vi.waitFor(() =>
      expect(callback).toHaveBeenCalledWith(
        null,
        expect.objectContaining({ status: 204, data: undefined }),
      ),
    );
    client.items.update({ name: "x", id: "" }, callback);
    await vi.waitFor(() => expect(callback).toHaveBeenLastCalledWith(expect.any(TypeError)));
  });
});

it("reads updated defaults on each call for existing clients", async () => {
  let auth = "first";
  const client = createService<{ list: Method<StandardParameters, string> }>(
    {
      rootUrl: "https://api.example/",
      methods: { list: { path: "v1", httpMethod: "GET" } },
    },
    () => ({ auth, fetch: async (url) => new Response(url.searchParams.get("key")) }),
  );
  expect((await client.list(undefined, { responseType: "text" })).data).toBe("first");
  auth = "second";
  expect((await client.list(undefined, { responseType: "text" })).data).toBe("second");
});

it("supports a legacy resource body without consuming named resource parameters", async () => {
  const client = createService<{
    insert: Method<{ resource: object }, unknown>;
    update: Method<{ resource: string; requestBody?: object }, unknown>;
  }>(
    {
      rootUrl: "https://api.example/",
      methods: {
        insert: { path: "items", httpMethod: "POST" },
        update: { path: "items/{resource}", httpMethod: "PATCH", required: ["resource"] },
      },
    },
    {
      fetch: async (url, init) => Response.json({ url: url.href, body: init.body }),
    },
  );
  const resource = { title: "new" };
  expect((await client.insert({ resource })).data).toEqual({
    url: "https://api.example/items",
    body: JSON.stringify(resource),
  });
  expect((await client.update({ resource: "one" })).data).toEqual({
    url: "https://api.example/items/one",
  });
  expect((await client.update({ resource: "one", requestBody: resource })).data).toEqual({
    url: "https://api.example/items/one",
    body: JSON.stringify(resource),
  });
});

it("merges parameter headers above options and applies credentials last", async () => {
  const client = service({
    headers: { "X-Client": "client", "If-Match": "default" },
    params: { headers: { "X-Default": "default" } },
    auth: {
      async getRequestHeaders() {
        return new Headers({ authorization: "Bearer synthetic" });
      },
    },
    fetch: async (url, init) => {
      expect(url.search).toBe("");
      expect(Object.fromEntries(new Headers(init.headers))).toMatchObject({
        "x-client": "client",
        "x-option": "option",
        "x-default": "default",
        "x-param": "param",
        "if-match": "input",
        authorization: "Bearer synthetic",
      });
      return Response.json({});
    },
  });
  await client.items.list(
    { headers: new Headers({ "IF-MATCH": "input", authorization: "ignored" }) },
    {
      headers: { "If-Match": "option", "X-Option": "option" },
      params: { headers: [["X-Param", "param"]] },
    },
  );
});

it("keeps named path and repeated query parameters called headers", async () => {
  const client = createService<{
    get: Method<{ headers: string }, unknown>;
    list: Method<{ headers: string[] }, unknown>;
  }>(
    {
      rootUrl: "https://api.example/",
      methods: {
        get: { path: "items/{headers}", httpMethod: "GET", required: ["headers"] },
        list: { path: "items", httpMethod: "GET" },
      },
    },
    { fetch: async () => Response.json({}) },
  );
  expect((await client.get({ headers: "value" })).config.url.pathname).toBe("/items/value");
  expect(
    (await client.list({ headers: ["a", "b"] })).config.url.searchParams.getAll("headers"),
  ).toEqual(["a", "b"]);
});

it("only skips undefined parameters and uses the string auth key as a fallback", async () => {
  const client = service({
    auth: "default",
    params: { fields: "id", prettyPrint: true, quotaUser: "old", limit: 3, alt: "json" },
    fetch: async () => Response.json({}),
  });
  const { config } = await client.items.list(
    { fields: undefined, prettyPrint: false, quotaUser: "", alt: undefined, key: "caller" },
    { params: { fields: undefined, limit: 0, alt: "media" } },
  );
  expect(Object.fromEntries(config.url.searchParams)).toEqual({
    fields: "id",
    prettyPrint: "false",
    quotaUser: "",
    limit: "0",
    alt: "media",
    key: "caller",
  });
  expect((await client.items.list({ key: "" })).config.url.searchParams.get("key")).toBe("");
  expect((await client.items.list({ key: undefined })).config.url.searchParams.get("key")).toBe(
    "default",
  );
});

it("ignores undefined header entries passed by JavaScript callers", async () => {
  const optional = { "If-Match": undefined, "X-Absent": undefined } as unknown as HeadersInit;
  const client = service({
    headers: { "If-Match": "fallback" },
    fetch: async (_, init) => {
      const headers = new Headers(init.headers);
      expect(headers.get("If-Match")).toBe("fallback");
      expect(headers.has("X-Absent")).toBe(false);
      return Response.json({});
    },
  });
  await client.items.list(
    { headers: optional },
    { headers: optional, params: { headers: optional } },
  );
});
