import { execFileSync } from "node:child_process";
import { basename } from "node:path";
import { analyzeCommits } from "@semantic-release/commit-analyzer";
import { generateNotes } from "@semantic-release/release-notes-generator";

const parser = { parserOpts: { breakingHeaderPattern: /^(\w+)(?:\(([^)]*)\))?!: (.+)$/ } };

// Bundling leaves no dependency edges for multi-semantic-release to follow.
export const inputs = {
  analyzeCommits: (_, context) => analyzeCommits(parser, withInputs(context)),
  generateNotes: (_, context) => generateNotes(parser, withInputs(context)),
};

function withInputs(context) {
  const { cwd, lastRelease, nextRelease } = context;
  const paths = basename(cwd) === "googleapis-fetch" ? [".."] : [".", "../auth", "../core"];
  const head = nextRelease?.gitHead ?? "HEAD";
  const range = lastRelease.gitHead ? lastRelease.gitHead + ".." + head : head;
  const log = execFileSync(
    "git",
    [
      "log",
      "-z",
      "--format=%H%x00%B",
      range,
      "--",
      ...paths,
      "../../scripts/build.ts",
      "../../scripts/packages.ts",
      "../../scripts/services.ts",
    ],
    { cwd, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  );
  const fields = log.split("\0");
  const commits = [];
  for (let i = 0; i + 1 < fields.length; i += 2) {
    commits.push({ hash: fields[i], message: fields[i + 1] });
  }
  return { ...context, commits };
}
