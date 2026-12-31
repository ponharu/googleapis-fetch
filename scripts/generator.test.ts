import { expect, it } from "vitest";
import { generate, normalize, snapshot, type Discovery } from "./generator.js";

it("generates a client from in-memory Discovery data without a registry entry", () => {
  const document: Discovery = {
    name: "sample",
    version: "v1",
    revision: "20261201",
    rootUrl: "https://example.org/",
    servicePath: "api/",
    schemas: {
      Value: { type: "any" },
      Result: { type: "object", properties: { value: { type: "string" } } },
    },
    resources: {
      items: {
        methods: {
          get: {
            httpMethod: "GET",
            path: "items/{id}",
            parameters: { id: { type: "string", required: true } },
            response: { $ref: "Result" },
          },
        },
      },
    },
  };
  const normalized = normalize(document);
  const output = generate(normalized, false);
  expect(output.code).toContain("export type Schema$Value = unknown;");
  expect(output.count).toBe(1);
  expect(output.code).toContain('"path":"api/items/{id}"');
  expect(output.code).toContain('Method<Params$Resource$Items$Get, Schema$Result, "id">');
  expect(generate(JSON.parse(snapshot(normalized)), false)).toEqual(output);
});
