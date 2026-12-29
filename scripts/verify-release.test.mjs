import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { manifest, services } from "./packages.ts";
import { createHash } from "node:crypto";
import { it, expect, vi } from "vitest";
import { stableVersion, verifyRelease } from "./verify-release.mjs";

const name = "@ponharu/googleapis-fetch-calendar";
const version = "1.3.0";
const sha = "a".repeat(40);
const plan = [{ name, version }];

it("distinguishes stable, scoped and unrelated package tags", () => {
  expect(stableVersion(name, name + "@" + version)).toBe(version);
  expect(stableVersion("googleapis-fetch", "googleapis-fetch@1.2.0")).toBe("1.2.0");
  expect(stableVersion(name, name + "@1.3.0-rc.1")).toBeUndefined();
  expect(stableVersion("googleapis-fetch", name + "@1.3.0")).toBeUndefined();
});

it("reports a missing tag alongside a verified package and skips no-op releases", async () => {
  const fetcher = vi.fn(registry());
  expect(await verifyRelease([], sha, { fetcher })).toEqual([]);
  const rows = await verifyRelease([...plan, { name: "googleapis-fetch" }], sha, { fetcher });
  expect(rows).toEqual([...plan, { name: "googleapis-fetch", error: "Missing Git tag" }]);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("waits for eventual publication and latest tag propagation", async () => {
  const wait = vi.fn();
  const fetcher = vi
    .fn(registry())
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(Response.json(metadata("1.2.0")));
  expect(await verifyRelease(plan, sha, { wait, fetcher, attempts: 3 })).toEqual(plan);
  expect(wait).toHaveBeenCalledTimes(2);
});

it.each([
  [
    "stale latest",
    (m) => {
      m["dist-tags"].latest = "1.2.0";
    },
    "latest differs",
  ],
  [
    "source mismatch",
    (m) => {
      m.versions[version].gitHead = "old";
    },
    "Source commit",
  ],
  [
    "extra dependencies",
    (m) => {
      m.versions[version].dependencies = { extra: "1" };
    },
    "dependencies",
  ],
  [
    "missing attestation",
    (m) => {
      delete m.versions[version].dist.attestations;
    },
    "provenance",
  ],
  [
    "bad tarball",
    (m) => {
      m.versions[version].dist.integrity = "sha512-test";
    },
    "integrity",
  ],
  [
    "unrelated origin",
    (m) => {
      m.versions[version].dist.tarball = "https://example.org/tgz";
    },
    "tarball URL",
  ],
])("reports %s after a bounded wait", async (_, mutate, reason) => {
  const meta = metadata(version);
  mutate(meta);
  const wait = vi.fn();
  const fetcher = vi.fn(registry(meta));
  const [row] = await verifyRelease(plan, sha, { wait, fetcher, attempts: 2 });
  expect(row.error).toContain(reason);
  expect(wait).toHaveBeenCalledTimes(1);
  for (const [url, init] of fetcher.mock.calls) {
    expect(new URL(url).origin).toBe("https://registry.npmjs.org");
    expect(init.redirect).toBe("error");
    expect(init.method).toBeUndefined();
  }
});

function registry(meta = metadata(version)) {
  return async (url) =>
    String(url).endsWith(".tgz") ? new Response("archive") : Response.json(meta);
}

function metadata(latest) {
  return {
    "dist-tags": { latest },
    versions: {
      [version]: {
        name,
        version,
        gitHead: sha,
        dist: {
          tarball: "https://registry.npmjs.org/" + name + "/-/calendar.tgz",
          attestations: { url: "https://registry.npmjs.org/test" },
          integrity: "sha512-" + createHash("sha512").update("archive").digest("base64"),
        },
      },
    },
  };
}

it("reports a missing release tag alongside registry failures and writes the full summary", () => {
  const cwd = mkdtempSync(join(tmpdir(), "verify-cli-"));
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")),
  );
  try {
    const git = (...args) => execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();
    git("init", "-q");
    git("config", "tag.gpgSign", "false");
    const commit = (message) =>
      git(
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.org",
        "-c",
        "commit.gpgsign=false",
        "commit",
        "--allow-empty",
        "-qm",
        message,
      );
    commit("chore: initial");
    git("tag", "googleapis-fetch@1.2.0");
    mkdirSync(join(cwd, "packages/googleapis-fetch"), { recursive: true });
    writeFileSync(join(cwd, "packages/googleapis-fetch/index.js"), "export {}");
    git("add", "packages");
    commit("feat: update aggregate client");
    for (const dir of services) git("tag", manifest(dir, false).name + "@" + version);
    writeFileSync(
      join(cwd, "mock.mjs"),
      `
 import timers from "node:timers/promises";
 import {syncBuiltinESMExports} from "node:module";
 timers.setTimeout=async()=>{};
 syncBuiltinESMExports();
 let count=0;
 globalThis.fetch=async()=>new Response(null,{status:++count>11?503:404});
 `,
    );
    const result = spawnSync(
      process.execPath,
      ["--import", "./mock.mjs", resolve("scripts/verify-release.mjs")],
      {
        cwd,
        encoding: "utf8",
        timeout: 10000,
        env: {
          ...env,
          GITHUB_SHA: git("rev-parse", "HEAD"),
          GITHUB_STEP_SUMMARY: join(cwd, "summary"),
        },
      },
    );
    expect(result.status, result.stderr).toBe(1);
    expect(result.stdout.match(/Registry HTTP 503/g)).toHaveLength(11);
    expect(result.stdout).toContain("| googleapis-fetch | Missing tag | Missing Git tag |");
    expect(readFileSync(join(cwd, "summary"), "utf8")).toBe(result.stdout);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}, 15000);
