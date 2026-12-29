import type { people_v1 } from "./index.js";
export { paginate } from "../../core/src/paginate.js";

export function warmup(client: people_v1.People, readMask = "names,emailAddresses") {
  return client.people.searchContacts({ query: "", readMask });
}
