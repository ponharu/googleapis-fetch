import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";
import { serviceConsumers } from "./service-consumers.mjs";

const packages = [
  "calendar",
  "chat",
  "docs",
  "drive",
  "forms",
  "gmail",
  "googleapis-fetch",
  "meet",
  "people",
  "sheets",
  "slides",
  "tasks",
];
const options = {
  platform: "browser",
  format: "esm",
  target: "es2022",
  bundle: true,
  minify: true,
  write: false,
};
const events = {
  items: Array.from({ length: 10 }, (_, i) => ({ id: String(i), summary: "meeting" })),
};
const body = JSON.stringify(events);
const respond = async () => new Response(body, { headers: { "content-type": "application/json" } });

if (import.meta.main) {
  const [base, head, output] = process.argv.slice(2);
  assert.ok(output, "Usage: node scripts/measure.mjs BASE HEAD OUTPUT.json");
  globalThis.fetch = async () => {
    throw new Error("Expected the injected Calendar fetch");
  };
  const directory = mkdtempSync(join(tmpdir(), "googleapis-fetch-"));
  try {
    const results = await measure({ base: resolve(base), head: resolve(head) }, directory);
    writeFileSync(output, JSON.stringify(results, null, 2) + "\n");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

async function measure(roots, directory) {
  const sizes = [];
  const tasks = [];
  for (const name of packages) {
    const row = { name };
    for (const [side, root] of Object.entries(roots)) {
      const result = await build({ ...options, entryPoints: [entry(root, name)] });
      row[side] = gzipSync(result.outputFiles[0].contents).length;
    }
    sizes.push(row);
  }
  for (const bundler of ["esbuild", "Bun"]) {
    for (const variant of ["standalone", "aggregate"]) {
      const name = `Calendar ${variant} (${bundler})`;
      const row = { name };
      const pair = [];
      for (const [side, root] of Object.entries(roots)) {
        const file = join(directory, `${tasks.length}-${side}.mjs`);
        await bundle(file, root, variant, bundler);
        row[side] = gzipSync(readFileSync(file)).length;
        const { list } = await import(pathToFileURL(file));
        await checkRequest(list);
        pair.push({ side, list, samples: [] });
      }
      sizes.push(row);
      tasks.push({ name, pair });
    }
  }
  const focused = [];
  for (const consumer of serviceConsumers) {
    const row = { name: consumer.name };
    for (const [side, root] of Object.entries(roots)) {
      const dir = join(root, "packages/googleapis-fetch");
      if (side === "base" && consumer.style === "subpath") {
        const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
        if (consumer.services.some(({ service }) => !pkg.exports["./" + service])) {
          row.base = null;
          continue;
        }
      }
      row[side] = gzipSync(await serviceBundle(dir, consumer.contents)).length;
    }
    focused.push(row);
  }
  const calls = 500;
  for (let round = -8; round < 32; round++) {
    for (const task of order(tasks, round + 8)) {
      const start = performance.now();
      for (let i = 0; i < calls; i++) await task.list(respond);
      const elapsed = performance.now() - start;
      if (round >= 0) task.samples.push((elapsed * 1000) / calls);
    }
  }
  const latencies = tasks.map(({ name, pair }) => ({
    name,
    ...Object.fromEntries(pair.map(({ side, samples }) => [side, median(samples)])),
    ...Object.fromEntries(pair.map(({ side, samples }) => [side + "Mad", deviation(samples)])),
  }));
  return { sizes, latencies, focused };
}

export async function serviceBundle(resolveDir, contents) {
  const result = await build({ ...options, stdin: { resolveDir, contents } });
  return result.outputFiles[0].contents;
}

function entry(root, name) {
  return join(root, "packages", name, "dist", "index.js");
}

async function bundle(file, root, variant, bundler) {
  const standalone = variant === "standalone";
  const path = entry(root, standalone ? "calendar" : "googleapis-fetch");
  const source = `
    import { ${standalone ? "calendar" : "google"} } from ${JSON.stringify(path)};
    export async function list(fetch) {
      const client = ${standalone ? "calendar" : "google.calendar"}({version:"v3",fetch});
      return (await client.events.list({calendarId:"primary",maxResults:10})).data;
    }`;
  const input = file + ".js";
  writeFileSync(input, source);
  if (bundler === "Bun") {
    execFileSync("bun", [
      "build",
      input,
      "--target=browser",
      "--format=esm",
      "--minify",
      "--outfile",
      file,
    ]);
  } else {
    const result = await build({ ...options, entryPoints: [input] });
    writeFileSync(file, result.outputFiles[0].contents);
  }
}

export async function checkRequest(list) {
  const requests = [];
  const result = await list((url, init) => {
    requests.push([init.method, url.href]);
    return respond();
  });
  assert.deepEqual(requests, [
    ["GET", "https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=10"],
  ]);
  assert.deepEqual(result, events);
}

export function order(tasks, round) {
  const offset = round % tasks.length;
  const reverse = Math.floor(round / tasks.length) % 2;
  return [...tasks.slice(offset), ...tasks.slice(0, offset)].flatMap(({ pair }) =>
    reverse ? [...pair].reverse() : pair,
  );
}

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function deviation(values) {
  const center = median(values);
  return median(values.map((value) => Math.abs(value - center)));
}
