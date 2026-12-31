import { checkServiceAccountReuse } from "./worker-service-account.mjs";
import { checkWorkerReads } from "./worker-reads.mjs";
import { checkWorkerAuth } from "./worker-auth.mjs";
import { build } from "esbuild";
import { strict as assert } from "node:assert";
import { Miniflare, Response } from "miniflare";
import { execFileSync } from "node:child_process";
import { gzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
const runtime = process.argv[2] ?? "workers";
if (runtime === "workers") {
  await checkWorkerAuth();
  await checkWorkerReads();
  await checkServiceAccountReuse();
  const result = await build({
    entryPoints: ["fixtures/runtime.mjs"],
    write: false,
    bundle: true,
    platform: "browser",
    target: "es2022",
    format: "esm",
    minify: true,
  });
  const requests = [];
  const mf = new Miniflare({
    modules: true,
    script: result.outputFiles[0].text,
    compatibilityDate: "2026-06-01",
    compatibilityFlags: [],
    async outboundService(request) {
      requests.push(request.url);
      if (request.url === "https://www.googleapis.com/oauth2/v3/certs") {
        assert.equal(request.method, "GET");
        return Response.redirect("https://example.org/redirect", 307);
      }
      if (new URL(request.url).hostname === "youtube.googleapis.com") {
        assert.equal(request.method, "GET");
        return Response.json({ items: [{ snippet: { title: "Example" } }] });
      }
      assert.equal(request.method, "POST");
      const code = new URLSearchParams(await request.text()).get("code");
      if (code === "redirect") return Response.redirect("https://example.org/redirect", 307);
      assert.equal(code, "success");
      return Response.json({ access_token: "synthetic" });
    },
  });
  try {
    const response = await mf.dispatchFetch("https://example.org/");
    if (!response.ok) throw Error(await response.text());
    assert.equal(await response.text(), "ok");
    assert.deepEqual(requests, [
      ...Array(2).fill("https://oauth2.googleapis.com/token"),
      "https://www.googleapis.com/oauth2/v3/certs",
      "https://youtube.googleapis.com/youtube/v3/videos?part=snippet&id=sample&key=synthetic",
    ]);
  } finally {
    await mf.dispose();
  }
} else if (runtime === "bundle") {
  for (const name of ["calendar", "googleapis-fetch"]) {
    const entry = "packages/" + name + "/dist/index.js";
    const out = await build({
      entryPoints: [entry],
      metafile: true,
      write: false,
      platform: "browser",
      bundle: true,
      minify: true,
      format: "esm",
      target: "es2022",
    });
    const size = gzipSync(out.outputFiles[0].contents).length;
    console.log(name, size, "gzip bytes");
    assert.ok(size < (name === "calendar" ? 30 : 100) * 1024);
    for (const file of Object.keys(out.metafile.inputs))
      assert.doesNotMatch(
        readFileSync(file, "utf8"),
        /\b(?:require\(|import\s*\(|node:|paginate\()/,
      );
  }
} else if (["bun", "deno", "node"].includes(runtime)) {
  const code = 'import {check} from "./fixtures/runtime.mjs"; await check()';
  execFileSync(
    runtime,
    runtime === "deno"
      ? ["eval", "--no-config", "--node-modules-dir=manual", code]
      : ["--input-type=module", "-e", code],
    { stdio: "inherit" },
  );
} else throw Error("Unknown runtime");
console.log(runtime + " passed");
