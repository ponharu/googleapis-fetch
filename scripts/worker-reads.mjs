import { strict as assert } from "node:assert";
import { once } from "node:events";
import { createServer } from "node:http";
import { build } from "esbuild";
import { Miniflare } from "miniflare";

// Exercise native workerd fetch. A synthetic TypeError hides the error type on disconnect.
export async function checkWorkerReads() {
  const result = await build({
    entryPoints: ["fixtures/worker-reads.mjs"],
    write: false,
    platform: "browser",
    format: "esm",
    target: "es2022",
    bundle: true,
  });
  let calls = 0;
  let phase;
  const server = createServer((request, response) => {
    request.resume();
    if (++calls === 1) {
      if (phase === "headers") return request.socket.destroy();
      response.writeHead(200, { "content-type": "application/json", "content-length": 100 });
      response.write('{"files":');
      setTimeout(() => response.destroy(), 30);
      return;
    }
    response.writeHead(200, { "content-type": "application/json" });
    response.end('{"files":[]}');
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const mf = new Miniflare({
    modules: true,
    script: result.outputFiles[0].text,
    compatibilityDate: "2026-06-01",
    bindings: { ROOT: "http://127.0.0.1:" + server.address().port + "/" },
  });
  try {
    const cancellation = await mf.dispatchFetch("https://example.org/cancel-stream");
    assert.deepEqual(await cancellation.json(), {
      message: "consumer stopped",
      cancelled: true,
      locked: false,
    });
    for (phase of ["headers", "body"]) {
      for (const suffix of ["", "?wrapped"])
        for (const retry of [false, true]) {
          calls = 0;
          const response = await mf.dispatchFetch(
            "https://example.org/" + (retry ? "retry" : "once") + suffix,
          );
          assert.deepEqual(
            await response.json(),
            retry ? { files: [] } : { name: "Error", retryable: true },
            phase + suffix,
          );
          assert.equal(calls, retry ? 2 : 1);
        }
    }
  } finally {
    server.close();
    server.closeAllConnections();
    await mf.dispose();
  }
}
