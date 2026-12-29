import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { realpathSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import multiRelease from "@anolilab/multi-semantic-release";
import { inputs } from "./release-inputs.mjs";

const root = mkdtempSync(join(realpathSync(tmpdir()), "release-"));
const cwd = join(root, "workspace");
const origin = join(root, "origin.git");
const drive = "@ponharu/googleapis-fetch-drive";
const gmail = "@ponharu/googleapis-fetch-gmail";
const aggregate = "googleapis-fetch";
const env = {
  PATH: process.env.PATH,
  HOME: root,
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_ALLOW_PROTOCOL: "file",
  GIT_TERMINAL_PROMPT: "0",
};
try {
  mkdirSync(cwd);
  git("init", "-q", "-b", "main");
  git("init", "-q", "--bare", "-b", "main", origin);
  git("remote", "add", "origin", origin);
  git("config", "user.name", "Release rehearsal");
  git("config", "user.email", "release@example.invalid");
  write("package.json", { name: "workspace", private: true, workspaces: ["packages/*"] });
  for (const name of ["core", "auth", drive, gmail, aggregate]) {
    const dir = name.split("-").at(-1);
    const path = "packages/" + (name === aggregate ? aggregate : dir);
    mkdirSync(join(cwd, path), { recursive: true });
    write(path + "/package.json", {
      name,
      version: "0.0.0-semantic-release",
      private: ["core", "auth"].includes(name),
    });
  }
  symlinkSync(resolve("node_modules"), join(cwd, "node_modules"), "dir");
  commit("feat: initial clients", "README.md");
  await expectReleases({ [drive]: "1.0.0", [gmail]: "1.0.0", [aggregate]: "1.0.0" });
  for (const name of [drive, gmail, aggregate]) tag(name, "1.0.0");
  commit("docs: explain usage", "README.md");
  await expectReleases({});
  commit("fix: handle uploads", "packages/drive/index.js");
  await expectReleases({ [drive]: "1.0.1", [aggregate]: "1.0.1" });
  tag(drive, "1.0.1");
  await expectReleases({ [aggregate]: "1.0.1" });
  tag(aggregate, "1.0.1");
  commit("feat: add authentication", "packages/auth/index.js");
  await expectReleases(
    { [drive]: "1.1.0", [gmail]: "1.1.0", [aggregate]: "1.1.0" },
    "add authentication",
  );
  commit("feat(core)!: change transport", "packages/core/index.js");
  await expectReleases({ [drive]: "2.0.0", [gmail]: "2.0.0", [aggregate]: "2.0.0" });
  console.log("Release rehearsal passed");
} finally {
  rmSync(root, { recursive: true, force: true });
}

function git(...args) {
  return execFileSync("git", args, { cwd, env, encoding: "utf8" });
}
function write(path, data) {
  writeFileSync(join(cwd, path), JSON.stringify(data));
}
function commit(message, path) {
  write(path, message);
  git("add", "package.json", "packages", path);
  git("commit", "-qm", message);
  git("push", "-q", "origin", "main");
}
function tag(name, version) {
  git("tag", name + "@" + version);
  git("push", "-q", "origin", "--tags");
}
async function expectReleases(expected, note) {
  const packages = await multiRelease(
    null,
    {
      branches: ["main"],
      repositoryUrl: "file://" + origin,
      plugins: [inputs],
      dryRun: true,
      ci: false,
    },
    { cwd, env },
    { ignorePrivate: true },
  );
  assert.deepEqual(packages.map((pkg) => pkg.name).sort(), [drive, gmail, aggregate].sort());
  const actual = {};
  for (const { name, result } of packages) {
    if (!result) continue;
    const { version, gitTag, notes } = result.nextRelease;
    assert.equal(gitTag, name + "@" + version);
    if (note) assert.ok(notes.includes(note));
    actual[name] = version;
  }
  assert.deepEqual(actual, expected);
}
