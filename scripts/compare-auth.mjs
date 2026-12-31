import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { google as official } from "googleapis";
import { google as candidate } from "../packages/googleapis-fetch/dist/index.js";

const reference = await authenticatedFiles(official);
assert.deepEqual(reference, {
  sameOptions: true,
  authorization: "Bearer current",
  trace: "keep",
  quotaProject: "billing",
  requestAuthorization: "Bearer current",
  files: [{ id: "example" }],
});
assert.deepEqual(await authenticatedFiles(candidate), reference);

const server = createServer(async (request, response) => {
  request.resume();
  const token = request.url === "/token";
  const renewed = request.headers.authorization === "Bearer renewed";
  calls.push([
    token ? "refresh" : renewed ? "new" : "initial",
    request.headers["x-goog-user-project"],
  ]);
  response.writeHead(token || renewed ? 200 : status, { "content-type": "application/json" });
  response.end(
    JSON.stringify(token ? { access_token: "renewed", expires_in: 3600 } : { items: [] }),
  );
});
let status;
const calls = [];
server.listen(0, "127.0.0.1");
await once(server, "listening");
const rootUrl = "http://127.0.0.1:" + server.address().port + "/";
try {
  const handlers = await exerciseHandler(official);
  assert.deepEqual(handlers, {
    sequential: 1,
    concurrent: 20,
    token: "renewed",
    authorization: "Bearer provided",
  });
  // Both reads preserve the refresh grant here, even though Google prefers the handler for headers.
  assert.deepEqual(await exerciseHandler(candidate), {
    ...handlers,
    authorization: "Bearer renewed",
  });
  calls.length = 0;
  for (status of [401, 403]) {
    for (const mode of ["missing-expiry", "known-expiry", "accepted"]) {
      const reference = await exercise(official, mode);
      assert.deepEqual(
        reference.calls,
        mode === "missing-expiry"
          ? [
              ["initial", "billing"],
              ["refresh", undefined],
              ["new", "billing"],
            ]
          : [["initial", "billing"]],
      );
      assert.equal(reference.resolved, mode !== "known-expiry");
      assert.deepEqual(await exercise(candidate, mode), reference);
    }
  }
  console.log("OAuth recovery, status validation and token expiry match across six reads.");
} finally {
  server.close();
  server.closeAllConnections();
}

async function exerciseHandler(google) {
  const tokenUrl = rootUrl + "token";
  const client = new google.auth.OAuth2(
    google === official
      ? { endpoints: { oauth2TokenUrl: tokenUrl } }
      : { fetch: (_, init) => fetch(tokenUrl, init) },
  );
  let count = 0;
  client.refreshHandler = async () => {
    count++;
    return { access_token: "provided", expiry_date: Date.now() + 3600000 };
  };
  client.setCredentials({ access_token: "old", expiry_date: Date.now() + 1000 });
  assert.equal((await client.getAccessToken()).token, "provided");
  assert.equal((await client.getRequestHeaders()).get("authorization"), "Bearer provided");
  const sequential = count;
  client.setCredentials({});
  count = 0;
  await Promise.all(Array.from({ length: 20 }, () => client.getAccessToken()));
  const concurrent = count;
  client.setCredentials({ refresh_token: "synthetic" });
  const { token } = await client.getAccessToken();
  client.setCredentials({ refresh_token: "synthetic" });
  const authorization = (await client.getRequestHeaders()).get("authorization");
  if (google === candidate) assert.equal(client.credentials.refresh_token, "synthetic");
  return { sequential, concurrent, token, authorization };
}

async function exercise(google, mode) {
  const tokenUrl = rootUrl + "token";
  const auth =
    google === official
      ? new google.auth.OAuth2({
          clientId: "example",
          quotaProjectId: "billing",
          endpoints: { oauth2TokenUrl: tokenUrl },
        })
      : new google.auth.OAuth2({
          clientId: "example",
          quotaProjectId: "billing",
          fetch: (_, init) => fetch(tokenUrl, init),
        });
  auth.setCredentials({
    access_token: "initial",
    refresh_token: "synthetic",
    ...(mode === "known-expiry" ? { expiry_date: Date.now() + 3600000 } : {}),
  });
  const drive = google.drive({ version: "v3", auth, rootUrl });
  const options =
    mode === "accepted"
      ? { retry: false, validateStatus: (code) => code === status }
      : { retry: false };
  try {
    const result = await drive.files.list({}, options);
    return { status: result.status, data: result.data, resolved: true, calls: calls.splice(0) };
  } catch (error) {
    if (!error.response) throw error;
    return {
      status: error.response.status,
      data: error.response.data,
      resolved: false,
      calls: calls.splice(0),
    };
  }
}

async function authenticatedFiles(google) {
  let requestAuthorization;
  const transport = async (_, options) => {
    requestAuthorization = new Headers(options.headers).get("authorization");
    return Response.json({ files: [{ id: "example" }] });
  };
  const authClient = new google.auth.OAuth2(
    google === official
      ? { quotaProjectId: "billing", transporterOptions: { fetchImplementation: transport } }
      : { quotaProjectId: "billing", fetch: transport },
  );
  authClient.setCredentials({ access_token: "current" });
  const auth = new google.auth.GoogleAuth({ authClient });
  const url = new URL("https://www.googleapis.com/drive/v3/files");
  const options = {
    url,
    headers: { Authorization: "stale", "X-Goog-User-Project": "stale", trace: "keep" },
  };
  const result = await auth.authorizeRequest(options);
  const { data } = await auth.request({ url });
  return {
    sameOptions: result === options,
    authorization: result.headers.get("authorization"),
    quotaProject: result.headers.get("x-goog-user-project"),
    trace: result.headers.get("trace"),
    requestAuthorization,
    files: data.files,
  };
}
