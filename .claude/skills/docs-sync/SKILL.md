---
name: docs-sync
description: Use when a change to ocpp-ws-io alters behaviour, defaults, options, events, error codes or types that users can notice, and when writing or editing pages in apps/docs. Finds every page and TSDoc comment that describes the changed behaviour, keeps the API reference tables, upgrade guides and changelogs in step with the code, and says how to check the docs.
---

# Keep the docs true

A documented behaviour is a promise. When the code changes, every place that describes it changes in the same change.

## Where behaviour is described

| Place | What it holds |
| --- | --- |
| `packages/ocpp-ws-io/src/types/*.ts` TSDoc | Option and event comments. Editors show these on hover |
| `apps/docs/content/docs/ocpp-ws-io/api-reference.mdx` | Option tables (name, type, default, description) for the client, server and browser client. A shared option appears in more than one table |
| `apps/docs/content/docs/ocpp-ws-io/*.mdx` | Topic pages: `security`, `routing`, `middleware`, `clustering`, `browser-client`, `system-design`, `type-safety`, `plugins`, `logging` |
| `apps/docs/content/docs/ocpp-ws-io/upgrading-to-v3-1.mdx` (and later) | Changes that can break users, with what to do |
| `apps/docs/content/docs/ocpp-ws-io/migrating/*` | Differences from ocpp-rpc, ts-ocpp and ocpp-ts |
| `apps/docs/content/docs/{smart-charge-engine,protocol-proxy,cli}/` | The subsystems |
| `README.md` | Install lines and headline features |
| `packages/ocpp-ws-io/CHANGELOG.md`, `apps/docs/CHANGELOG.md` | What changed per release (see `release`) |

## Steps

1. List the names the change touches: options, events, methods, error codes, close codes, status codes.
2. Grep each name across `apps/docs/content`, `README.md` and `src/types`. Update every hit, including tables you did not expect.
3. State behaviour precisely:
   - codes, defaults and units;
   - what happens on each side;
   - what the user must do.
   Use the present tense, with no marketing.
4. Code examples must be correct and safe. They get copied. Use `timingSafeEqual` for secrets and `wss://` for profiles 2 and 3.
5. A change that can break users gets a row in the upgrade guide for a minor or major release, and a "Changed" CHANGELOG entry in any release.
6. Check:
   - Reread each edited passage against the code.
   - Run `bun run build --filter=docs` from the repository root when MDX structure, components or links changed.

## Style

- Short sentences, one fact each. Name the option, the value and the effect.
- In a table cell, write a sentence fragment that fits the column. Escape `|` as `\|`.
- Do not describe internals users cannot observe. Link the code only from contributor docs.
