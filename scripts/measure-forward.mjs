import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(process.argv[2], "packages/gmail/dist");
const { gmail } = await import(pathToFileURL(resolve(root, "index.js")));
const { forward } = await import(pathToFileURL(resolve(root, "helpers.js")));
const message = Buffer.alloc(8 * 1024 * 1024);
const start = message.write("Subject: Synthetic\r\nContent-Type: text/plain\r\n\r\n");
message.fill("A".repeat(76) + "\r\n", start);
let body;
const client = gmail({
  version: "v1",
  fetch: async (url, init) => {
    assert.equal(init.method, "POST");
    assert.match(url.pathname, /\/users\/me\/messages\/send$/);
    body = init.body;
    return Response.json({ id: "sent" });
  },
});
await forward(
  client,
  { raw: message.toString("base64url") },
  {
    to: "recipient@example.org",
    subject: "Forward",
    text: "See attached.",
  },
);
// Exclude the decoder and verification buffers from the high-water mark.
// Linux maxRSS can include the parent before exec. VmHWM belongs to this process image.
const peakKiB =
  process.platform === "linux"
    ? Number(/^VmHWM:\s+(\d+) kB$/m.exec(readFileSync("/proc/self/status", "utf8"))?.[1])
    : process.resourceUsage().maxRSS;
assert.ok(Number.isSafeInteger(peakKiB) && peakKiB > 0);
const mime = Buffer.from(JSON.parse(body).raw, "base64url").toString("latin1");
const attachment = mime.split(
  'filename="forwarded.eml"\r\nContent-Transfer-Encoding: base64\r\n\r\n',
)[1];
assert.ok(Buffer.from(attachment.split("\r\n--")[0], "base64").equals(message));
console.log(peakKiB);
