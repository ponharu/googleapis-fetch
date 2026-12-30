import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { google as reference } from "googleapis";
import { google as candidate } from "../packages/googleapis-fetch/dist/index.js";

let calls = 0;
const server = createServer(async (request, response) => {
  const url = new URL(request.url, "http://localhost");
  if (request.headers["x-check-retries"]) {
    request.resume();
    response.writeHead(++calls === 1 ? 503 : 200, { "content-type": "application/json" });
    response.end("{}");
    return;
  }
  if (request.headers["if-none-match"] === '"sample"') {
    response.writeHead(304, { etag: '"sample"' });
    response.end();
    return;
  }
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = Buffer.concat(chunks).toString();
  const type = request.headers["content-type"];
  const multipart = url.searchParams.get("uploadType") === "multipart";
  const media = multipart
    ? body.match(/\r\ncontent-type: (?!application\/json)([^\r\n]+)\r\n\r\n([^\r\n]*)\r\n--/i)
    : null;
  response.setHeader("Content-Type", "application/json");
  response.end(
    JSON.stringify({
      path: url.pathname,
      query: [...url.searchParams].sort(([a], [b]) => a.localeCompare(b)),
      ifMatch: request.headers["if-match"],
      optional: request.headers["x-optional"],
      contentType: type?.split(";")[0],
      mediaType: media?.[1],
      body: multipart ? media?.[2] : body,
    }),
  );
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
try {
  const expected = await exercise(reference);
  assert.deepEqual(
    expected.slice(2, 5).map(({ mediaType }) => mediaType),
    ["text/plain", "text/csv", "text/html"],
  );
  assert.deepEqual(await exercise(candidate), expected);
  for (const google of [reference, candidate]) await compareRetries(google);
  console.log("Core parameter, header, API key and upload comparisons passed.");
} finally {
  server.close();
  server.closeAllConnections();
}

async function exercise(google) {
  const rootUrl = "http://127.0.0.1:" + server.address().port + "/";
  const drive = google.drive({ version: "v3", auth: "default", params: { fields: "id" } });
  const results = [];
  const list = await drive.files.list(
    {
      headers: { "If-Match": "input", "X-Optional": undefined },
      key: "caller",
      fields: undefined,
      pageSize: 0,
      prettyPrint: false,
    },
    { rootUrl, headers: { "If-Match": "option" } },
  );
  results.push(list.data);
  for (const [requestBody, mimeType] of [
    [undefined, undefined],
    [{ name: "test" }, undefined],
    [{ mimeType: "text/csv" }, undefined],
    [{ mimeType: "text/csv" }, "text/html"],
  ]) {
    const created = await drive.files.create(
      { requestBody, media: { body: "sample", mimeType } },
      { rootUrl },
    );
    results.push(created.data);
  }
  google.options({ auth: "inherited" });
  const calendar = google.calendar({ version: "v3", auth: undefined });
  const events = await calendar.events.list(
    { calendarId: "primary", timeMin: new Date(0) },
    { rootUrl },
  );
  assert.deepEqual(events.data.query, [
    ["key", "inherited"],
    ["timeMin", "1970-01-01T00:00:00.000Z"],
  ]);
  results.push(events.data);
  const cached = await calendar.events.list(
    { calendarId: "primary" },
    { rootUrl, headers: { "If-None-Match": '"sample"' } },
  );
  assert.equal(cached.status, 304);
  results.push([cached.status, cached.data, cached.headers.get("etag")]);
  return results;
}

async function compareRetries(google) {
  const rootUrl = "http://127.0.0.1:" + server.address().port + "/";
  for (const [retryConfig, expected] of [
    [{ retry: 0 }, 1],
    [{ httpMethodsToRetry: [] }, 1],
    [{ httpMethodsToRetry: ["PUT"] }, 1],
    [{ httpMethodsToRetry: ["GET"] }, 2],
  ]) {
    calls = 0;
    const drive = google.drive({ version: "v3", rootUrl, retryConfig });
    const status = await drive.files
      .list({}, { headers: { "x-check-retries": "1" }, retryConfig: { retryDelay: 1 } })
      .then(
        (r) => r.status,
        (e) => e.response?.status,
      );
    assert.equal(calls, expected);
    assert.equal(status, expected === 1 ? 503 : 200);
  }
}
