import { google } from "../packages/googleapis-fetch/dist/index.js";
export async function check() {
  let timer;
  try {
    await Promise.race([
      Promise.all([checkSharedRefresh(), checkBufferedRead()]),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error("Request checks stalled")), 5000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
  const auth = await signedClient();
  let calls = 0;
  const client = google.calendar({
    version: "v3",
    auth,
    fetch: async (url, init) => {
      if (
        init.headers.get("authorization") !== "Bearer synthetic" ||
        !url.pathname.endsWith("/primary/events")
      )
        throw Error("Invalid request");
      calls++;
      return Response.json({ items: [{ id: "one" }] });
    },
  });
  const { data } = await client.events.list({ calendarId: "primary" }, { timeout: 5000 });
  if (calls !== 1 || data.items?.[0]?.id !== "one") throw Error("Unexpected events response");
  return "ok";
}
export default {
  async fetch() {
    await checkTokenExchange();
    await checkKeyRedirect();
    await checkMultipart();
    await checkBigQuery();
    await checkYouTube();
    return new Response(await check());
  },
};

async function checkYouTube() {
  const api = google.youtube({ version: "v3", auth: "synthetic" });
  const { data } = await api.videos.list({ part: ["snippet"], id: ["sample"] });
  if (data.items?.[0]?.snippet?.title !== "Example") throw Error("Unexpected YouTube result");
}

async function checkBigQuery() {
  const api = google.bigquery({
    version: "v2",
    fetch: async (url, init) => {
      const request = new Request(url, init);
      if (
        request.url !== "https://bigquery.googleapis.com/bigquery/v2/projects/sample/queries" ||
        request.method !== "POST" ||
        (await request.json()).query !== "SELECT 1"
      )
        throw Error("Unexpected BigQuery request");
      return Response.json({ rows: [{ f: [{ v: "1" }] }] });
    },
  });
  const { data } = await api.jobs.query({
    projectId: "sample",
    requestBody: { query: "SELECT 1", useLegacySql: false },
  });
  if (data.rows[0].f[0].v !== "1") throw Error("Unexpected BigQuery result");
}

async function checkTokenExchange() {
  const client = new google.auth.OAuth2("fixture");
  const { tokens } = await client.getToken("success");
  if (tokens.access_token !== "synthetic") throw Error("Unexpected token");
  try {
    await client.getToken("redirect");
  } catch (error) {
    if (error.name === "OAuth2Error" && error.status === 307) return;
    throw error;
  }
  throw Error("Accepted a token endpoint redirect");
}

async function checkKeyRedirect() {
  const client = new google.auth.OAuth2("fixture");
  const header = btoa(JSON.stringify({ alg: "RS256", kid: "fixture" })).replace(/=+$/, "");
  try {
    await client.verifyIdToken({ idToken: header + ".e30.AA" });
  } catch (error) {
    if (error.message === "Unable to fetch Google signing keys") return;
    throw error;
  }
  throw Error("Accepted a signing key redirect");
}

async function signedClient() {
  const pair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  await checkLogin(pair);
  const der = await crypto.subtle.exportKey("pkcs8", pair.privateKey);
  const key = btoa(String.fromCharCode(...new Uint8Array(der)));
  return new google.auth.JWT({
    email: "fixture@example.org",
    key,
    scopes: ["read"],
    fetch: async (url, init) => {
      const assertion = init.body.get("assertion");
      const [header, payload, sig] = assertion.split(".");
      const signature = Uint8Array.from(atob(sig.replace(/-/g, "+").replace(/_/g, "/")), (c) =>
        c.charCodeAt(0),
      );
      const valid = await crypto.subtle.verify(
        "RSASSA-PKCS1-v1_5",
        pair.publicKey,
        signature,
        new TextEncoder().encode(header + "." + payload),
      );
      if (!valid) throw Error("Invalid assertion");
      return Response.json({ access_token: "synthetic", expires_in: 3600 });
    },
  });
}

async function checkMultipart() {
  let cancelled = false;
  const progress = [];
  const drive = google.drive({
    version: "v3",
    onUploadProgress: ({ bytesRead }) => progress.push(bytesRead),
    fetch: async (url, init) => {
      const request = new Request(url, init);
      if (url.searchParams.get("fields") === "id") {
        const reader = request.body.getReader();
        await reader.read();
        const pending = reader.read();
        await reader.cancel("stop");
        await pending;
      } else {
        const text = await request.text();
        if (!text.includes('"name":"sample"') || !text.includes("\r\n\r\npayload\r\n--"))
          throw Error("Invalid multipart upload");
      }
      return Response.json({});
    },
  });
  const source = new ReadableStream({
    start(c) {
      c.enqueue(new TextEncoder().encode("pay"));
      c.enqueue(new TextEncoder().encode("load"));
      c.close();
    },
  });
  const requestBody = { name: "sample" };
  await drive.files.create({ requestBody, media: { body: source } });
  if (source.locked) throw Error("Upload source still locked");
  const pending = new ReadableStream({
    cancel() {
      cancelled = true;
    },
  });
  await drive.files.create({ fields: "id", requestBody, media: { body: pending } });
  if (progress.join() !== "3,7") throw Error("Invalid upload progress");
  if (!cancelled || pending.locked) throw Error("Upload cancellation failed");
}

async function checkSharedRefresh() {
  let refreshes = 0;
  let initial = 0;
  let replayed = 0;
  const exchange = deferred();
  const started = deferred();
  const late = deferred();
  const auth = new google.auth.OAuth2({
    fetch: async () => {
      refreshes++;
      started.resolve();
      await exchange.promise;
      return Response.json({ access_token: "renewed", expires_in: 3600 });
    },
  });
  auth.setCredentials({ access_token: "old", refresh_token: "synthetic" });
  const drive = google.drive({
    version: "v3",
    auth,
    fetch: async (url, init) => {
      if (init.headers.get("authorization") === "Bearer renewed") {
        replayed++;
        return Response.json({ files: [] });
      }
      initial++;
      if (url.searchParams.get("q") === "late") await late.promise;
      return Response.json({ error: { message: "expired" } }, { status: 401 });
    },
  });
  const controller = new AbortController();
  const cancelled = drive.files.list({}, { signal: controller.signal }).then(
    () => false,
    () => controller.signal.aborted,
  );
  const active = drive.files.list();
  const delayed = drive.files.list({ q: "late" });
  await started.promise;
  controller.abort();
  if (!(await cancelled)) throw Error("Cancelled caller did not stop");
  exchange.resolve();
  await active;
  late.resolve();
  await delayed;
  if (refreshes !== 1 || initial !== 3 || replayed !== 2)
    throw Error("Unexpected shared refresh counts");
}

function deferred() {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function checkBufferedRead() {
  let calls = 0;
  const client = google.drive({
    version: "v3",
    retryConfig: { retry: 1, retryDelay: 0 },
    fetch: async () => {
      if (++calls === 1)
        return new Response(
          new ReadableStream({
            start(controller) {
              controller.error(new TypeError("connection interrupted"));
            },
          }),
        );
      return Response.json({ files: [] });
    },
  });
  const { data } = await client.files.list();
  if (calls !== 2 || !Array.isArray(data.files)) throw Error("Buffered read did not recover");
  const controller = new AbortController();
  const cancelled = deferred();
  const pending = client.files.list(
    {},
    {
      signal: controller.signal,
      fetch: async () =>
        new Response(
          new ReadableStream({
            pull() {
              setTimeout(() => controller.abort(), 5);
            },
            cancel() {
              cancelled.resolve();
            },
          }),
        ),
    },
  );
  try {
    await pending;
  } catch (error) {
    if (error === controller.signal.reason) return cancelled.promise;
    throw error;
  }
  throw Error("Expected a cancelled read");
}

async function checkLogin(pair) {
  const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const encoder = new TextEncoder();
  const encode = (bytes) =>
    btoa(String.fromCharCode(...bytes))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace(/=+$/, "");
  const json = (data) => encode(encoder.encode(JSON.stringify(data)));
  const iat = Math.floor(Date.now() / 1000);
  const input =
    json({ alg: "RS256", kid: "fixture" }) +
    "." +
    json({ iat, exp: iat + 600, iss: "accounts.google.com", sub: "fixture", aud: "example" });
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    pair.privateKey,
    encoder.encode(input),
  );
  const client = new google.auth.OAuth2({
    clientId: "example",
    fetch: async (target, init) => {
      if (target === "https://www.googleapis.com/oauth2/v3/certs")
        return Response.json({ keys: [{ ...jwk, kid: "fixture", use: "sig", alg: "RS256" }] });
      if (init.redirect !== "manual" || init.headers.get("authorization") !== "Bearer synthetic")
        throw Error("Unexpected request");
      return Response.json({ id: "fixture" });
    },
  });
  const ticket = await client.verifyIdToken({
    idToken: input + "." + encode(new Uint8Array(signature)),
  });
  client.setCredentials({ access_token: "synthetic" });
  const result = await client.request({ url: "https://www.googleapis.com/oauth2/v2/userinfo" });
  if (ticket.getUserId() !== "fixture" || result.data.id !== "fixture")
    throw Error("Login check failed");
}
