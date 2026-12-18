---
name: verify-change
description: Use before saying any change in the ocpp-ws-io repo is done. Gives the exact typecheck, Biome, test, build and dist commands, which of them a given change needs, and how to prove a bug fix with a test that fails without it and passes with it. Use after editing anything under packages/, apps/docs or .github.
---

# Verify a change

A change is done when every check below that applies has passed on the real artifact, and the reply names what ran and what did not. "It compiles" is not done.

## Commands

Run these from `packages/ocpp-ws-io` unless a row says otherwise. They call each tool through `node`, because on some Windows machines Smart App Control blocks the `node_modules/.bin` shims.

| Check | Command |
| --- | --- |
| Types, source | `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` |
| Types, tests and `test/types/*.test-d.ts` | `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.test.json` |
| Types, module augmentation | `node node_modules/typescript/bin/tsc --noEmit -p test/types-augmented/tsconfig.json` |
| Biome (covers `src` only, not `src/generated`) | `node ../../node_modules/@biomejs/biome/bin/biome check --write src` |
| One test file or one test | `node node_modules/vitest/vitest.mjs run test/x.test.ts -t "name"` |
| Full suite | `node node_modules/vitest/vitest.mjs run` |
| Build | `bun run build`: cleans `dist`, runs tsup, writes the third-party notices, runs `verify-dist`, then compiles the published-types checks |
| What CI runs (repository root) | `bun run typecheck`, then `bun run build --filter='!docs'`, then `bun run test` |
| Docs site (repository root) | `bun run build --filter=docs` |

If `bun run build` cannot start a shim, run the same steps by hand:

```bash
node -e "require('node:fs').rmSync('dist',{recursive:true,force:true})"
node node_modules/tsup/dist/cli-default.js
node scripts/third-party-notices.js
node scripts/verify-dist.js
node node_modules/typescript/bin/tsc -p test/types-published/tsconfig.json
node node_modules/typescript/bin/tsc -p test/types-published/browser/tsconfig.json
node node_modules/typescript/bin/tsc -p test/types-published/esm/tsconfig.json
```

## Which checks a change needs

| Change | Run |
| --- | --- |
| Logic in `src` | Both `tsc` configs, Biome, the module's tests (the table in `.agents/BRAIN.md`), then the full suite |
| Public types, options or overloads | All of the above. Add the augmentation config, `test/editor-suggestions.test.ts`, a build (it compiles the published types), and the API snapshot below |
| Anything a user imports, or anything a repro script reads | A build: scripts in `artifacts/` load `dist`, not `src` |
| Tests only | The test config `tsc`, the file, then the full suite |
| Timing-sensitive tests | Also `bun run test` at the root, which runs every package in parallel as CI load does |
| Docs | The docs build if MDX structure changed. Always check the text against the code |
| `turbo.json` or workflows | Read the installed Turborepo docs first (the block in `AGENTS.md`) |

## Prove a bug fix

1. Reproduce the bug on the current code, with a test or a script. Keep its output, such as `baseline.log` for a report.
2. Fix it.
3. Red check. Copy the fixed file to the scratchpad, remove only the fix lines, run the new test, and watch it fail for the bug's reason: the assertion, or the timeout you expected. A syntax error does not count. Copy the file back and grep for the fix to confirm it is restored.
4. Run the full suite.

## Public API check

After a build:

```bash
node scripts/api-snapshot.mjs <scratch>/api.json --compare scripts/api-baseline.json
```

A difference is either intended, which the reply must say, or an accidental export or removal. Update the baseline only when asked.

## Report what ran

- Name each command, with its result as counts ("1696 of 1696 passed").
- Name what was not run, and why.
- A flaky result gets rerun and reported as flaky. Never rerun quietly until it turns green.
