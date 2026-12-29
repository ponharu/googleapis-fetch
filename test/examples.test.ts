import { expect, it, vi } from "vitest";
import worker from "../examples/worker.js";

it("prints the synthetic Calendar result in the command-line example", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    await import("../examples/cli.js");
    expect(log).toHaveBeenCalledWith('["Demo event"]');
  } finally {
    log.mockRestore();
  }
});

it("serves the same result as JSON in the Worker example", async () => {
  const response = await worker.fetch(new Request("https://example.test/"));
  expect(response.headers.get("content-type")).toContain("application/json");
  expect(await response.json()).toEqual(["Demo event"]);
});
