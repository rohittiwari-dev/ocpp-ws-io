---
name: write-tests
description: Use when writing, fixing or reviewing a vitest test in packages/ocpp-ws-io. Covers real servers and sockets on port 0, cleanup that cannot hang, raw peers for frames the client would never send, fake timers when promises are involved, muting console output, type tests, heavy one-time setup, and tests that must not depend on machine speed.
---

# Write tests for ocpp-ws-io

## Where tests go

- Behaviour tests go in `packages/ocpp-ws-io/test/<area>.test.ts`. Areas with many files have folders: `cli/`, `proxy/`, `smart-charge/`, `codegen/`.
- Type tests go in `test/types/*.test-d.ts`. They use `expectTypeOf` from vitest and compile under `tsconfig.test.json`. `test/types-published/` compiles against the built `dist`, as a user would. `test/types-augmented/` checks module augmentation.
- Regressions from a report go in one file named after it, such as `audit-3-1-1.test.ts`. There is one `describe` per finding ID, for example `describe("B1, N1: a buffered call that settled is never sent")`.
- The vitest config sets a 10 s test and hook timeout and enables globals.

## Servers, clients and peers

- **Start a server on a free port:** `new OCPPServer({ protocols: ["ocpp1.6"], logging: false })`, then `await server.listen(0)`, and read the port from `address()`.
- **Track for cleanup.** Push every server, client and socket into arrays. In `afterEach`, close them with `{ force: true }` and `.catch(() => {})`, so one failure cannot hang the rest.
- **Errors.** Give every client that is expected to fail an `on("error", () => {})` listener. An unlistened `error` event fails the run.
- **Raw `ws` peer.** Use one for frames a well-behaved client never sends: duplicate message IDs, malformed frames, a subprotocol mismatch.
- **Dead peer.** Use `net.connect` with a hand-written upgrade request for a peer that completes the handshake and then never answers.
- **`WebSocketServer` cleanup.** Terminate its `clients` before calling `close()`, or `close()` waits for them.
- Always pass `logging: false`.
- **Browser client.** Node 22 and later, every version CI runs, have a global `WebSocket`. To give `BrowserOCPPClient` the `ws` class instead, use `vi.stubGlobal("WebSocket", WebSocket)` and call `vi.unstubAllGlobals()` in `afterEach`. To check code paths for a missing global, run with `NODE_OPTIONS=--no-experimental-websocket`, which turns it off.

## Timers

- **Scope.** Fake timers only for logic driven by timers. Restore them in `finally` or `afterEach` with `vi.useRealTimers()`.
- **Timers that chain promises.** Advance with `await vi.advanceTimersByTimeAsync(ms)`. The synchronous `advanceTimersByTime` fires the timers without settling their promises, so that work lands after the test ends. Assertions then see stale state, and logs escape after the console is restored.
- **Fake only the clock.** For logic that reads only the time, use `vi.useFakeTimers({ toFake: ["Date"] })` with `vi.setSystemTime(...)`. Sockets keep working.
- **Wait for events, not time.** For example `await new Promise((r) => ws.once("open", r))`. When a sleep cannot be avoided, keep it short and give the assertion a wide margin.

## Console output

- In this setup, vitest hides the console output of passing tests. Under the parallel `bun run test`, output that arrives late can still print.
- When a test triggers errors on purpose, mute with `vi.spyOn(console, "error").mockImplementation(() => {})`. Keep the mute until every async path has settled.

## Heavy setup

- Do one-time costly work in `beforeAll`, with its own timeout, and trigger it there. That includes a TypeScript language service or large fixtures.
- Lazy work left to the first test makes that test time out under load. `test/editor-suggestions.test.ts` shows the pattern.

## What to assert

- **Assert what users observe:**
  - frames on the wire;
  - events and close codes;
  - HTTP status codes;
  - whether a promise resolved or rejected, and with what.
- **Internals.** Reach into private fields only when no public path exists, and name the seam in a comment.
- **Bug fixes.** A fix's test must fail without the fix. See `verify-change` for the red check.
- **Ordering.** Do not assert on timing ("took 120 ms"). Assert on order and bounds ("closed within 2000 ms").

## Before calling a timing-sensitive test done

Run `bun run test` from the repository root. It runs every package in parallel, much like CI, and exposes tests that only pass on an idle machine.
