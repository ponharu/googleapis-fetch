import assert from "node:assert/strict";
import { build } from "esbuild";
import { Miniflare, Response } from "miniflare";

export async function checkWorkerAuth() {
  const result = await build({
    entryPoints: ["fixtures/worker-auth.mjs"],
    write: false,
    bundle: true,
    platform: "browser",
    target: "es2022",
    format: "esm",
  });
  for (const operation of ["token", "keys"]) {
    for (const keepAlive of [false, true])
      await check(result.outputFiles[0].text, operation, keepAlive);
  }
}

async function check(script, operation, keepAlive) {
  let attempts = 0;
  const joined = deferred();
  const started = deferred();
  const release = deferred();
  const mf = new Miniflare({
    modules: true,
    script,
    compatibilityDate: "2026-06-01",
    compatibilityFlags: [],
    async outboundService(request) {
      if (request.url === "https://example.org/hold") {
        await joined.promise;
        return new Response(null);
      }
      if (request.url === "https://example.org/join") {
        joined.resolve();
        return new Response(null);
      }
      assert.equal(
        request.url,
        operation === "token"
          ? "https://oauth2.googleapis.com/token"
          : "https://www.googleapis.com/oauth2/v3/certs",
      );
      if (++attempts === 1) {
        started.resolve();
        await release.promise;
      }
      return operation === "token"
        ? Response.json({ access_token: "synthetic", expires_in: 3600 })
        : Response.json({ keys: [] }, { headers: { "cache-control": "max-age=300" } });
    },
  });
  const run = async (phase) =>
    (await mf.dispatchFetch("https://example.org/" + operation + "/" + phase)).text();
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error("Worker auth rendezvous stalled: " + operation)), 10000);
  });
  try {
    if (operation === "token" && !keepAlive)
      assert.equal(
        await (await mf.dispatchFetch("https://example.org/handler")).text(),
        "Bearer worker-1",
      );
    const owner = run(keepAlive ? "kept-alive" : "owner");
    await Promise.race([
      deadline,
      started.promise,
      owner.then(() => {
        throw Error("Missing initial fetch");
      }),
    ]);
    const waiter = run("waiter");
    assert.equal(await Promise.race([owner, deadline]), "ended");
    const expected = operation === "token" ? "ok" : "Invalid Google ID token";
    if (keepAlive) release.resolve();
    assert.equal(await waiter, keepAlive ? expected : "TimeoutError", operation);
    assert.equal(attempts, 1);
    assert.equal(await run("later"), expected);
    assert.equal(await run("cached"), expected);
    assert.equal(attempts, keepAlive ? 1 : 2);
  } finally {
    clearTimeout(timer);
    joined.resolve();
    release.resolve();
    await mf.dispose();
  }
}

function deferred() {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
