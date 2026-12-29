import { test, expect } from "vitest";
import { drive } from "../src/index.js";
import { recordRequests } from "../../../test/record-requests.js";
test("select file metadata, upload media and page through changes", async () => {
  const { fetch, calls } = recordRequests({ name: "Notes" });
  const api = drive({ version: "v3", fetch });
  const file = await api.files.get({ fileId: "a", fields: "name,id" });
  expect(file.data.name).toBe("Notes");
  expect(calls[0].url.searchParams.get("fields")).toBe("name,id");
  await api.files.create({ media: { mimeType: "text/plain", body: "notes" } });
  expect(calls[1].url.pathname).toBe("/upload/drive/v3/files");
  expect(calls[1].body).toBe("notes");
  await api.changes.list({ pageToken: "next" });
  expect(calls[2].url.href).toBe("https://www.googleapis.com/drive/v3/changes?pageToken=next");
});
