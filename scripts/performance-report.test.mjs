import { it, expect, vi } from "vitest";
import { publish, render } from "./performance-report.mjs";
import { calendarProfiles, serviceConsumers } from "./service-consumers.mjs";
const consumers = [
  "Calendar standalone (esbuild)",
  "Calendar aggregate (esbuild)",
  "Calendar standalone (Bun)",
  "Calendar aggregate (Bun)",
];
const packages =
  "calendar chat docs drive forms gmail googleapis-fetch meet people sheets slides tasks".split(
    " ",
  );
const metric = (name) => ({ name, base: 100, head: 110, baseMad: 1, headMad: 2 });
const profiles = calendarProfiles.map(({ name }) => metric(name));
const report = {
  profiles: { sizes: profiles, latencies: profiles, workers: profiles },
  forwarding: { base: 204800, head: 153600 },
  number: 42,
  base: "a".repeat(40),
  head: "b".repeat(40),
  merge: "c".repeat(40),
  sizes: [...packages, ...consumers].map(metric),
  latencies: consumers.map(metric),
  focused: serviceConsumers.map(({ name }) => metric(name)),
};
const run = {
  event: "pull_request",
  conclusion: "success",
  path: ".github/workflows/performance.yml",
  head_repository: { id: 99 },
  head_branch: "example",
  head_sha: report.head,
};
const pr = {
  state: "open",
  head: { sha: report.head, ref: "example", repo: { id: 99 } },
  base: { ref: "main", sha: report.base },
};
it("shows base, head and deltas and posts a single comment", async () => {
  const api = vi.fn().mockResolvedValueOnce(pr).mockResolvedValueOnce([]);
  await publish(report, run, api);
  const text = render(report);
  expect(text).toContain("JWT · reused | 100 B");
  expect(text).toContain("8 MiB | 200.0 MiB | 150.0 MiB | -50.0 MiB (-25.0%)");
  expect(text).toContain("Local Workers (Miniflare)");
  expect(text).toContain("OAuth2 · new | 100.00 ± 1.00 µs");
  expect(text).toContain("proposed merge `cccccccc`");
  expect(text).toContain("100 B | 110 B | +10 B (+10.0%)");
  expect(text).toContain("100.00 ± 1.00 µs | 110.00 ± 2.00 µs | +10.00 µs (+10.0%)");
  expect(api).toHaveBeenLastCalledWith("issues/42/comments", "POST", text);
});
it("renders earlier artifacts without a forwarding measurement", () => {
  const text = render({ ...report, forwarding: undefined });
  expect(text).not.toContain("Gmail forwarding");
  expect(text).toContain("Calendar consumer");
});
it("shows sizes for new imports without inventing a baseline", () => {
  const focused = report.focused.map((row) =>
    row.name.endsWith("(subpath)") ? { ...row, base: null } : row,
  );
  const text = render({ ...report, focused });
  expect(text).toContain("All three (subpath) | — | 110 B | —");
  expect(text).toContain("oauth2 (namespace) | 100 B | 110 B | +10 B (+10.0%)");
});
it("updates only the bot report across pages", async () => {
  const comment = { body: render(report), user: { login: "someone" }, id: 7 };
  const api = vi
    .fn()
    .mockResolvedValueOnce(pr)
    .mockResolvedValueOnce(Array(100).fill(comment))
    .mockResolvedValueOnce([{ ...comment, id: 8, user: { login: "github-actions[bot]" } }]);
  await publish(report, run, api);
  expect(api).toHaveBeenLastCalledWith("issues/comments/8", "PATCH", render(report));
});
it.each([
  { state: "closed" },
  { base: { ...pr.base, sha: "c".repeat(40) } },
  { head: { ...pr.head, sha: "c".repeat(40) } },
  { head: { ...pr.head, repo: { id: 5 } } },
])("ignores outdated comparisons %j", async (updates) => {
  const api = vi.fn().mockResolvedValue({ ...pr, ...updates });
  await publish(report, run, api);
  expect(api).toHaveBeenCalledTimes(1);
});
it.each([
  { head: "f".repeat(40) },
  { number: "1/2" },
  { base: "invalid" },
  { forwarding: null },
  { forwarding: { base: 0, head: 1 } },
  { forwarding: { base: 1, head: "@invalid" } },
  { forwarding: { base: 1.5, head: 1 } },
  { forwarding: { base: 1, head: 1e9 } },
  { sizes: [] },
  { focused: [] },
  { profiles: { ...report.profiles, sizes: profiles.map(() => metric("@invalid")) } },
  {
    profiles: {
      ...report.profiles,
      workers: profiles.map((row) => ({ ...row, headMad: "@invalid" })),
    },
  },
  { profiles: { ...report.profiles, latencies: [] } },
  { focused: report.focused.map((row) => ({ ...row, base: null })) },
  { latencies: consumers.map(() => metric("@invalid")) },
  { latencies: consumers.map((name) => ({ ...metric(name), base: 0 })) },
  { sizes: report.sizes.map((row) => ({ ...row, head: "@invalid" })) },
])("rejects invalid artifacts %j", async (updates) => {
  const api = vi.fn();
  await expect(publish({ ...report, ...updates }, run, api)).rejects.toThrow();
  expect(api).not.toHaveBeenCalled();
});

it("accepts a missing baseline only for newly introduced direct profiles", () => {
  const missing = (name) =>
    profiles.map((row) =>
      row.name === name ? { name, head: row.head, headMad: row.headMad, base: null } : row,
    );
  const show = (name) =>
    render({
      ...report,
      profiles: { sizes: missing(name), latencies: missing(name), workers: missing(name) },
    });
  expect(show("OAuth2Client (direct) · new")).toContain(
    "OAuth2Client (direct) · new | — | 110 B | —",
  );
  expect(() => show("JWT · new")).toThrow();
});

it("pairs fresh imports and compiler costs with fixed calibration labels", () => {
  const sample = { importMs: 2, constructUs: 120, totalSeconds: 0.4, files: 189 };
  const startup = {
    baseRoot: sample,
    headRoot: sample,
    headFocused: sample,
    baseStandalone: sample,
    headStandalone: sample,
    officialRoot: sample,
    officialCalendar: sample,
  };
  const text = render({ ...report, startup });
  expect(text).toContain("Calendar subpath · main | — | — | — | —");
  expect(text).toContain("Calendar subpath · PR | 2.00 ms | 120.00 µs | 0.40 s | 189");
  expect(text).toContain("`@googleapis/calendar` | 2.00 ms");
  expect(render({ ...report, startup: { ...startup, baseFocused: sample } })).toContain(
    "Calendar subpath · main | 2.00 ms",
  );
  for (const invalid of [
    { files: 1.5 },
    { importMs: "@invalid" },
    { constructUs: 0 },
    { totalSeconds: Infinity },
  ])
    expect(() =>
      render({ ...report, startup: { ...startup, officialRoot: { ...sample, ...invalid } } }),
    ).toThrow();
});
