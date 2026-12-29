import { listEvents } from "./calendar.js";

export default {
  async fetch(_request: Request) {
    return Response.json(await listEvents());
  },
};
