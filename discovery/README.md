# Updating Google Discovery definitions

The generator reads [Google Discovery](https://developers.google.com/discovery/v1/using)
REST documents for the services listed in [API coverage](../docs/coverage.md).
Snapshots retain the revision, type structure and routing data. Descriptions, examples
and other fields that do not contribute to the client are omitted.

The build-time [generator](../scripts/generator.ts) accepts Discovery data in memory.
The [repository script](../scripts/discovery.ts) selects services and versions, fetches
documents and writes the generated sources and reports. To add a focused service,
register it in `scripts/services.ts` with `standalone: false` and add the matching
export to `packages/googleapis-fetch/package.json`.

- Run `bun scripts/discovery.ts` to regenerate clients and coverage offline.
- Run `bun scripts/discovery.ts --check` to fail on stale generated outputs.
- Run `bun scripts/discovery.ts --upstream` to compare the snapshots with Google.
  The weekly and manual workflow uses this read-only mode. Review failed jobs for
  changes to revisions, schema counts or operations.
- Run `bun scripts/discovery.ts --update` to refresh snapshots and clients together.
  Run `bun run build` and `node scripts/routes.mjs --write` after updating snapshots
  or googleapis. Refresh the declaration comparison with `node scripts/compare-types.mjs --write`.
  Review the route matrix and declarations, run `bun run verify` and submit
  the changes for review.
