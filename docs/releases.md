# Package releases

Run `bun run release:rehearse` with Node 24 after `bun install --frozen-lockfile`.
The rehearsal runs multi-semantic-release against a disposable local Git remote with
synthetic workspaces and no publishing plugins. It checks first versions, a no-op,
a service fix, a partial release, a shared feature and a breaking change.
It cannot check npm ownership or GitHub permissions.

## Release baseline

All 12 public packages started at [1.0.0](https://github.com/ponharu/googleapis-fetch/tree/googleapis-fetch@1.0.0).
The following steps document how to establish the initial tags and recover missing releases.

1. Pick one reviewed commit on main. In a disposable checkout of that commit, run
   `bun install --frozen-lockfile`, `bun run verify` and `bun run release:rehearse`.
   Record the commit SHA. Confirm that npm grants the owner publishing rights
   for the scope and that the unscoped name is available or owned by the same account.
2. Use `npm login` and verify the account with `npm whoami`. Have two-factor authentication
   ready. Publish only the 11 service directories listed in `scripts/packages.ts` and
   `packages/googleapis-fetch`. The workspace root, auth and core stay private.
   For each public package, from **its own directory**, run
   `npm version 1.0.0 --no-git-tag-version --ignore-scripts --workspaces=false`,
   then `npm pack --dry-run --ignore-scripts --workspaces=false`.
   Check the name, version, license, README, modules and declarations before running
   `npm publish --access public --ignore-scripts --workspaces=false`.
   Discard the local manifest edits after publication.
3. For every successful publish verify `npm view <name>@1.0.0 dist.integrity` and
   `npm view <name> dist-tags.latest`. Create and push the exact tag `<name>@1.0.0`
   at the recorded SHA. Examples are `@ponharu/googleapis-fetch-drive@1.0.0` and
   `googleapis-fetch@1.0.0`. Check that all 12 tags are reachable from main.
4. Configure [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/)
   for **each** package. Select GitHub Actions, owner `ponharu`, repository
   `googleapis-fetch`, workflow filename `release.yml`, and no environment.
   Use GitHub-hosted runners with Node 24 and npm 11.5.1 or newer. Grant the
   workflow permission to create release tags and GitHub releases.
   Enable direct npm publication. Register each publisher close to its first
   automated publication. An unvalidated configuration expires after two days.
   Recreate expired configurations before running a release.

   No npm token is required. Review commits since the latest tags before
   merging to main, since each push triggers a release check.

## Version decisions

Each package starts from its own most recent tag. A fix or performance improvement
bumps the patch version, a feature bumps the minor version, and a breaking change
marked with `!` or a `BREAKING CHANGE:` footer bumps the major version.
Use a release-bearing commit title for changes to shipped code. A service change
also affects the aggregate. Changes to bundled core or auth, the build script or
the manifest generator apply to all clients. Documentation alone requires no release.

## Recover a partial release

Pause automatic publishing while reconciling the failed run. Record each package,
intended version and source SHA. Check npm, Git tags and GitHub releases independently.
A tag can exist before npm accepts the tarball.

- If npm has the intended version, verify its integrity and source before restoring
  any missing tag at the original SHA or recreating missing GitHub release notes.
  Never republish that version or move a tag for a published version.
- If the tag exists but the version is absent from npm, confirm the registry result
  and the tag SHA. Complete that package manually from the exact tagged source
  using the procedure above with the intended version. Verify npm before resuming.
- If both are absent, retry only the missing initial packages or, for an automated
  run, fix the cause and retry the workflow. Existing package tags remain the
  starting points, so already released packages do not bump again for the same commits.
- If the published bytes are incorrect, preserve the released version and publish a
  corrective change with a new version. Resolve any tag or ownership discrepancy
  before resuming automation.

## Verify npm publication

After the publish job, a separate read-only job checks the stable tags at the workflow commit.
It also applies the release path rules to identify packages that should have received a tag.
A run superseded by a newer main commit can report missing tags. Check the following run
for the outstanding packages before taking any recovery action.

The check compares the exact npm version, source commit, provenance metadata, runtime
dependencies, downloaded tarball integrity and `latest`. Registry mismatches are retried
at 30-second intervals up to 20 times. The job summary distinguishes a delayed tag from
a missing version. If a published version is correct but `latest` differs, inspect
`npm view <name> dist-tags` and subsequent releases before correcting the tag. Rerun only
the verification job to check propagation. The check never publishes or changes tags.
