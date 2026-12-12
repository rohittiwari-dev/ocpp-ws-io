---
name: typescript-strict
description: Use when adding or changing TypeScript in ocpp-ws-io, especially types, overloads, options or anything exported. Covers the no-any/no-unknown rule and its exceptions, where types live, the strict compiler flags (exactOptionalPropertyTypes, noUncheckedIndexedAccess), keeping internal types and dependency types from leaking into the published declarations, editor suggestions, type tests and the public API snapshot.
---

# Strict TypeScript in ocpp-ws-io

## The rule

- **No `any`, no `unknown`.** Add a named type in `packages/ocpp-ws-io/src/types/`, or reuse one there.
- **Raw JSON.** Use `JsonValue` and `JsonObject` from `src/types/json.ts`.
- **Variation.** Use a generic or an overload for values that vary, not a wider type.
- **Exceptions:**
  - A catch parameter: `catch (err: unknown)` or `.catch((err: unknown) => …)`. Narrow it with `err instanceof Error ? err : new Error(String(err))`.
  - Data at a trust boundary, before validation: the network, an adapter, a user callback. It may be `unknown` until it is narrowed, right there.
- **Enforcement:**
  - Biome reports `noExplicitAny` as an error in `src`.
  - The project's PostToolUse hook blocks an edit that adds `any` to package source.
  - The hook reminds about a new `unknown`.
  - Code already in a file is not counted, only what the edit adds.

## Compiler flags in `src`

`strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns`, `isolatedModules`. Tests compile with the last two relaxed (`tsconfig.test.json`).

- **`exactOptionalPropertyTypes`.** An optional property cannot be assigned `undefined` unless its type says `| undefined`. Users write `callTimeoutMs: env.X ? Number(env.X) : undefined`, so option inputs go through `withoutUndefined` (`src/core/options.ts`). An option given as `undefined` keeps its default.
- **`noUncheckedIndexedAccess`.** `arr[i]` and `record[key]` are `T | undefined`. Narrow them; do not use `!` to dodge the check unless an invariant makes it safe, and say which invariant.

## Where types live

| Kind | Place |
| --- | --- |
| Public option, event, handler and context types | `src/types/*.ts`, exported from `src/types/index.ts` |
| Per-version action and payload types | `src/generated/*`: generated, never hand-edited. Run `node scripts/generate-types.js` |
| Types used by one module only | That module, not exported |

## Keep the published declarations clean

- **Exports.** Every type a public signature mentions must be exported from an entry point (`package.json` `exports`). Otherwise users cannot name it.
- **Dependency types.** A type from a dependency that appears in a `.d.ts` must come from a runtime dependency. `@types/ws` is a dependency for exactly this reason; as a dev dependency it broke users with `skipLibCheck: false` (TS7016).
- **No internals in public signatures.** Keep internal state in `private` fields, out of public types. Use a context interface the way `ClientContext` does.
- **Consumer checks.** `test/types-published/` compiles against `dist` as a consumer would, for Node and for the browser entry. A build runs it.
- **API snapshot.** `node scripts/api-snapshot.mjs <out.json> --compare scripts/api-baseline.json` lists every export of every entry point. Any change in it must be intended.

## Editor suggestions

- Users get payload fields suggested inside `handle(...)` and `call(...)` only when two things hold:
  - no untyped fallback overload matches an incomplete object;
  - the method-only overloads are declared before the version-named ones.
- `test/editor-suggestions.test.ts` asks the TypeScript language service, as an editor would. Keep it passing when you touch overloads.

## Type tests

- Add `expectTypeOf` assertions in `test/types/*.test-d.ts` for each type-level promise: accepted shapes, rejected shapes (`// @ts-expect-error`), and inferred results.
- `tsc -p tsconfig.test.json` runs them.

## Patterns

- **Unions.** Use discriminated unions for states and frames (`src/types/protocol.ts`), with exhaustive `switch` and no default that swallows new members.
- **`satisfies`.** Check a literal against a type without widening it.
- **Per-object metadata.** Keep metadata about objects you do not own (a request, a handshake) in a `WeakMap` keyed by the object, not as an extra property.
- **Generated code.** Prefer changing the generator over working around a generated type.
