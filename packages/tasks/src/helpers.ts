import type { tasks_v1 } from "./index.js";
export { paginate } from "../../core/src/paginate.js";

export function complete(client: tasks_v1.Tasks, tasklist: string, task: string) {
  return client.tasks.patch({ tasklist, task, requestBody: { status: "completed" } });
}
export function reopen(client: tasks_v1.Tasks, tasklist: string, task: string) {
  return client.tasks.patch({
    tasklist,
    task,
    requestBody: { status: "needsAction", completed: null },
  });
}
