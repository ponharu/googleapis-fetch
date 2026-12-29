import { test, expect } from "vitest";
import { people } from "../src/index.js";
import { recordRequests } from "../../../test/record-requests.js";
test("repeat resource names and preserve field masks", async () => {
  const { fetch, calls } = recordRequests();
  const api = people({ version: "v1", fetch });
  const resourceNames = ["people/1", "people/2"];
  await api.people.getBatchGet({ resourceNames, personFields: "names,photos" });
  expect(calls[0].url.pathname).toBe("/v1/people:batchGet");
  expect(calls[0].url.searchParams.getAll("resourceNames")).toEqual(resourceNames);
  expect(calls[0].url.searchParams.get("personFields")).toBe("names,photos");
});
