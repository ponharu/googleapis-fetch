import assert from "node:assert/strict";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { calendarProfiles, serviceConsumers } from "./service-consumers.mjs";

const marker = "<!-- googleapis-fetch:performance -->";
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
const consumers = [
  "Calendar standalone (esbuild)",
  "Calendar aggregate (esbuild)",
  "Calendar standalone (Bun)",
  "Calendar aggregate (Bun)",
];

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , command, file] = process.argv;
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  assert.ok(statSync(file).size < 32768);
  const data = JSON.parse(readFileSync(file, "utf8"));
  if (command === "prepare") {
    const { number, base, head } = event.pull_request;
    const report = {
      number,
      base: base.sha,
      head: head.sha,
      merge: process.env.GITHUB_SHA,
      sizes: data.sizes,
      focused: data.focused,
      latencies: data.latencies,
      profiles: data.profiles,
      forwarding: data.forwarding,
      startup: data.startup,
    };
    console.log(render(report));
    writeFileSync("report.json", JSON.stringify(report));
  } else {
    assert.equal(command, "publish");
    await publish(data, event.workflow_run, github);
  }
}

export async function publish(report, run, api) {
  const body = render(report);
  assert.equal(run.event, "pull_request");
  assert.equal(run.conclusion, "success");
  assert.equal(run.path, ".github/workflows/performance.yml");
  assert.equal(report.head, run.head_sha);
  const pr = await api("pulls/" + report.number);
  if (
    pr.state !== "open" ||
    pr.head.sha !== report.head ||
    pr.base.sha !== report.base ||
    pr.base.ref !== "main" ||
    pr.head.repo?.id !== run.head_repository.id ||
    pr.head.ref !== run.head_branch
  ) {
    console.log("Skipping a stale comparison.");
    return;
  }
  const path = "issues/" + report.number + "/comments";
  for (let page = 1; ; page++) {
    const comments = await api(path + "?per_page=100&page=" + page);
    const previous = comments.find(
      (c) => c.user.login === "github-actions[bot]" && c.body?.startsWith(marker),
    );
    if (previous) return api("issues/comments/" + previous.id, "PATCH", body);
    if (comments.length < 100) return api(path, "POST", body);
  }
}

export function render(report) {
  const { number, base, head, merge, sizes, latencies } = report;
  assert.ok(Number.isSafeInteger(number) && number > 0);
  for (const sha of [base, head, merge]) assert.match(sha, /^[a-f0-9]{40}$/);
  const bundles = validate(sizes, [...packages, ...consumers], true);
  const focused = validate(
    report.focused,
    serviceConsumers.map((c) => c.name),
    true,
  );
  const times = validate(latencies, consumers, false);
  return [
    marker,
    "## Bundle size and request performance",
    "Comparing main `" +
      base.slice(0, 8) +
      "` with proposed merge `" +
      merge.slice(0, 8) +
      "` of PR commit `" +
      head.slice(0, 8) +
      "` on the same runner.",
    "### Calendar consumer",
    "| Bundle | Main gzip | PR gzip | Change | Main latency | PR latency | Change |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ...consumers.map(
      (name, i) =>
        "| " +
        name +
        " | " +
        columns(bundles[packages.length + i], true) +
        " | " +
        columns(times[i], false) +
        " |",
    ),
    "",
    "Latency shows the median ± median absolute deviation of round averages for synthetic requests in Node.js. Lower is better. Timing varies between runs and does not block merging.",
    "",
    ...(report.startup === undefined ? [] : startupTable(report.startup)),
    ...(report.forwarding === undefined ? [] : forwardTable(report.forwarding)),
    ...profileTables(report.profiles),
    "### Service consumers (esbuild, minified browser ESM)",
    "| Import | Main gzip | PR gzip | Change |",
    "| --- | ---: | ---: | ---: |",
    ...focused.map((row) => "| " + row.name + " | " + columns(row, true) + " |"),
    "",
    "“All three” includes Classroom, Drive Activity and OAuth2 in a single bundle. A dash marks a subpath unavailable on main.",
    "",
    "<details><summary>All package entry points (minified browser ESM, gzip)</summary>",
    "",
    "| Package | Main | PR | Change |",
    "| --- | ---: | ---: | ---: |",
    ...packages.map((name, i) => "| " + name + " | " + columns(bundles[i], true) + " |"),
    "",
    "</details>",
    "",
    "[Methodology](https://github.com/ponharu/googleapis-fetch/blob/main/docs/benchmarks.md)",
  ].join("\n");
}

