# Brain map

This is where an agent finds things. Use it to go from a task to the right skill, files, tests and docs without reading the whole repository. Paths are relative to `packages/ocpp-ws-io` unless they start at the repository root.

## Read order

1. [AGENTS.md](../AGENTS.md): the maintainer's rules and the command table.
2. [INTENT.md](INTENT.md): what the library is for, and its goals and non-goals.
3. [RULES.md](RULES.md): what agents must and must not do.
4. [DESIGN.md](DESIGN.md): the architecture.
5. This file, then the skill the task routes to.

## Task router

| Task | Skill | Start in | Prove with |
| --- | --- | --- | --- |
| Fix a reported bug | [verify-change](../.claude/skills/verify-change/SKILL.md), [write-tests](../.claude/skills/write-tests/SKILL.md) | The module from the table below | A regression test that fails without the fix |
| Work from an audit, review or bug list | [audit-report](../.claude/skills/audit-report/SKILL.md) | `artifacts/<topic>/REPORT.md` | Repro scripts against `dist`, plus regression tests |
| Change OCPP behaviour (frames, errors, reconnect, security profiles) | [ocpp-protocol](../.claude/skills/ocpp-protocol/SKILL.md) | `client/`, `server/upgrade/`, `core/util.ts` | The spec text, then tests |
| Add or change a type, overload or option | [typescript-strict](../.claude/skills/typescript-strict/SKILL.md) | `types/`, `core/options.ts` | `tsc` with both configs, `test/types/*.test-d.ts`, `test/editor-suggestions.test.ts` |
| Anything touching auth, TLS, input limits, logging or dependencies | [node-library-security](../.claude/skills/node-library-security/SKILL.md) | `server/upgrade/`, `server/tls.ts`, `client/ws-options.ts` | Negative tests: the bad input is refused |
| Timers, listeners, maps, sockets or shutdown | [resource-leaks](../.claude/skills/resource-leaks/SKILL.md) | `client/reconnect.ts`, `server/server.ts` `_doClose`, `server/sessions.ts` | Counts that return to zero, and `close()` that returns |
| Write or fix tests | [write-tests](../.claude/skills/write-tests/SKILL.md) | `test/` | The test fails without the fix |
| A behaviour change users will notice | [docs-sync](../.claude/skills/docs-sync/SKILL.md) | `apps/docs/content/docs/ocpp-ws-io/` | Docs build, and the page text matches the code |
| Prepare a release | [release](../.claude/skills/release/SKILL.md) | `CHANGELOG.md`, `package.json`, `src/core/util.ts` | Full suite, rebuilt `dist` |

## Modules, their promises, and where they are tested

| Module | Promise it keeps | Tests (`test/`) | Docs page |
| --- | --- | --- | --- |
| `client/outbound.ts` | Every call settles once. A settled call is never sent. Buffers are bounded | `client-close-settlement`, `offline-queue-overflow`, `ordering-backpressure`, `message-ordering`, `abort-listener-leak`, `audit-3-1-1` | `api-reference.mdx` |
| `client/inbound.ts` | A message ID is handled once. Every CALL gets exactly one answer | `client-duplicate`, `handler-grace`, `handler-signal-timeout`, `no-reply`, `message-id`, `rpc-error-replies`, `format-violation-code` | `api-reference.mdx` |
| `client/reconnect.ts`, `keepalive.ts` | Backoff per outage. Permanent close settles everything. A dead link is detected | `reconnect-backoff`, `client-lifecycle-holes`, `closing-event`, `close-awaits-answers` | `api-reference.mdx`, `browser-client.mdx` |
| `client/ws-options.ts` | The security profile matches the endpoint and credentials | `security-profile-auth`, `ws-opts`, `audit-3-1-1` (C1) | `security.mdx` |
| `server/upgrade/*`, `server.ts` `_handleUpgrade` | Only authenticated, admitted, well-formed connections register. The newest connection per identity wins | `handshake-*`, `identity-*`, `combine-auth`, `basic-auth-password-bytes`, `parse-basic-auth`, `max-connections`, `connection-bucket-gc`, `cors`, `unknown-route-auth`, `subprotocol-negotiation` | `security.mdx`, `routing.mdx` |
| `server/server.ts` `_doClose` | `close()` returns in bounded time and releases everything | `server-restart-lifecycle`, `close-awaits-answers`, `audit-3-1-1` (X1) | `api-reference.mdx` |
| `server/router.ts`, `radix-trie.ts` | Routes and middleware match in order | `routing`, `router-middleware`, `middleware*` | `routing.mdx`, `middleware.mdx` |
| `adapters/`, `server/presence.ts` | Cross-node calls reach the node that holds the connection | `adapter`, `cross-node-rpc`, `remote-rpc`, `presence-*`, `redis-*`, `replay-buffer-*` | `clustering.mdx` |
| `core/validation/` | Strict mode validates both directions against the bundled schemas | `validator*`, `strict-*`, `validation-inbound`, `standard-validators` | `type-safety.mdx` |
| `types/`, `generated/` | Typed per version. Editors suggest fields. Published types compile | `test/types/*.test-d.ts`, `editor-suggestions`, `types-published/`, `types-augmented/` | `type-safety.mdx`, `type-generation.mdx` |
| `browser/` | Same promises as the client, with no Node.js APIs | `browser-*` | `browser-client.mdx` |
| `plugins/` | A plugin's failure never breaks a connection | `plugin-*`, `plugins*`, `webhook-*` | `plugins.mdx` |
| `smart-charge/` | Allocations stay within the grid limit. A failing strategy never crashes the host | `test/smart-charge/` | `apps/docs/content/docs/smart-charge-engine/` |
| `proxy/` | Translation between versions preserves meaning | `test/proxy/` | `apps/docs/content/docs/protocol-proxy/` |
| `cli/`, `codegen/` | Generated code compiles. The simulator speaks the protocol | `test/cli/`, `test/codegen/`, `generate-types` | `apps/docs/content/docs/cli/` |

## Where things live

| Thing | Path |
| --- | --- |
| Option defaults and shared constants | `src/core/options.ts` |
| Errors and RPC error codes | `src/core/errors.ts`, `src/core/util.ts` |
| Package version string sent on the wire | `src/core/util.ts` `PKG_VERSION` |
| Public types | `src/types/*` |
| Generated types and their generator | `src/generated/*` (do not edit), `scripts/generate-types.js`, `src/codegen/` |
| Build checks | `scripts/verify-dist.js`, `test/types-published/` |
| Public API snapshot | `scripts/api-snapshot.mjs`, `scripts/api-baseline.json` |
| Library CHANGELOG | `packages/ocpp-ws-io/CHANGELOG.md` (written by hand) |
| Docs site pages and docs changelog | `apps/docs/content/docs/`, `apps/docs/CHANGELOG.md` |
| Local reports and repro scripts | `artifacts/<topic>/` (git-ignored) |
| CI | `.github/workflows/ci.yml`, `publish.yml`, `biome-check.yml`, `codeql.yml` |
| Agent settings and hooks | `.claude/settings.json`, `.claude/hooks/` |

## Knowledge sources

- **OCPP specifications.** OCA's OCPP-J 1.6, and Part 4 (OCPP-J) of 2.0.1 and 2.1, from openchargealliance.org. Quote the section you rely on.
- **Past decisions.** `CHANGELOG.md` explains why behaviour changed. `artifacts/*/REPORT.md` holds local audits.
- **The tests.** They are the executable record of each promise. Read the test for a module before changing it.
