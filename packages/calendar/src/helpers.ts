import type { calendar_v3 } from "./index.js";
import { paginate } from "../../core/src/paginate.js";
export { paginate };

type Calendar = calendar_v3.Calendar;
type WatchChannel = { address: string; id: string; token?: string; expiration?: string };
export function watch(client: Calendar, calendarId: string, channel: WatchChannel) {
  return client.events.watch({ calendarId, requestBody: { ...channel, type: "web_hook" } });
}
export function stopWatch(client: Calendar, id: string, resourceId: string) {
  return client.channels.stop({ requestBody: { id, resourceId } });
}

type SyncOptions = Pick<
  calendar_v3.Params$Resource$Events$List,
  "syncToken" | "singleEvents" | "maxResults" | "timeZone"
>;

/** Replace the cached collection when fullSync is true, including after token expiry. */
export async function sync(client: Calendar, calendarId: string, options: SyncOptions = {}) {
  try {
    return await readEvents(client, calendarId, options);
  } catch (error) {
    if (
      !options.syncToken ||
      !(error instanceof Error && "status" in error && error.status === 410)
    )
      throw error;
    return readEvents(client, calendarId, { ...options, syncToken: undefined });
  }
}

async function readEvents(client: Calendar, calendarId: string, options: SyncOptions) {
  const items: calendar_v3.Schema$Event[] = [];
  let nextSyncToken: string | null | undefined;
  for await (const page of paginate((pageToken) =>
    client.events.list({
      ...options,
      calendarId,
      pageToken,
      showDeleted: options.syncToken ? true : undefined,
    }),
  )) {
    for (const item of page.items ?? []) items.push(item);
    nextSyncToken = page.nextSyncToken;
  }
  if (!nextSyncToken) throw new Error("Missing nextSyncToken");
  return { items, nextSyncToken, fullSync: !options.syncToken };
}
