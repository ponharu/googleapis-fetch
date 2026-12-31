import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import manifest from "googleapis/package.json" with { type: "json" };
import { google as official } from "googleapis";
import { google as candidate } from "../packages/googleapis-fetch/dist/index.js";

const rows = [];
const operations = {
  GET: (events) => events.list({ calendarId: "primary" }),
  POST: (events) => events.insert({ calendarId: "primary", requestBody: { summary: "sample" } }),
  PUT: (events) =>
    events.update({ calendarId: "primary", eventId: "sample", requestBody: { summary: "sample" } }),
  DELETE: (events) => events.delete({ calendarId: "primary", eventId: "sample" }),
};
for (const status of [503, 401, 403]) {
  for (const method of Object.keys(operations)) await compare(method, status);
}
for (const status of [408, 429, 501, 400, 404, 200, 304]) await compare("GET", status);
await compare("DELETE", 204);

for (const sdk of [official, candidate]) {
  await checkPolicy(sdk, [418, 200], { statusCodesToRetry: [[418, 420]] });
  await checkPolicy(sdk, [503], { statusCodesToRetry: [] });
  await checkPolicy(sdk, [0], { noResponseRetries: 0 });
  await checkPolicy(sdk, [503, 0], { noResponseRetries: 1 });
}

console.log(rows.map((row) => "| " + row.join(" | ") + " |").join("\n"));
const guide = readFileSync(new URL("../docs/failures.md", import.meta.url), "utf8");
assert.ok(guide.includes("`googleapis` " + manifest.version), "Update the comparison version");
const expected = guide
  .split("\n")
  .filter((line) => /^\|\s*(GET|POST|PUT|DELETE)\s*\|/.test(line))
  .map((line) =>
    line
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim()),
  );
assert.deepEqual(rows, expected);

async function compare(method, status) {
  rows.push([
    method,
    String(status),
    await exercise(official, method, status),
    await exercise(candidate, method, status),
  ]);
}

async function exercise(google, method, status) {
  const oauth = status === 401 || status === 403;
  const calls = [];
  const server = createServer((request, response) => {
    request.resume();
    response.setHeader("content-type", "application/json");
    if (request.url === "/token") {
      calls.push("refresh");
      response.end(JSON.stringify({ access_token: "renewed", expires_in: 3600 }));
      return;
    }
    if (oauth && !calls.length) assert.equal(request.headers.authorization, "Bearer initial");
    const renewed = request.headers.authorization === "Bearer renewed";
    const retry = oauth ? renewed : calls.length > 0;
    response.statusCode = retry ? 200 : status;
    assert.equal(request.method, method);
    calls.push(String(response.statusCode));
    if (status === 400)
      response.end(
        JSON.stringify({ error: "invalid_grant", error_description: "Example description" }),
      );
    else if (response.statusCode < 400 && !retry) response.end();
    else response.end(JSON.stringify(retry ? { id: "ok" } : { error: { message: "test" } }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const rootUrl = "http://127.0.0.1:" + server.address().port + "/";
    const auth = oauth ? credentials(google, rootUrl + "token") : undefined;
    const { events } = google.calendar({ version: "v3", rootUrl, auth });
    try {
      const { status: code, data } = await operations[method](events);
      assert.equal(String(code), calls.at(-1));
      if (calls.length > 1) assert.deepEqual(data, { id: "ok" });
      calls.push(calls.length > 1 ? "success" : "data: `" + JSON.stringify(data) + "`");
    } catch (error) {
      if (!error.response) throw error;
      assert.equal(String(error.response.status), calls.at(-1));
      if (status === 400) assert.equal(error.message, "invalid_grant");
      calls.push("error");
    }
    return calls.join(" → ");
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

function credentials(google, tokenUrl) {
  const auth =
    google === official
      ? new google.auth.OAuth2({ clientId: "example", endpoints: { oauth2TokenUrl: tokenUrl } })
      : new google.auth.OAuth2({ clientId: "example", fetch: (_, init) => fetch(tokenUrl, init) });
  auth.setCredentials({ access_token: "initial", refresh_token: "synthetic" });
  return auth;
}

async function checkPolicy(sdk, sequence, policy) {
  // Zero represents a connection closed before any headers arrive.
  let attempts = 0;
  const server = createServer((req, res) => {
    req.resume();
    const status = sequence[attempts++] ?? 400;
    if (status === 0) return req.socket.destroy();
    res.writeHead(status, { "content-type": "application/json", connection: "close" });
    res.end("{}");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const rootUrl = "http://127.0.0.1:" + server.address().port + "/";
    const { events } = sdk.calendar({ version: "v3", rootUrl });
    const result = await events
      .list({ calendarId: "primary" }, { retryConfig: { retry: 2, retryDelay: 0, ...policy } })
      .then(
        (response) => response.status,
        (error) => error.response?.status ?? 0,
      );
    assert.equal(result, sequence.at(-1));
    assert.equal(attempts, sequence.length);
  } finally {
    server.close();
    server.closeAllConnections();
  }
}
