import { createServer } from "node:http";
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { mkdirSync, copyFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";
import { once } from "node:events";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(".cache/compare");
const snapshots = [];
const server = createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const url = new URL(req.url, "http://localhost");
  const body = Buffer.concat(chunks).toString();
  snapshots.push({
    method: req.method,
    path: decodeURI(url.pathname),
    query: [...url.searchParams].sort(([a], [b]) => a.localeCompare(b)),
    bearer: req.headers.authorization === "Bearer synthetic",
    body: body ? JSON.parse(body) : null,
  });
  const missing = url.pathname.endsWith("/missing");
  res.writeHead(missing ? 404 : 200, { "content-type": "application/json", "x-test": "retained" });
  res.end(
    JSON.stringify(
      missing
        ? { error: { code: 404, message: "absent" } }
        : { extra: { retained: true }, items: [] },
    ),
  );
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
try {
  const reference = await run("reference", {});
  const actual = await run("candidate", {
    googleapis: "packages/googleapis-fetch",
    "@googleapis/calendar": "packages/calendar",
  });
  assert.equal(reference.requests.length, 23);
  assert.equal(actual.payload.authFailure, true);
  assert.equal(actual.payload.callbackFailure, 404);
  assert.equal(actual.payload.callback.status, 200);
  assert.equal(actual.requests.at(-2).bearer, true);
  assert.deepEqual(Object.fromEntries(actual.requests.at(-2).query), {
    fields: "items(id)",
    maxResults: "0",
    prettyPrint: "false",
    quotaUser: "global",
  });
  const query = Object.fromEntries(actual.requests[0].query);
  assert.equal(query.fields, "items(id)");
  assert.equal(query.maxResults, "3");
  assert.equal(query.prettyPrint, "false");
  assert.equal(actual.payload.failure.status, 404);
  assert.deepEqual(actual, reference);
  console.log(
    "Shared consumer passed for 16 services and 18 versions, standalone Calendar, callbacks, authentication and HTTP failures.",
  );
} finally {
  server.close();
  server.closeAllConnections();
}
async function run(name, aliases) {
  const dir = resolve(root, name);
  mkdirSync(dir, { recursive: true });
  const files = ["consumer.ts", "types.ts", "migration.ts"];
  for (const file of files) copyFileSync("fixtures/" + file, dir + "/" + file);
  const paths = Object.fromEntries(
    Object.entries(aliases).map(([key, path]) => [key, [resolve(path)]]),
  );
  writeFileSync(
    dir + "/tsconfig.json",
    JSON.stringify({
      compilerOptions: {
        strict: true,
        target: "ES2022",
        module: "ESNext",
        moduleResolution: "bundler",
        noEmit: true,
        skipLibCheck: true,
        paths,
      },
      files,
    }),
  );
  execFileSync("node_modules/.bin/tsc", ["-p", dir], { stdio: "inherit" });
  const outfile = dir + "/run.mjs";
  await build({
    entryPoints: [dir + "/consumer.ts"],
    bundle: true,
    platform: "node",
    format: "esm",
    outfile,
    packages: "external",
    alias: Object.fromEntries(
      Object.entries(aliases).map(([k, v]) => [k, resolve(v + "/dist/index.js")]),
    ),
  });
  const { exercise } = await import(pathToFileURL(outfile));
  const payload = await exercise("http://127.0.0.1:" + server.address().port + "/");
  return { requests: snapshots.splice(0), payload };
}
