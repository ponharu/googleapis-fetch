import { google, calendar_v3 } from "googleapis";
import { calendar } from "@googleapis/calendar";

import { serviceAccount } from "./migration.js";

export async function exercise(rootUrl: string) {
  const auth = new google.auth.OAuth2();
  auth.setCredentials({ access_token: "synthetic" });
  const options = { rootUrl, auth };
  const api = google.calendar({
    version: "v3",
    ...options,
    params: { fields: "items", maxResults: 1, prettyPrint: false },
  });
  const request: calendar_v3.Params$Resource$Events$List = {
    calendarId: "work@example.org",
    q: "late lunch",
    singleEvents: true,
    maxResults: 3,
  };
  const standalone = calendar({ version: "v3", rootUrl });
  const event: calendar_v3.Schema$Event = {
    summary: "test",
    start: { date: "2026-03-01" },
    end: { date: "2026-03-02" },
  };
  const warehouse = google.bigquery({ version: "v2", ...options });
  const projectId = "example.org:sample";
  const results = [
    await api.events.list(request, { params: { fields: "items(id)", maxResults: 2 } }),
    await standalone.events.insert({ calendarId: "primary", requestBody: event }),
    await google
      .gmail({ version: "v1", ...options })
      .users.messages.list({ userId: "me", labelIds: ["INBOX", "STARRED"] }),
    await google
      .drive({ version: "v3", ...options })
      .files.get({ fileId: "file", fields: "id,name" }),
    await google
      .sheets({ version: "v4", ...options })
      .spreadsheets.values.get({ spreadsheetId: "sheet", range: "A1:B2" }),
    await google.docs({ version: "v1", ...options }).documents.get({ documentId: "doc" }),
    await google
      .slides({ version: "v1", ...options })
      .presentations.get({ presentationId: "slide" }),
    await google
      .forms({ version: "v1", ...options })
      .forms.responses.list({ formId: "form", pageSize: 5 }),
    await google
      .chat({ version: "v1", ...options })
      .spaces.messages.list({ parent: "spaces/space" }),
    await google.meet({ version: "v2", ...options }).spaces.get({ name: "spaces/room" }),
    await google
      .people({ version: "v1", ...options })
      .people.get({ resourceName: "people/me", personFields: "names" }),
    await google
      .tasks({ version: "v1", ...options })
      .tasks.list({ tasklist: "work", showCompleted: false }),
    await google
      .youtube({ version: "v3", rootUrl, auth: "synthetic" })
      .videos.list({ part: ["snippet", "statistics"], id: ["first", "second"] }),
    await warehouse.jobs.query({
      projectId,
      requestBody: { query: "SELECT 1", useLegacySql: false },
    }),
    await warehouse.tabledata.insertAll({
      projectId,
      datasetId: "events",
      tableId: "log$20260101",
      requestBody: { rows: [{ insertId: "first", json: { count: 1, note: null } }] },
    }),
    await google.classroom({ version: "v1", ...options }).courses.list({ pageSize: 10 }),
    await google
      .driveactivity({ version: "v2", ...options })
      .activity.query({ requestBody: { itemName: "items/example" } }),
    await google.oauth2({ version: "v2", ...options }).userinfo.get(),
    await google
      .admin({ version: "directory_v1", ...options })
      .users.list({ customer: "my_customer", maxResults: 10 }),
    await google
      .admin({ version: "reports_v1", ...options })
      .activities.list({ userKey: "all", applicationName: "login" }),
    await google
      .admin({ version: "datatransfer_v1", ...options })
      .applications.list({ customerId: "my_customer" }),
  ];
  let failure;
  try {
    await api.events.get({ calendarId: "primary", eventId: "missing" });
  } catch (error) {
    const e = error as { response?: { status: number; data: unknown } };
    failure = { status: e.response?.status, data: e.response?.data };
  }
  const events = new calendar_v3.Resource$Events(api.context);
  google.options({ params: { quotaUser: "global", maxResults: 9 } });
  const callback = await new Promise((resolve, reject) => {
    const returned = events.list(
      { calendarId: "primary", maxResults: 0 },
      { params: { fields: "items(id)", maxResults: 2 } },
      (error, response) => {
        if (error) reject(error);
        else resolve({ data: response?.data, status: response?.status });
      },
    );
    if (returned !== undefined) reject(new Error("Unexpected callback return"));
  });
  google.options();
  const callbackFailure = await new Promise((resolve, reject) => {
    events.get({ calendarId: "primary", eventId: "missing" }, (error, response) => {
      if (!error || response) reject(new Error("Expected only a callback error"));
      else resolve((error as { response?: { status: number } }).response?.status);
    });
  });
  const empty = google.calendar({ version: "v3", rootUrl, auth: new google.auth.OAuth2() });
  const authFailure = await empty.colors.get().then(
    () => false,
    (error: unknown) => error instanceof Error && !("response" in error),
  );
  return {
    callback,
    callbackFailure,
    authFailure,
    account: await serviceAccount("app@example.org", "synthetic"),
    results: results.map(({ data, status, headers }) => ({
      data,
      status,
      test:
        typeof headers.get === "function"
          ? (headers as unknown as Headers).get("x-test")
          : Reflect.get(headers, "x-test"),
    })),
    failure,
  };
}
