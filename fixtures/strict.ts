import { google, type StrictClient } from "googleapis";
import { drive, type StrictClient as StrictDrive } from "@googleapis/drive";

export async function checkStrictClients() {
  const calendar = google.calendar("v3");
  const strict: StrictClient<typeof calendar> = calendar;
  const driveClient = drive("v3");
  const standalone: StrictDrive<typeof driveClient> = driveClient;

  await calendar.events.get();
  await calendar.events.get({ eventId: "event" });
  await driveClient.files.get();

  const params = { calendarId: "primary", eventId: "event", fields: "summary" };
  const event = await strict.events.get(params);
  event.data.summary?.toUpperCase();
  // @ts-expect-error JSON response is an Event
  event.data.toUpperCase();
  strict.events.get(params, (error, response) => response?.data.summary?.toUpperCase());
  strict.events.get(params, { responseType: "text" }, (error, response) => {
    response?.data.toUpperCase();
    // @ts-expect-error Text responses have no Event fields
    response?.data.summary?.toUpperCase();
  });
  const bytes = await standalone.files.get({ fileId: "item" }, { responseType: "arraybuffer" });
  bytes.data.slice(0);
  await standalone.files.list();
  standalone.files.list((error, response) => response?.data.files?.map((file) => file.id));
  await standalone.files.list(undefined, { responseType: "blob" });
  // @ts-expect-error Missing calendarId
  void strict.events.get({ eventId: "event" });
  // @ts-expect-error Missing eventId in callback form
  void strict.events.get({ calendarId: "primary" }, () => {});
  // @ts-expect-error Missing fileId
  void standalone.files.get();
  // @ts-expect-error Callback alone does not provide fileId
  void standalone.files.get(() => {});
  // @ts-expect-error Undefined cannot replace required params
  void standalone.files.get(undefined, { responseType: "text" });
  // @ts-expect-error Incorrect parameter type
  void standalone.files.get({ fileId: 1 });
}

// Applications may forward untyped options from JavaScript.
export async function checkLooseOptions(options: any) {
  const calendar = google.calendar("v3");
  const response = await calendar.events.get({ calendarId: "primary", eventId: "event" }, options);
  return response.data;
}