function startupTable(startup) {
  function row(label, sample) {
    const { importMs, constructUs, totalSeconds, files } = sample;
    for (const value of [importMs, constructUs, totalSeconds, files])
      assert.ok(Number.isFinite(value) && value > 0 && value < 1e9);
    assert.ok(Number.isSafeInteger(files));
    return `| ${label} | ${importMs.toFixed(2)} ms | ${constructUs.toFixed(2)} µs | ${totalSeconds.toFixed(2)} s | ${files} |`;
  }
  return [
    "### Calendar startup and TypeScript",
    "| ESM import | Import | First client | tsc total | Files |",
    "| --- | ---: | ---: | ---: | ---: |",
    row("Aggregate · main", startup.baseRoot),
    row("Aggregate · PR", startup.headRoot),
    startup.baseFocused === undefined
      ? "| Calendar subpath · main | — | — | — | — |"
      : row("Calendar subpath · main", startup.baseFocused),
    row("Calendar subpath · PR", startup.headFocused),
    row("Standalone · main", startup.baseStandalone),
    row("Standalone · PR", startup.headStandalone),
    row("googleapis", startup.officialRoot),
    row("`@googleapis/calendar`", startup.officialCalendar),
    "",
    "Medians from six fresh Node processes and four measured tsc runs after one warm-up per import. Import excludes Node startup. First client excludes import and requests. tsc checks a single event-list consumer with skipLibCheck. Timings are informational.",
    "",
  ];
}

function forwardTable({ base, head }) {
  for (const value of [base, head]) {
    assert.ok(Number.isSafeInteger(value) && value > 0 && value < 1e9);
  }
  const mib = (value) => (value / 1024).toFixed(1) + " MiB";
  const sign = head > base ? "+" : "";
  return [
    "### Gmail forwarding (Node.js)",
    "| Original | Main peak RSS | PR peak RSS | Change |",
    "| --- | ---: | ---: | ---: |",
    `| 8 MiB | ${mib(base)} | ${mib(head)} | ${sign}${mib(head - base)} (${sign}${((head / base - 1) * 100).toFixed(1)}%) |`,
    "",
    "Median peak resident memory across three fresh processes per revision with in-memory Fetch. Includes Node and the synthetic message. This varies with garbage collection and does not predict deployed Worker memory.",
    "",
  ];
}

function profileTables({ sizes, latencies, workers }) {
  const names = calendarProfiles.map(({ name }) => name);
  const bundles = validate(sizes, names, true);
  const node = validate(latencies, names, false);
  const local = validate(workers, names, false);
  return [
    "### Calendar authentication and reuse (esbuild)",
    "| Client | Main gzip | PR gzip | Change | Main Node | PR Node | Change |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ...names.map(
      (name, i) => `| ${name} | ${columns(bundles[i], true)} | ${columns(node[i], false)} |`,
    ),
    "",
    "New clients include construction. Reused clients are created once. OAuth2 and JWT use cached access tokens, excluding signing and token exchange.",
    "",
    "### Local Workers (Miniflare)",
    "| Client | Main latency | PR latency | Change |",
    "| --- | ---: | ---: | ---: |",
    ...local.map((row) => `| ${row.name} | ${columns(row, false)} |`),
    "",
    "One local Worker dispatch per 500 calls. Includes dispatch overhead and excludes cold starts and Google network traffic.",
    "",
  ];
}

function validate(rows, names, integer) {
  assert.ok(Array.isArray(rows) && rows.length === names.length);
  return names.map((name) => {
    const row = rows.find((r) => r.name === name);
    assert.ok(row, "Missing " + name);
    const missingBase =
      (name.endsWith("(subpath)") || name.startsWith("OAuth2Client (direct)")) && row.base === null;
    for (const value of missingBase ? [row.head] : [row.base, row.head]) {
      assert.ok(Number.isFinite(value) && value >= 0.0001 && value < 1e9);
      if (integer) assert.ok(Number.isSafeInteger(value));
    }
    if (!integer)
      for (const spread of missingBase ? [row.headMad] : [row.baseMad, row.headMad])
        assert.ok(Number.isFinite(spread) && spread >= 0 && spread < 1e9);
    return row;
  });
}

function columns({ base, head, baseMad, headMad }, size) {
  const format = (value) => (size ? value + " B" : value.toFixed(2) + " µs");
  if (base === null) return "— | " + format(head) + " | —";
  const delta = head - base;
  const sign = delta > 0 ? "+" : "";
  return [
    size ? format(base) : base.toFixed(2) + " ± " + format(baseMad),
    size ? format(head) : head.toFixed(2) + " ± " + format(headMad),
    sign + format(delta) + " (" + sign + ((delta / base) * 100).toFixed(1) + "%)",
  ].join(" | ");
}

async function github(path, method = "GET", body) {
  const response = await fetch(
    "https://api.github.com/repos/" + process.env.GITHUB_REPOSITORY + "/" + path,
    {
      method,
      headers: {
        authorization: "Bearer " + process.env.GH_TOKEN,
        "content-type": "application/json",
        "user-agent": "googleapis-fetch-performance",
      },
      body: body === undefined ? undefined : JSON.stringify({ body }),
    },
  );
  if (!response.ok) throw new Error("GitHub API returned " + response.status);
  return response.json();
}
