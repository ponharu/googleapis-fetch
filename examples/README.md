# Run a Calendar request offline

The [shared client](calendar.ts) checks the request method, path and page size, then supplies a
synthetic response through the client's Fetch option. No Google account or credentials are needed.
The examples import the workspace source directly. No npm package installation is required for the clients.

From the repository root, install dependencies and bundle both entry points as ES modules.

```sh
bun install --frozen-lockfile --ignore-scripts
bun run esbuild examples/cli.ts examples/worker.ts --bundle --format=esm --target=es2022 --outdir=.cache/examples
```

## Node.js, Bun and Deno

Run the same [command-line example](cli.ts) with any of these commands. Each prints `["Demo event"]`.

```sh
node .cache/examples/cli.js
bun .cache/examples/cli.js
deno run --no-config .cache/examples/cli.js
```

## Cloudflare Workers

With Wrangler installed, start the [Worker](worker.ts) locally.

```sh
wrangler dev .cache/examples/worker.js --local --port 8787 --compatibility-date 2025-01-01
```

In another terminal, run `curl http://localhost:8787/`. The response is `["Demo event"]`.

## Adapt the example

For a real request, replace the source import with the package import in the
[quickstart](../README.md), remove the synthetic `fetch` function and pass an
[auth client](../docs/auth.md) for the current user. Keep the example Worker local.
Authenticate callers and isolate their credentials before exposing calendar data over HTTP.

Run `bun run typecheck` and `bun run test test/examples.test.ts` to check both entry points.
