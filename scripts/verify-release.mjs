import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { manifest, services } from "./packages.ts";
import { inputs } from "./release-inputs.mjs";

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const sha = git("rev-parse", "HEAD");
  if (process.env.GITHUB_SHA) assert.equal(sha, process.env.GITHUB_SHA);
  const plan = await planRelease(sha);
  const results = await verifyRelease(plan, sha);
  const lines = [
    "## npm distribution checks",
    "",
    "| Package | Version | Result |",
    "| --- | --- | --- |",
  ];
  for (const { name, version, error } of results) {
    lines.push(`| ${name} | ${version ?? "Missing tag"} | ${error ?? "Verified"} |`);
  }
  if (!results.length) lines.push("", "No packages selected for release.");
  console.log(lines.join("\n"));
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
  if (results.some((row) => row.error)) process.exitCode = 1;
}

export async function planRelease(sha) {
  const current = git("tag", "--points-at", sha).split("\n");
  const plan = [];
  for (const directory of [...services, "googleapis-fetch"]) {
    const { name } = manifest(directory, false);
    const tag = current.find((t) => stableVersion(name, t));
    if (tag) {
      plan.push({ name, version: stableVersion(name, tag) });
      continue;
    }
    // A publish can stop before a tag is created. Reuse the release plugin's path selection.
    const previous = git(
      "tag",
      "--merged",
      sha + "^",
      "--list",
      name + "@*",
      "--sort=-version:refname",
    )
      .split("\n")
      .find((t) => stableVersion(name, t));
    assert.ok(previous, "Missing baseline for " + name);
    const bump = await inputs.analyzeCommits(
      {},
      {
        cwd: resolve("packages", directory),
        lastRelease: { gitHead: git("rev-list", "-1", previous) },
        nextRelease: { gitHead: sha },
        logger: { log() {} },
      },
    );
    if (bump) plan.push({ name });
  }
  return plan;
}

export function stableVersion(name, tag) {
  if (!tag.startsWith(name + "@")) return;
  const version = tag.slice(name.length + 1);
  if (/^\d+\.\d+\.\d+$/.test(version)) return version;
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

export async function verifyRelease(
  plan,
  sha,
  { fetcher = fetch, wait = delay, attempts = 21 } = {},
) {
  const results = plan.map((item) => ({
    ...item,
    error: item.version ? "Pending" : "Missing Git tag",
  }));
  for (let attempt = 0; attempt < attempts; attempt++) {
    const pending = results.filter((row) => row.version && row.error);
    if (!pending.length) break;
    if (attempt) await wait(30000);
    await Promise.all(
      pending.map(async (row) => {
        try {
          await verifyPackage(row, sha, fetcher);
          delete row.error;
        } catch (error) {
          row.error =
            error instanceof VerificationError ? error.message : "Registry request failed";
        }
      }),
    );
  }
  return results;
}

class VerificationError extends Error {}

async function verifyPackage({ name, version }, sha, fetcher) {
  const url = "https://registry.npmjs.org/" + name.replace("/", "%2f");
  const meta = await (await request(url, fetcher)).json();
  const published = meta.versions?.[version];
  if (published?.name !== name || published.version !== version)
    throw new VerificationError("Version unavailable");
  if (published.gitHead !== sha) throw new VerificationError("Source commit mismatch");
  if (!published.dist?.attestations?.url)
    throw new VerificationError("Missing provenance metadata");
  if (Object.keys(published.dependencies ?? {}).length)
    throw new VerificationError("Unexpected runtime dependencies");
  const tarball = new URL(published.dist.tarball);
  if (
    tarball.origin !== "https://registry.npmjs.org" ||
    !tarball.pathname.startsWith("/" + name + "/-/")
  )
    throw new VerificationError("Unexpected tarball URL");
  const bytes = await (await request(tarball, fetcher)).arrayBuffer();
  const integrity = "sha512-" + createHash("sha512").update(new Uint8Array(bytes)).digest("base64");
  if (published.dist.integrity !== integrity)
    throw new VerificationError("Tarball integrity mismatch");
  if (meta["dist-tags"]?.latest !== version)
    throw new VerificationError("Version verified but latest differs");
}

async function request(url, fetcher) {
  const response = await fetcher(url, {
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: { "cache-control": "no-cache" },
  });
  if (!response.ok) throw new VerificationError("Registry HTTP " + response.status);
  return response;
}
