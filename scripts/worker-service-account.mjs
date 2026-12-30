import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { resolve } from "node:path";
import { build } from "esbuild";
import { Miniflare, Response } from "miniflare";

export async function checkServiceAccountReuse() {
  const result = await build({
    entryPoints: ["fixtures/worker-service-account.mjs"],
    alias: { "googleapis-fetch": resolve("packages/googleapis-fetch/dist/index.js") },
    write: false,
    bundle: true,
    platform: "browser",
    format: "esm",
    target: "es2022",
  });
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const secret = (client_email) =>
    JSON.stringify({
      type: "service_account",
      client_email,
      private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
    });
  const exchanges = [];
  const mf = new Miniflare({
    modules: true,
    script: result.outputFiles[0].text,
    compatibilityDate: "2026-06-01",
    bindings: { A: secret("first@example.org"), B: secret("second@example.org") },
    async outboundService(request) {
      const url = new URL(request.url);
      if (url.href === "https://oauth2.googleapis.com/token") {
        const jwt = new URLSearchParams(await request.text()).get("assertion");
        const { iss, scope, sub } = JSON.parse(
          Buffer.from(jwt.split(".")[1], "base64url").toString(),
        );
        exchanges.push([iss, scope, sub]);
        return Response.json({ access_token: "test-" + exchanges.length, expires_in: 3600 });
      }
      assert.equal(url.origin + url.pathname, "https://www.googleapis.com/drive/v3/files");
      return Response.json({ files: [{ id: request.headers.get("authorization") }] });
    },
  });
  async function check(mode, expected, account = "A") {
    const response = await mf.dispatchFetch("https://example.org/" + mode, {
      headers: { account },
    });
    assert.deepEqual(await response.json(), [{ id: "Bearer test-" + expected }]);
  }
  try {
    for (let i = 1; i <= 5; i++) await check("fresh", i);
    for (let i = 1; i <= 5; i++) await check("reuse", 6);
    assert.equal(exchanges.length, 6);
    await check("metadata", 7);
    await check("delegated", 8);
    await check("reuse", 6);
    await check("reuse", 9, "B");
    await check("reuse", 10);
    assert.equal(exchanges.length, 10);
    assert.equal(exchanges[6][1], "https://www.googleapis.com/auth/drive.metadata.readonly");
    assert.equal(exchanges[7][2], "delegate@example.org");
    assert.equal(exchanges[8][0], "second@example.org");
    assert.deepEqual(exchanges[9], [
      "first@example.org",
      "https://www.googleapis.com/auth/drive.readonly",
      undefined,
    ]);
    console.log("Five Worker requests: 5 fresh token exchanges, 1 with reuse.");
  } finally {
    await mf.dispose();
  }
}
