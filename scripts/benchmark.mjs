import { build } from "esbuild";
import { gzipSync } from "node:zlib";
import { createServer } from "node:http";
import { once } from "node:events";
import { strict as assert } from "node:assert";
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const clients = [
  ["googleapis", "googleapis", "google", "google.calendar"],
  ["@googleapis/calendar", "@googleapis/calendar", "calendar", "calendar"],
  ["googleapis-fetch", "./packages/googleapis-fetch/dist/index.js", "google", "google.calendar"],
  ["Fetch Calendar", "./packages/calendar/dist/index.js", "calendar", "calendar"],
];
const directory = resolve(".cache/bench");
mkdirSync(directory, { recursive: true });
const server = createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(
    JSON.stringify({
      items: Array.from({ length: 10 }, (_, i) => ({ id: String(i), summary: "meeting" })),
    }),
  );
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
try {
  const tasks = [];
  for (const [label, module, symbol, method] of clients) {
    const code =
      "import { " +
      symbol +
      ' } from "' +
      module +
      '"; export async function list(rootUrl){const client=' +
      method +
      '({version:"v3",rootUrl});return (await client.events.list({calendarId:"primary",maxResults:10})).data.items.length}';
    const out = await build({
      stdin: { contents: code, resolveDir: process.cwd() },
      platform: "node",
      format: "cjs",
      write: false,
      minify: true,
      bundle: true,
      target: "node22",
    });
    const bytes = out.outputFiles[0].contents;
    const file = directory + "/" + tasks.length + ".cjs";
    writeFileSync(file, bytes);
    const { list } = (await import(pathToFileURL(file))).default;
    tasks.push({ label, list, gzip: gzipSync(bytes).length, ms: [] });
  }
  for (let i = 0; i < 10; i++) {
    for (let j = 0; j < tasks.length; j++) {
      const task = tasks[(i + j) % tasks.length];
      const start = performance.now();
      for (let n = 0; n < 50; n++)
        assert.equal(await task.list("http://127.0.0.1:" + server.address().port + "/"), 10);
      if (i) task.ms.push((performance.now() - start) / 50);
    }
  }
  console.table(
    tasks.map(({ label, gzip, ms }) => ({
      label,
      gzip,
      medianMs: ms.sort((a, b) => a - b)[4].toFixed(3),
    })),
  );
} finally {
  server.close();
  server.closeAllConnections();
}
