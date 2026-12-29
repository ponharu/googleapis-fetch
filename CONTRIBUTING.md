# Contributing

Use the Bun version in package.json and Node.js 24. Install with
`bun install --frozen-lockfile --ignore-scripts` and run `bun run verify`.
To install the optional Git hooks, run `bun run hooks`.

- Keep changes focused. Add a regression test with a mock Fetch implementation.
- Use Web APIs in shipped code. No credentials or real user data belong in fixtures.
- Run `bun run format` before submitting a pull request.
- Give pull requests a Conventional Commit title, for example
  `fix(calendar): preserve repeated query parameters`. The title becomes
  the squash commit. Flag breaking API changes with `!` and explain migration.
- Keep generated files reproducible. Change their generator or inputs first.
- Report security issues privately as described in [SECURITY.md](SECURITY.md).
