# Measuring Calendar clients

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
