import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { google as reference } from "googleapis";
import { google as candidate } from "../packages/googleapis-fetch/dist/index.js";

let calls = 0;
const server = createServer(async (request, response) => {
  const url = new URL(request.url, "http://localhost");
  if (url.pathname.endsWith("/redirect/events")) {
    response.writeHead(302, { location: "/final" });
    response.end();
    return;
  }
  if (url.pathname.endsWith("/missing/events")) {
    response.writeHead(404, { "content-type": "application/json" });
    response.end('{"error":{"message":"missing"}}');
    return;
  }
  if (request.headers["x-hang"]) {
    setTimeout(() => response.end("{}"), 1000).unref();
    return;
  }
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
      bearer: request.headers.authorization === "Bearer synthetic",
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
  assert.deepEqual(await responseMetadata(candidate), await responseMetadata(reference));
  const expected = await exercise(reference);
  assert.deepEqual(
    expected.slice(2, 5).map(({ mediaType }) => mediaType),
    ["text/plain", "text/csv", "text/html"],
  );
  assert.deepEqual(await exercise(candidate), expected);
  for (const google of [reference, candidate]) {
    await compareRetries(google);
    await compareTransport(google);
  }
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
  const eventsClient = google.calendar({
    version: "v3",
    params: {
      requestBody: {
        start: { date: "2026-01-01" },
        end: { date: "2026-01-02" },
        attendees: [{ email: "guest@example.org" }],
      },
    },
  });
  const inserted = await eventsClient.events.insert(
    {
      calendarId: "primary",
      requestBody: runInNewContext('({ summary: "Meeting", attendees: [{ optional: true }] })'),
    },
    { rootUrl },
  );
  results.push(inserted.data);
  const youtube = google.youtube({ version: "v3", params: { part: ["id", "status"] } });
  const videos = await youtube.videos.list({ part: ["snippet"] }, { rootUrl });
  results.push(videos.data);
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

async function compareTransport(google) {
  const rootUrl = "http://127.0.0.1:" + server.address().port + "/";
  const selected = [];
  const transport = (scope) => (url, init) => {
    selected.push(scope);
    assert.equal(new URL(url).origin, new URL(rootUrl).origin);
    return fetch(url, { ...init, redirect: "error" });
  };
  for (const authenticated of [false, true]) {
    const auth = authenticated ? new google.auth.OAuth2() : undefined;
    auth?.setCredentials({ access_token: "synthetic" });
    google.options({ rootUrl, auth, fetchImplementation: transport("global") });
    const service = google.drive({ version: "v3", fetchImplementation: transport("service") });
    for (const [scope, drive, options] of [
      ["global", google.drive("v3"), {}],
      ["service", service, {}],
      ["request", service, { fetchImplementation: transport("request") }],
    ]) {
      const result = await drive.files.list({}, options);
      assert.equal(result.data.bearer, authenticated);
      assert.equal(result.data.path, "/drive/v3/files");
      assert.deepEqual(selected.splice(0), [scope]);
    }
    const seen = [];
    const variable = {
      cache: "no-store",
      fetchImplementation(url, init) {
        seen.push(init.cache);
        return transport("variable")(url, init);
      },
    };
    await service.files.list({}, variable);
    assert.deepEqual(seen, [google === reference ? "no-store" : undefined]);
    assert.deepEqual(selected.splice(0), ["variable"]);
    calls = 0;
    await service.files.list(
      {},
      { headers: { "x-check-retries": "1" }, retryConfig: { retry: 1, retryDelay: 1 } },
    );
    assert.deepEqual(selected.splice(0), ["service", "service"]);
    for (const cancel of [true, false]) {
      const controller = new AbortController();
      let observed;
      const pending = service.files.list(
        {},
        {
          retry: false,
          ...(cancel ? { signal: controller.signal } : { timeout: 30 }),
          fetchImplementation: (url, init) => {
            observed = init.signal;
            if (cancel) controller.abort();
            return transport("interrupted")(url, init);
          },
          headers: { "x-hang": "1" },
        },
      );
      await assert.rejects(pending);
      assert.equal(observed?.aborted, true);
      assert.deepEqual(selected.splice(0), ["interrupted"]);
    }
  }
  google.options({});
}

async function responseMetadata(google) {
  const rootUrl = "http://127.0.0.1:" + server.address().port + "/";
  const events = google.calendar("v3").events;
  const results = [];
  for (const [calendarId, status, options] of [
    ["primary", 200, {}],
    ["primary", 304, { headers: { "If-None-Match": '"sample"' } }],
    ["redirect", 200, {}],
    ["missing", 404, { validateStatus: (code) => code === 404 }],
    ["missing", 404, {}],
  ]) {
    const params = { calendarId };
    const settings = { rootUrl, fetchImplementation: fetch, ...options };
    const failure = status === 404 && !options.validateStatus;
    const result = await events.list(params, settings).catch((error) => {
      if (!failure) throw error;
      return error.response;
    });
    assert.equal(result.status, status);
    assert.equal(result.ok, status === 200);
    assert.equal(result.redirected, calendarId === "redirect");
    const callback = await new Promise((resolve, reject) => {
      events.list(params, settings, (error, response) => {
        if (!!error !== failure) reject(error ?? Error("Expected HTTP failure"));
        else resolve(error?.response ?? response);
      });
    });
    assert.deepEqual(metadata(callback), metadata(result));
    results.push(metadata(result));
  }
  return results;

  function metadata({ ok, url, redirected, type }) {
    return { ok, url, redirected, type };
  }
}
