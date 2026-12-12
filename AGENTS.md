**do not use any or unknown types instead add proper typings in respect package src/types or src/types/* based on need**

**Always Verify what you change and fixes you do not just suggest and add things**
**Always Respond the Research and Request based on the proper knowledge and research for the request and need and respond in points and small explanation and if there is need of change then result the table what , where , why , and what it help, what it fix in easy understandable way**
**Generate Artifact Report in case of report based fix and will work based on that and implement one by one like we are doing**

## This repository

ocpp-ws-io is a TypeScript toolkit for OCPP-J 1.6, 2.0.1 and 2.1.

- **What ships.** An RPC client and server, a browser client, clustering, framework bindings, smart charging, a version-translating proxy and the `ocpp` CLI, all in one npm package (`packages/ocpp-ws-io`).
- **The rest of the monorepo.** `ocpp-ws-board` (monitoring UI), `apps/docs` (docs site) and `apps/backend` (sample CSMS).
- **Tooling.** Bun workspaces, Turborepo, Biome and Vitest.

## Read before working

1. [.agents/INTENT.md](.agents/INTENT.md): what the library is for, its goals and non-goals.
2. [.agents/RULES.md](.agents/RULES.md): the rules above, spelled out. What agents must and must not do.
3. [.agents/DESIGN.md](.agents/DESIGN.md): the architecture and the decisions behind it.
4. [.agents/BRAIN.md](.agents/BRAIN.md): from a task to its skill, files, tests and docs.

## Skills

Project skills live in `.claude/skills/<name>/SKILL.md`. Claude Code loads them by name. Other agents should read the file when the task matches.

| Skill | Use when |
| --- | --- |
| [verify-change](.claude/skills/verify-change/SKILL.md) | Before calling any change done. Covers the commands and the red-then-green proof |
| [write-tests](.claude/skills/write-tests/SKILL.md) | Writing or fixing a test |
| [ocpp-protocol](.claude/skills/ocpp-protocol/SKILL.md) | Any change to behaviour on the wire |
| [typescript-strict](.claude/skills/typescript-strict/SKILL.md) | Types, overloads, options, exports |
| [node-library-security](.claude/skills/node-library-security/SKILL.md) | Auth, TLS, input limits, error text, logging, dependencies |
| [resource-leaks](.claude/skills/resource-leaks/SKILL.md) | Timers, listeners, sockets, maps, buffers, shutdown |
| [audit-report](.claude/skills/audit-report/SKILL.md) | An audit, review or bug list to check and fix |
| [docs-sync](.claude/skills/docs-sync/SKILL.md) | Behaviour users can notice changed |
| [release](.claude/skills/release/SKILL.md) | Preparing a release |

## Commands

Run these from `packages/ocpp-ws-io`. On some Windows machines, Smart App Control blocks the `node_modules/.bin` shims; these `node` forms always work.

| Check | Command |
| --- | --- |
| Types | `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json`, then the same with `-p tsconfig.test.json` |
| Lint and format | `node ../../node_modules/@biomejs/biome/bin/biome check --write src` |
| Tests | `node node_modules/vitest/vitest.mjs run [file] [-t name]` |
| Build | `bun run build` |
| As CI runs it (repository root) | `bun run typecheck`, `bun run build --filter='!docs'`, `bun run test` |

## Done means

- The checks in [verify-change](.claude/skills/verify-change/SKILL.md) pass, and the reply says which ran.
- A bug fix has a regression test that fails without the fix.
- The docs and the CHANGELOG describe any change users can notice.
- Nothing is committed, tagged or pushed. The reply gives the commit message text.

## Community

- **Code of conduct.** Agents follow [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) in anything they write for others to read: issues, pull request text, review comments.
- **Contributing.** [CONTRIBUTING.md](CONTRIBUTING.md) is the human workflow.
- **Security.** Vulnerabilities go through [SECURITY.md](SECURITY.md), never a public issue.

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->
