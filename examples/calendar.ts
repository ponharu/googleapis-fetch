import { calendar } from "../packages/calendar/src/index.js";

export async function listEvents() {
  const client = calendar({
    version: "v3",
    async fetch(url, init) {
      if (
        init.method !== "GET" ||
        url.pathname !== "/calendar/v3/calendars/primary/events" ||
        url.searchParams.get("maxResults") !== "1"
      ) {
        throw new Error("Unexpected Calendar request");
      }
      return Response.json({ items: [{ summary: "Demo event" }] });
    },
  });
  const { data } = await client.events.list({ calendarId: "primary", maxResults: 1 });
  return data.items?.map((event) => event.summary) ?? [];
}
