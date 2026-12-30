# Measuring package size and Calendar requests

CI compares the main commit at the time of the pull request event with the proposed merge of that commit and the PR head. This keeps unrelated changes on main in both builds. The job summary and a single updated PR comment show the exact base and head commits, size deltas and timing deltas. The report is skipped if either commit has changed by the time it is ready. The existing bundle budgets still apply.

## Choose a bundle

For one service, start with its standalone package or a factory from a subpath, such as
`import { classroom } from "googleapis-fetch/classroom"`. For any supported service you can
also import the versioned namespace, for example `import { classroom_v1 } from "googleapis-fetch"`,
and call `new classroom_v1.Classroom({ version: "v1" })`. Use `google.classroom("v1")` if you need
shared defaults from `google.options()`. That object keeps the other factories in the bundle.

The PR report compares all three import styles for Classroom, Drive Activity and OAuth2.
Each consumer exports constructed clients. Check the “All three” rows when using these services
together. They measure one bundle so shared request code counts once.

In the [14-client comparison](https://github.com/ponharu/googleapis-fetch/pull/67#issuecomment-8187551385),
the standalone Calendar example was about 3.6 kB compressed with either esbuild or Bun.
The aggregate example was about 11.1 kB. These are measurements of that revision.
Measure your own application because bundlers differ in how they remove unused code.

The comparison below includes client construction. Reuse a service instance for repeated
requests with the same configuration. Keep per-user credentials isolated and avoid changing
global defaults in a shared Worker.

## Compare two revisions

Use two trusted checkouts on the same machine. To reproduce CI, use the main commit and the proposed merge shown in the comment. Set `BASE` and `HEAD` to their absolute paths. Use Node 24 and the Bun version in the head checkout's `packageManager` for both builds.

```sh
(cd "$BASE" && bun install --frozen-lockfile --ignore-scripts && bun run build) &&
(cd "$HEAD" && bun install --frozen-lockfile --ignore-scripts && bun run build) &&
(cd "$HEAD" && node scripts/measure.mjs "$BASE" "$HEAD" results.json)
```

Read `results.json` in the head checkout. Each row pairs the two revisions. A larger head value means more bytes or more time per request.

- **Package sizes** measure gzip bytes for each complete public browser ESM entry point, bundled and minified by esbuild targeting ES2022. These sizes exclude declarations, helpers and npm packaging.
- **Service consumer sizes** compare the three import styles above using the public package exports. A missing baseline means the subpath was unavailable on main.
- **Calendar consumer sizes** measure gzip bytes for one minified browser ESM function that lists events. Compare the standalone Calendar import with `google.calendar` from the aggregate package within each bundler. Differences between esbuild and Bun can reflect how much unused code they remove and their target defaults.
- **Latencies** measure the same four consumer bundles in one Node process. Bun and esbuild label the bundlers. Each call creates a client, builds a request and parses ten events from an in-memory Fetch response. The harness checks the request and response before timing. After eight warm-up rounds, the report shows the median of 32 round averages in microseconds per call, with 500 sequential calls per round. The ± value is the median absolute deviation of the round averages, which describes spread around the median. Consumer order rotates and each revision runs first equally often.

Timing is informational. Repeat measurements before interpreting small changes, since compilation, garbage collection and machine load affect the results. The comparison excludes authentication, network traffic and startup. It does not predict browser runtime or end-to-end API latency.

## Scheduled Calendar benchmark

Run these commands after installing the locked dependencies.

```sh
bun run build
node scripts/runtime.mjs bundle
node scripts/benchmark.mjs
```

The bundle check measures the full minified browser ESM entry points with gzip. The budgets are 30 KiB for Calendar and 100 KiB for the aggregate package. The check rejects Node imports and helper pagination code.

The benchmark builds the same event-list function against four packages. esbuild targets Node 22 CommonJS with minification and leaves built-in modules to Node. The gzip column measures only the code needed by the bundled consumer. It is different from a full browser entry point or an npm archive.

Each call creates a client and requests ten synthetic events from a loopback HTTP server. One warm-up round precedes nine measured rounds. Client order rotates. The timing column is the median of per-round mean latencies over 50 sequential calls. This includes local HTTP and JSON handling. It excludes authentication, cold starts and Google network latency.

See [benchmark runs](https://github.com/ponharu/googleapis-fetch/actions/workflows/benchmark.yml) for results. Compare runs on the same machine with the same dependency versions. Timing is informational and does not gate pull requests.
