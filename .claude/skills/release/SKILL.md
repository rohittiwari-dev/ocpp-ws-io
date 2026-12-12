---
name: release
description: Use when preparing an ocpp-ws-io release (patch, minor, major or prerelease). Covers choosing the version, every file the version lives in, the hand-written CHANGELOG format, the docs changelog, the checks, and the release steps the maintainer runs. Agents prepare the release; the maintainer commits, tags and pushes.
---

# Prepare a release

The agent prepares everything and stops before any commit. The maintainer commits, tags and pushes.

## Choose the version

| Release | When |
| --- | --- |
| Patch `x.y.Z` | Fixes. A fix that changes behaviour for safety is allowed, under "Changed" |
| Minor `x.Y.0` | New options, features or exports. Changes that can break users come with an upgrade guide |
| Major `X.0.0` | Removing or breaking public API, or raising the Node.js floor |
| Prerelease `x.y.z-beta.N`, `-rc.N`, `-alpha.N` | Published under the npm dist-tag of the same name |

## Files to change

| File | Change |
| --- | --- |
| `packages/ocpp-ws-io/package.json` | `version`. The publish workflow also copies it from the tag; keep them equal |
| `packages/ocpp-ws-io/src/core/util.ts` | `PKG_VERSION`. The workflow does not set this, and the build compiles it in. Bump it in source before tagging |
| `packages/ocpp-ws-io/CHANGELOG.md` | The new entry, at the top |
| `apps/docs/CHANGELOG.md`, `apps/docs/package.json` | An entry and a version bump, when the docs changed |
| `README.md` and docs install lines | Only when moving between a prerelease tag (`@beta`) and stable |

The `.changeset` folder exists, but this package's releases are written by hand. Do not run `bun run version`.

## CHANGELOG format

```markdown
## v3.1.1 - Short title of what matters (2026-12-12)

One paragraph. Say where the changes came from, and name each change that can affect users' code or peers.

### Changed

- **What users now see, in one sentence.** What was wrong before, and its consequence. What happens now, with codes, defaults and options. Which classes it applies to (`OCPPClient`, `BrowserOCPPClient`, the server's connections).

### Added

- **New thing.** What it does, its default, where it is available.

### Fixed

- **What now works.** What failed before, and the consequence a user saw. What happens now.
```

Write for users. Name options, events and codes in backticks, and leave out internal file names.

## Checks

1. From the repository root: `bun run typecheck`, `bun run build --filter='!docs'`, `bun run test`.
2. Grep the built `dist` for the new version string.
3. Rerun the repro scripts of any report this release closes.

## Hand-off to the maintainer

- **Commit messages.**
  - Conventional Commits.
  - One `fix:` or `feat:` commit for the code, tests and docs.
  - Then `chore: release ocpp-ws-io X.Y.Z` for the changelogs and version files.
- **Steps:**
  1. Push `main`.
  2. `git tag vX.Y.Z`.
  3. `git push origin vX.Y.Z`.
- **What the tag starts.** The publish workflow (`.github/workflows/publish.yml`):
  - checks the tag is on `main`;
  - installs, runs the tests and builds;
  - picks the dist-tag from the version;
  - copies the version into `package.json`;
  - runs `npm publish --provenance`.
