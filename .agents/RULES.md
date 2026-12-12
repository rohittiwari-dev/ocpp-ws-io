# Rules for agents

These rules apply to every agent and every task in this repository. The four rules at the top of [AGENTS.md](../AGENTS.md) are the maintainer's own words. This file spells out what they mean here. "Must" is a hard rule. "Should" is the default unless you can say why not.

## 1. Types

- Must not add `any` or `unknown`. Add a proper type in `packages/ocpp-ws-io/src/types/` (or `src/types/*` of the package you change).
  - `JsonValue` and `JsonObject` (`src/types/json.ts`) cover raw JSON.
  - A catch parameter (`catch (err: unknown)`, `.catch((err: unknown) => …)`) is exempt, because the language gives it no other type.
  - Data not yet validated at a trust boundary may be `unknown` only until it is narrowed, right there.
- Must not edit `src/generated/`. Change the schemas or `src/codegen`, then regenerate.
- Must keep the public API stable unless the task is to change it. `node scripts/api-snapshot.mjs` compares a build with a baseline.
- See [typescript-strict](../.claude/skills/typescript-strict/SKILL.md).

## 2. Verification

- Must verify every change; never only suggest it. Done means the checks in [verify-change](../.claude/skills/verify-change/SKILL.md) pass on the real artifact:
  - typecheck for source and tests;
  - Biome;
  - the tests that cover the change, then the full suite;
  - for anything users import, a rebuilt `dist`.
- A bug fix must come with a regression test that fails without the fix. Prove it: revert the fix, watch the test fail, restore.
- Must report results as they are. A failing test, a skipped step or an unchecked claim is said plainly.

## 3. Protocol behaviour

- Must not change what goes on the wire without checking the OCA specification text for each affected version, and how other implementations behave. See [ocpp-protocol](../.claude/skills/ocpp-protocol/SKILL.md).
- Where the spec says nothing, pick the safe option, document it, and say so in the reply.

## 4. Scope and safety

- Must not run destructive commands: force-push, `git reset --hard`, `git clean`, or deleting files or data you did not create. Ask first.
- Must not commit, tag, push or publish. The maintainer does. Give the commit message text (Conventional Commits) and the release steps.
- Must not add a runtime dependency without the maintainer's approval. The library has five on purpose.
- Must not read or write `.env` files, and must not print secrets, tokens or passwords in logs, tests or replies.
- Should make the smallest change that fully solves the task. That includes the callers, tests, fixtures and docs it affects. Anything outside the request goes in the reply, not in the diff.

## 5. Reports and artifacts

- A fix driven by a report (an audit, a review, a bug list) must get a local report first. Then implement one finding at a time. See [audit-report](../.claude/skills/audit-report/SKILL.md).
- Reports live in `artifacts/<topic>/REPORT.md`. `artifacts/` is git-ignored and local only; never publish a report to the cloud.
- Each finding has a Status column. Mark it "Fixed" only after its check passes.
- Where the chat and the report disagree, follow what was agreed in chat and point out the mismatch.

## 6. Docs and changelog

- A change users can notice must update the docs page that describes it in the same change. See [docs-sync](../.claude/skills/docs-sync/SKILL.md).
- A change that can break users goes under "Changed" in the CHANGELOG. For a minor or major release it also goes in the upgrade guide.
- See [release](../.claude/skills/release/SKILL.md) for the CHANGELOG format and the version bump.

## 7. Tests

- Should follow [write-tests](../.claude/skills/write-tests/SKILL.md):
  - real sockets on port 0;
  - cleanup in `afterEach`;
  - async fake timers whenever promises are involved;
  - no test that depends on machine speed.

## 8. Commands

- Run tools through `node` (`node node_modules/vitest/vitest.mjs`, `node node_modules/typescript/bin/tsc`, `node node_modules/@biomejs/biome/bin/biome`). On some Windows machines, Smart App Control blocks the `node_modules/.bin` shims that `bun x` uses.
- `bun run test`, `bun run typecheck` and `bun run build` at the repository root run every package through Turborepo, as CI does.

## 9. Replies

- Answer from research and evidence, in short points with a brief explanation.
- When there is a change, add a table: what, where, why, what it helps, what it fixes.
- Every claim carries its evidence: a command and its output, a file and line, or the label "not checked".
