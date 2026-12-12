@AGENTS.md

# Claude Code in this repository

## Project settings (`.claude/settings.json`)

- **Ask first.** Commit, push, tag, publish, `bun add` and `bun remove`, `bun run version` and `release`, regenerating types, and `git restore`.
- **Denied.** Force-push, `git reset --hard`, `git clean -f`, and reading or editing `.env` files.
- **Allowed without asking.** Read-only git commands, typecheck, Biome, tests and build.

## Hooks (`.claude/hooks/`)

- **`guard-paths.mjs`** runs before Edit and Write. It refuses edits to generated types, `dist`, `bun.lock` and `.env`, and says what to change instead.
- **`format-and-check.mjs`** runs after Edit and Write:
  - Runs Biome on the touched file.
  - Blocks an edit that adds `any` to package source.
  - Adds a reminder when an edit adds `unknown` outside a catch parameter.
  - Counts only what the edit adds.

## Skills

The project skills are in `.claude/skills/`; the table in AGENTS.md says when to use each. Load the one that [.agents/BRAIN.md](.agents/BRAIN.md) routes the task to before starting.

## Personal overrides

Put personal overrides in `.claude/settings.local.json` and `CLAUDE.local.md`. Both are git-ignored.
