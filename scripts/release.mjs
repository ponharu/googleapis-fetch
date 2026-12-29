import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import multiRelease from "@anolilab/multi-semantic-release";
import { manifest, project, services } from "./packages.ts";
import { inputs } from "./release-inputs.mjs";

const checkOnly = process.argv[2] === "--check";
if (!checkOnly) {
  assert.equal(
    process.env.GITHUB_WORKFLOW_REF,
    "ponharu/googleapis-fetch/.github/workflows/release.yml@refs/heads/main",
  );
  assert.equal(process.env.GITHUB_EVENT_NAME, "push");
  assert.ok(process.env.GITHUB_TOKEN && process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
  assert.equal(git("rev-parse", "HEAD"), process.env.GITHUB_SHA);
}

const paths = [...services, "googleapis-fetch"].map(checkPackage);
if (!checkOnly)
  await multiRelease(
    paths,
    {
      branches: ["main"],
      repositoryUrl: project + ".git",
      plugins: [
        inputs,
        "@semantic-release/npm",
        [
          "@semantic-release/github",
          { releasedLabels: false, successCommentCondition: false, failCommentCondition: false },
        ],
      ],
    },
    {},
    { ignorePrivate: true },
  );

function checkPackage(directory) {
  const root = "packages/" + directory;
  const path = root + "/package.json";
  const pkg = JSON.parse(readFileSync(path, "utf8"));
  assert.deepEqual(pkg, manifest(directory, Boolean(pkg.exports["./helpers"])));
  assert.equal(pkg.private, undefined);
  if (!checkOnly) git("merge-base", "--is-ancestor", "refs/tags/" + pkg.name + "@1.0.0", "HEAD");
  const files = exportedFiles(pkg.exports);
  for (const file of ["README.md", "LICENSE", ...files])
    assert.ok(statSync(root + "/" + file).isFile());
  return path;
}

function exportedFiles(entry) {
  return typeof entry === "string" ? [entry] : Object.values(entry).flatMap(exportedFiles);
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}
