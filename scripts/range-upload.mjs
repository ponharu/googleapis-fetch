import assert from "node:assert/strict";
import { build } from "esbuild";
import { Miniflare } from "miniflare";
import { resumeUpload } from "../packages/drive/dist/helpers.js";

await checkWorker();
await measure();

async function checkWorker() {
  const result = await build({
    entryPoints: ["fixtures/range-upload.mjs"],
    write: false,
    bundle: true,
    platform: "browser",
    target: "es2022",
    format: "esm",
  });
  const mf = new Miniflare({
    modules: true,
    script: result.outputFiles[0].text,
    compatibilityDate: "2026-06-01",
    r2Buckets: ["FILES"],
  });
  const first = ["bytes 2-262145/262149", 262144, 42, 0];
  try {
    const run = async (path) => (await mf.dispatchFetch("https://example.org/" + path)).json();
    assert.deepEqual(await run("ok"), {
      writes: [first, ["bytes 262146-262148/262149", 3, 0, 77]],
    });
    for (const path of ["replace", "rewrite"]) {
      assert.deepEqual(await run(path), { writes: [first], error: "R2 object missing or changed" });
    }
  } finally {
    await mf.dispose();
  }
}

async function measure() {
  const chunkSize = 1024 ** 2;
  const size = 1024 ** 3 + 17;
  let buffered = 0;
  let peak = 0;
  let offset = 0;
  const source = {
    size,
    version: "synthetic",
    async read(start, end) {
      assert.equal(start, offset);
      assert.equal(end, Math.min(start + chunkSize, size));
      const bytes = new ArrayBuffer(end - start);
      buffered += bytes.byteLength;
      peak = Math.max(peak, buffered);
      return { bytes, version: "synthetic" };
    },
  };
  await resumeUpload("session", source, {
    chunkSize,
    async fetch(_, { body }) {
      if (!body) return new Response(null, { status: 308 });
      offset += body.byteLength;
      buffered -= body.byteLength;
      if (offset === size) return Response.json({ id: "done" });
      return new Response(null, { status: 308, headers: { Range: "bytes=0-" + (offset - 1) } });
    },
  });
  assert.equal(offset, size);
  assert.equal(buffered, 0);
  assert.equal(peak, chunkSize);
  console.log({ size, chunkSize, peak });
}
