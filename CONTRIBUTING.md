# Contributing to ocpp-ws-io

Thank you for considering a contribution to **ocpp-ws-io**. Every fix, test and doc page makes OCPP development better for everyone.

Please read our [Code of Conduct](CODE_OF_CONDUCT.md) before taking part. Report security problems as [SECURITY.md](SECURITY.md) describes, never in a public issue.

## Table of Contents

- [Repository layout](#repository-layout)
- [Development setup](#development-setup)
- [How to contribute](#how-to-contribute)
- [Pull request process](#pull-request-process)
- [Commit convention](#commit-convention)
- [Code style](#code-style)
- [Testing](#testing)
- [Documentation](#documentation)
- [Working with AI agents](#working-with-ai-agents)
- [Release process](#release-process)

## Repository layout

A monorepo with [Bun](https://bun.sh/) workspaces and [Turborepo](https://turbo.build/):

```
ocpp-ws-io/
├── packages/
│   ├── ocpp-ws-io/       # The library: client, server, browser client, adapters,
│   │                     # framework bindings, plugins, smart-charge, proxy, ocpp CLI
│   └── ocpp-ws-board/    # Monitoring UI and backend integration
├── apps/
│   ├── docs/             # Documentation site (MDX in content/docs)
│   └── backend/          # Sample CSMS built on the library
├── .agents/              # Intent, design, rules and brain map for AI agents
└── .claude/              # Claude Code settings, hooks and project skills
```

## Development setup

### Prerequisites

- **Node.js** 20 or later (CI tests 20, 22, 24 and 26)
- **Bun** at the version in the root `package.json` (`packageManager`)
- **Git**

### Setup

```bash
git clone https://github.com/<your-username>/ocpp-ws-io.git
cd ocpp-ws-io
bun install
bun run build
bun run test
```

### Useful commands

| Command (repository root) | What it does |
| --- | --- |
| `bun run build` | Build every package |
| `bun run test` | Run every package's tests |
| `bun run typecheck` | Type-check every package |
| `bun run check` | Biome: format, lint and organize imports, with fixes |
| `bun run build --filter=docs` | Build the docs site |

| Command (`packages/ocpp-ws-io`) | What it does |
| --- | --- |
| `bun run test` | The library's tests |
| `bun run test:watch` | Watch mode |
| `bun run test:coverage` | Tests with coverage |
| `bun run typecheck` | Source, tests and module augmentation |
| `bun run build` | Build, then verify `dist` and the published types |
| `node scripts/generate-types.js` | Regenerate `src/generated` from the OCPP schemas |

On Windows, if Smart App Control blocks a tool started through `node_modules/.bin`, call it through `node` instead, for example `node node_modules/vitest/vitest.mjs run`.

## How to contribute

### Reporting bugs

[Open a bug report](https://github.com/rohittiwari-dev/ocpp-ws-io/issues/new?template=bug_report.yml) with:

- What happened, and what you expected.
- Steps or a script to reproduce it.
- Your environment: Node.js version, OS, ocpp-ws-io version and OCPP version.

### Suggesting features

[Open a feature request](https://github.com/rohittiwari-dev/ocpp-ws-io/issues/new?template=feature_request.yml) with the problem, your proposed solution and the alternatives you considered.

### Submitting code

1. Check the existing issues. Your idea may already be tracked.
2. For a significant change, open an issue first, so we can agree on the approach before you invest time.
3. Fork the repository and branch from `main`.
4. Write the change with its tests and docs.
5. Open a pull request.

## Pull request process

### Branch names

| Prefix | Use |
| --- | --- |
| `feat/` | New features |
| `fix/` | Bug fixes |
| `docs/` | Documentation |
| `refactor/` | Refactoring |
| `test/` | Tests |
| `chore/` | Maintenance |

Examples: `feat/ocpp21-certificate-mgmt`, `fix/reconnect-race-condition`, `docs/redis-adapter-guide`.

### Checklist

- [ ] `bun run typecheck`, `bun run build` and `bun run test` pass.
- [ ] A bug fix has a regression test that fails without the fix.
- [ ] New behaviour has tests, including the failure paths.
- [ ] Docs describe any behaviour users can notice (`apps/docs/content/docs`, and the TSDoc in `src/types`).
- [ ] Wire behaviour matches the OCPP specification for each affected version.
- [ ] No new `any` or `unknown` types, and no new runtime dependency without discussion.
- [ ] Commits follow the [commit convention](#commit-convention).

### Review

A maintainer reviews the pull request and may ask for changes; please push them as new commits. The maintainer merges approved pull requests, and they ship in the next release.

## Commit convention

We use [Conventional Commits](https://www.conventionalcommits.org/). Commitlint checks each message (`commitlint.config.js` lists the allowed types).

```
<type>(<scope>): <description>

[optional body]

[optional footer(s)]
```

| Type | Use |
| --- | --- |
| `feat` | A new feature |
| `fix` | A bug fix |
| `docs` | Documentation only |
| `refactor` | Code change that neither fixes a bug nor adds a feature |
| `test` | Tests only |
| `perf` | Performance |
| `chore` | Build, dependencies, tooling |
| `ci` | CI configuration |

Scopes name the area: `client`, `server`, `browser`, `types`, `redis`, `smart-charge`, `proxy`, `cli`, `docs`.

```
feat(server): add OCPP 2.1 DataTransfer support
fix(client): reject queued calls when reconnecting gives up
docs: update clustering guide with node-redis example
test(server): add mTLS handshake test cases
```

The pre-commit hook runs Biome, formatting and the tests.

## Code style

- **TypeScript, strict.** Source compiles with `strict`, `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess`.
- **Biome** formats and lints: 2 spaces, double quotes, 80 columns. Run `bun run check`.
- **No `any`, no `unknown`.** Add a named type in `packages/ocpp-ws-io/src/types/`; `JsonValue` covers raw JSON. A catch parameter may be `unknown`.
- **Generated code.** Never edit `src/generated/` by hand. Change the schemas or the generator, then regenerate.
- **Naming.** `camelCase` for variables and functions, `PascalCase` for classes and types.
- **Public API.** Every export gets a TSDoc comment. Editors show it.

## Testing

Tests use [Vitest](https://vitest.dev/). Write tests for:

- Every new public API, including its failure paths.
- Every bug fix: a regression test that fails without the fix.
- Type-level promises, in `test/types/*.test-d.ts` with `expectTypeOf`.

Tests run real servers on port 0, clean up in `afterEach`, and never depend on machine speed. [`.claude/skills/write-tests`](.claude/skills/write-tests/SKILL.md) has the patterns.

## Documentation

When behaviour users can notice changes, update in the same pull request:

- The page that describes it in `apps/docs/content/docs`.
- The option tables in `api-reference.mdx`.
- The TSDoc in `src/types`.

## Working with AI agents

This repository is set up for AI coding agents:

- **[AGENTS.md](AGENTS.md)** holds the maintainer's rules, the commands and the skill index. Every agent starts here.
- **[.agents/](.agents/)** holds the intent, the design, the rules and a brain map from tasks to files, tests and docs.
- **[CLAUDE.md](CLAUDE.md)** and **[.claude/](.claude/)** hold Claude Code's project settings, hooks and skills.

If you use an agent, you are responsible for its output: review it, run the checks, and make sure its claims are true. Say in the pull request when an agent wrote a substantial part of it.

## Release process

Maintainers release by pushing a tag:

1. Update `packages/ocpp-ws-io/CHANGELOG.md` (written by hand), the `version` in `packages/ocpp-ws-io/package.json`, and `PKG_VERSION` in `src/core/util.ts`.
2. Commit, push `main`, then push the tag: `git tag vX.Y.Z && git push origin vX.Y.Z`.
3. The [publish workflow](.github/workflows/publish.yml) checks that the tag is on `main`, then builds, tests and publishes to npm with provenance.
4. Prerelease tags (`vX.Y.Z-beta.N`, `-rc.N`, `-alpha.N`) publish under the matching npm dist-tag.

Only maintainers create releases. If you think a release is needed, open an issue.

---

Thank you for helping make **ocpp-ws-io** better! 💚
