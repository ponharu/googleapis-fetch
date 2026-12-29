import { test, expect } from "vitest";
import { tasks } from "../src/index.js";
import { recordRequests } from "../../../test/record-requests.js";
test("insert, order and complete a task", async () => {
  const { fetch, calls } = recordRequests({ id: "item" });
  const api = tasks({ version: "v1", fetch });
  const tasklist = "list";
  const { data } = await api.tasks.insert({ tasklist, requestBody: { title: "Write" } });
  const task = data.id!;
  await api.tasks.move({ tasklist, task, previous: "first" });
  await api.tasks.patch({ tasklist, task, requestBody: { status: "completed" } });
  expect(calls[0].method).toBe("POST");
  expect(calls[1].url.href).toBe(
    "https://tasks.googleapis.com/tasks/v1/lists/list/tasks/item/move?previous=first",
  );
  expect(calls[2]).toMatchObject({ method: "PATCH", body: '{"status":"completed"}' });
});
