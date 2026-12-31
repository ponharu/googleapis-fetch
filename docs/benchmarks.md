# Measuring package size, startup, type checking and requests

CI compares the main commit at the time of the pull request event with the proposed merge of that commit and the PR head. This keeps unrelated changes on main in both builds. The job summary and a single updated PR comment show the exact base and head commits, changes in size, startup, type checking, latency and peak memory. The report is skipped if either commit has changed by the time it is ready. The existing bundle budgets still apply.

## Choose a bundle

For one service, start with its standalone package or a factory from a subpath, such as
`import { classroom } from "googleapis-fetch/classroom"`. For any supported service you can
also import the versioned namespace. Its constructor already selects the API version.

```ts
import { classroom_v1 } from "googleapis-fetch";

export const client = new classroom_v1.Classroom({});
```

Use `google.classroom("v1")` if you need
shared defaults from `google.options()`. That object keeps the other factories in the bundle.

The PR report compares all three import styles for Classroom, Drive Activity and OAuth2.
Each consumer exports constructed clients. Check the “All three” rows when using these services
together. They measure one bundle so shared request code counts once.

In the [14-client comparison](https://github.com/ponharu/googleapis-fetch/pull/67#issuecomment-8187551385),
the standalone Calendar example was about 3.6 kB compressed with either esbuild or Bun.
The aggregate example was about 11.1 kB. These are measurements of that revision.
Measure your own application because bundlers differ in how they remove unused code.

In the esbuild comparison at `972bee7`, a new standalone client measured 4,078 gzip bytes
without auth and 4,090 with a string API key. Using `auth.OAuth2` took 8,521 bytes and
`auth.JWT` took 8,520. Both retained the shared auth object, including GoogleAuth and JWT.
Using `Auth.OAuth2` with `calendar_v3.Calendar` from the aggregate package retained those
classes too (8,626 bytes). The exported OAuth2 class also carries its public methods, including
ID token verification, even when a consumer only sets credentials.

For a standalone OAuth client, import the constructor directly so a bundler can
drop unused JWT and GoogleAuth code. The direct import is also available on the
aggregate package and its service subpaths.

```ts
import { calendar, OAuth2Client } from "@ponharu/googleapis-fetch-calendar";

export function createCalendar(accessToken: string) {
  const auth = new OAuth2Client();
  auth.setCredentials({ access_token: accessToken });
  return calendar({ version: "v3", auth });
}
```

Reuse a service instance for repeated requests with the same configuration. Keep per-user credentials isolated and avoid changing
global defaults in a shared Worker.

## Compare two revisions

Use two trusted checkouts on the same machine. To reproduce CI, use the main commit and the proposed merge shown in the comment. Set `BASE` and `HEAD` to their absolute paths. Use Node 24 and the Bun version in the head checkout's `packageManager` for both builds.

```sh
(cd "$BASE" && bun install --frozen-lockfile --ignore-scripts && bun run build) &&
(cd "$HEAD" && bun install --frozen-lockfile --ignore-scripts && bun run build) &&
(cd "$HEAD" && node scripts/measure.mjs "$BASE" "$HEAD" results.json)
```

Read `results.json` in the head checkout. Each row pairs the two revisions. A larger head value means more bytes, more time per request or higher peak memory.

- **Package sizes** measure gzip bytes for each complete public browser ESM entry point, bundled and minified by esbuild targeting ES2022. These sizes exclude declarations, helpers and npm packaging.
- **Service consumer sizes** compare the three import styles above using the public package exports. A missing baseline means the subpath was unavailable on main.
- **Calendar consumer sizes** measure gzip bytes for one minified browser ESM function that lists events. Compare the standalone Calendar import with `google.calendar` from the aggregate package within each bundler. Differences between esbuild and Bun can reflect how much unused code they remove and their target defaults.
- **Calendar consumer latencies** measure the same four consumer bundles in one Node process. Bun and esbuild label the bundlers. Each call creates a client, builds a request and parses ten events from an in-memory Fetch response. The harness checks the request and response before timing. After eight warm-up rounds, the report shows the median of 32 round averages in microseconds per call, with 500 sequential calls per round. The ± value is the median absolute deviation of the round averages, which describes spread around the median. Consumer order rotates and each revision runs first equally often.

## Calendar startup and TypeScript

The same comparison writes a `startup` section in `results.json`. It links each built package
into a separate temporary consumer and resolves the public ESM import. Compare
`googleapis-fetch` (Root), `googleapis-fetch/calendar` (Focused) and
`@ponharu/googleapis-fetch-calendar` (Standalone). A dash means the subpath was absent
on main. Both official clients come from the head checkout's locked dependencies and
are measured once per comparison.

Each sample starts a new Node process. The harness times the dynamic import and then
the first Calendar v3 factory call separately, checks for the events list method and
exits without sending a request. The table shows medians over six rounds, reversing
order each round. Import time includes module resolution and evaluation. It excludes
process startup. Files may already be cached by the operating system.

After a warm-up, the compiler runs in four fresh processes per consumer with the head checkout's
TypeScript and Node types. The strict NodeNext consumer lists ten events and reads
their IDs. It is never executed. The report shows the median total time and file count
from `tsc --noEmit --extendedDiagnostics`. The total includes resolving, parsing and
binding declarations and checking the consumer. `skipLibCheck` skips checking declaration
bodies. Files include standard libraries and dependencies. These figures do not estimate
editor latency or incremental builds.

For example, comparing the built packages at `625d98f` with the pinned clients using
Node 24 and TypeScript 5.9.3 gave the following medians (three compiler samples in this earlier run).

| Calendar import                    |    Import | First client | tsc total | Files |
| ---------------------------------- | --------: | -----------: | --------: | ----: |
| googleapis-fetch                   |   4.87 ms |    100.56 µs |    0.24 s |   211 |
| @ponharu/googleapis-fetch-calendar |   1.21 ms |     83.33 µs |    0.21 s |   186 |
| googleapis 191.0.0                 | 255.85 ms |     80.98 µs |    2.27 s |  1168 |
| @googleapis/calendar 20.2.0        |  30.02 ms |     58.19 µs |    0.23 s |   230 |

Use `625d98f` as the base in the commands above to repeat this comparison with a head
that includes the harness and the Calendar subpath. The official aggregate covers a
different set of services. Timing varies with machine load and is informational.
Compare import and construction separately from the warm request tables.

## Gmail forwarding

Each revision forwards the same 8 MiB synthetic message through the built Gmail helper and
client to an in-memory Fetch response. The harness alternates revision order and runs each
sample in a fresh Node process. It records peak resident memory (RSS) in KiB immediately
after sending, then checks the attached bytes against the original. The report converts
the median of three peaks per revision to MiB. On Linux the sample comes from
`VmHWM` in `/proc/self/status` to exclude memory inherited before exec. Other platforms
use Node’s `process.resourceUsage().maxRSS`.

This measures the whole process, including Node startup, input construction, MIME encoding
and JSON serialization. The input and outgoing request still occupy memory. Garbage
collection and the allocator can change the peak between runs. Treat the difference as
informational. It cannot isolate helper allocations or predict deployed Worker memory.
No Google request is sent.

## Authentication and reuse

The second Calendar comparison uses esbuild and injects Fetch per call so all clients can use
the same transport. Compare rows within this table. A new client constructs both the service
and any credential object on each call. A reused client keeps both across calls. API keys use
the query string. OAuth2 and JWT use synthetic cached access tokens. The harness validates the
outgoing URL, authorization header and parsed events in Node before timing. It measures the
cached request path only, excluding JWT signing, token exchange and refresh. The direct
OAuth2Client rows omit the baseline when the earlier version lacks that export.

Node and local Workers run the same bundles, eight warm-up rounds and 48 measured rounds of
500 calls each. Both use the median and spread described above. Each revision and profile
has a separate Miniflare Worker without Node compatibility. The host times one dispatch per
batch through receipt of the final result, so the per-call average includes a share of local
dispatch and response overhead. Workers use in-memory responses and reject outbound requests.

Timing is informational. Repeat measurements before interpreting small changes, since compilation,
garbage collection and machine load affect the results. These measurements exclude cold starts
and Google network traffic. They do not predict deployed Worker CPU time or end-to-end API latency.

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
