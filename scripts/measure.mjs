import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";
import { measureStartup } from "./measure-startup.mjs";
import { calls, events, respond, runBatch } from "./measure-batch.mjs";
import { calendarProfiles, serviceConsumers } from "./service-consumers.mjs";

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
        pair.push({ side, run: () => runBatch(list) });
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
  const latencies = await time(tasks, 32);
  const profiles = await measureProfiles(roots, directory);
  return {
    sizes,
    latencies,
    focused,
    profiles,
    forwarding: measureForward(roots),
    startup: measureStartup(roots, directory, median),
  };
}

export function measureForward(roots) {
  const script = fileURLToPath(new URL("./measure-forward.mjs", import.meta.url));
  const samples = { base: [], head: [] };
  for (let round = 0; round < 3; round++) {
    for (const side of round % 2 ? ["head", "base"] : ["base", "head"]) {
      const peak = Number(
        execFileSync(process.execPath, [script, roots[side]], { encoding: "utf8" }),
      );
      assert.ok(Number.isSafeInteger(peak) && peak > 0);
      samples[side].push(peak);
    }
  }
  return { base: median(samples.base), head: median(samples.head) };
}

async function measureProfiles(roots, directory) {
  const sizes = [];
  const tasks = [];
  const workers = [];
  const batch = readFileSync(new URL("./measure-batch.mjs", import.meta.url), "utf8");
  for (const profile of calendarProfiles) {
    const { name, namespace, credential } = profile;
    const row = { name };
    const pair = [];
    for (const [side, root] of Object.entries(roots)) {
      const id = `profile-${tasks.length}-${side}`;
      const path = entry(root, namespace ? "googleapis-fetch" : "calendar");
      if (side === "base" && profile.direct && !(await import(pathToFileURL(path))).OAuth2Client) {
        row.base = null;
        continue;
      }
      const code = await serviceBundle(root, profileSource(path, profile));
      row[side] = gzipSync(code).length;
      const file = join(directory, id + ".mjs");
      writeFileSync(file, code);
      const { list } = await import(pathToFileURL(file));
      await checkRequest(list, credential);
      pair.push({ side, id, run: () => runBatch(list) });
      workers.push({
        name: id,
        compatibilityDate: "2026-06-01",
        outboundService() {
          throw new Error("Unexpected outbound Worker request");
        },
        modules: [
          {
            type: "ESModule",
            path: "worker.mjs",
            contents: `
            import { list } from "./consumer.mjs";
            import { runBatch } from "./measure-batch.mjs";
            export default { async fetch() { return Response.json(await runBatch(list)); } };
          `,
          },
          { type: "ESModule", path: "measure-batch.mjs", contents: batch },
          { type: "ESModule", path: "consumer.mjs", contents: code },
        ],
      });
    }
    sizes.push(row);
    tasks.push({ name, pair });
  }
  const latencies = await time(tasks, 48);
  const { Miniflare } = await import("miniflare");
  const mf = new Miniflare({ workers });
  try {
    for (const { pair } of tasks) {
      for (const task of pair) {
        const worker = await mf.getWorker(task.id);
        task.run = async () => {
          const response = await worker.fetch("https://example.org/");
          assert.equal(response.status, 200);
          return response.json();
        };
        assert.deepEqual(await task.run(), events);
      }
    }
    return { sizes, latencies, workers: await time(tasks, 48) };
  } finally {
    await mf.dispose();
  }
}

function profileSource(path, { credential, namespace, reuse, direct }) {
  const setup =
    credential === "key"
      ? 'const user = "example-key";'
      : credential
        ? `const user = new ${direct ? "OAuth2Client" : "auth." + credential}();
      user.setCredentials({ access_token: "example-token" });`
        : "";
  return `
    import { ${namespace ? "calendar_v3, Auth as auth" : direct ? "calendar, OAuth2Client" : "calendar, auth"} } from ${JSON.stringify(path)};
    function create() {
      ${setup}
      return ${namespace ? "new calendar_v3.Calendar({" : 'calendar({version:"v3",'}${credential ? "auth:user" : ""}});
    }
    ${reuse ? "const client = create();" : ""}
    export async function list(fetch) {
      ${reuse ? "" : "const client = create();"}
      return (await client.events.list({calendarId:"primary",maxResults:10}, {fetch})).data;
    }`;
}

async function time(tasks, rounds) {
  for (const { pair } of tasks) for (const task of pair) task.samples = [];
  for (let round = -8; round < rounds; round++) {
    for (const task of order(tasks, round + 8)) {
      const start = performance.now();
      await task.run();
      const elapsed = performance.now() - start;
      if (round >= 0) task.samples.push((elapsed * 1000) / calls);
    }
  }
  return tasks.map(({ name, pair }) => ({
    name,
    base: null,
    ...Object.fromEntries(pair.map(({ side, samples }) => [side, median(samples)])),
    ...Object.fromEntries(pair.map(({ side, samples }) => [side + "Mad", deviation(samples)])),
  }));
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

export async function checkRequest(list, credential) {
  const requests = [];
  const result = await list((url, init) => {
    requests.push([init.method, url.href, new Headers(init.headers).get("authorization")]);
    return respond();
  });
  assert.deepEqual(requests, [
    [
      "GET",
      "https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=10" +
        (credential === "key" ? "&key=example-key" : ""),
      credential && credential !== "key" ? "Bearer example-token" : null,
    ],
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
