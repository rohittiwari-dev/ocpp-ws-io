---
name: resource-leaks
description: Use when ocpp-ws-io code creates or owns timers, event or abort listeners, sockets, pending promises, buffers, queues, or maps keyed by identity, IP or message ID, and whenever close() or shutdown logic changes. Lists the leak patterns a long-running CSMS or charger hits, the rules that prevent them, where the library already follows them, and how to test for a leak.
---

# Resource leaks in a long-running server

A CSMS runs for months with thousands of chargers that reconnect all day. A tiny leak on each reconnect becomes an outage. Every resource needs an owner, a bound, and a release path that runs on every exit: success, error, timeout, abort, close and shutdown.

## Rules

| Resource | Rule | Example in this repo |
| --- | --- | --- |
| `setTimeout` / `setInterval` | The owner clears it on close. Background intervals call `.unref()` so they cannot keep the process alive | Session GC in `src/server/server.ts`, auto-dispatch in `src/smart-charge/engine.ts`, ping and pong timers in `src/client/keepalive.ts` |
| Event and abort listeners | Remove a listener added per call or per connection when that call or connection ends | `removeAbortListener` on pending calls in `src/client/outbound.ts`; test `abort-listener-leak` |
| Pending promises | Every promise handed to a caller settles on each exit: answer, timeout, abort, overflow, close, permanent close | `closePermanently` in `src/client/reconnect.ts`; the full-buffer rejection in `bufferOutbound` |
| Buffers and queues | Bounded, with a drop policy that tells the dropped caller | `OUTBOUND_BUFFER_MAX` and `offlineQueueMaxSize` in `src/client/outbound.ts`; the backpressure age-out |
| Maps keyed by identity, IP or message ID | A removal path on close, plus a sweep or an LRU bound for keys that never close | `sweepConnectionBuckets`, `sweepExpiredSessions`, `src/core/lru-map.ts` |
| Metadata about objects you do not own | A `WeakMap` keyed by the object, so it dies with the object | `_negotiatedProtocols` (keyed by request) and `_handshakeOrder` (keyed by handshake) in `src/server/server.ts` |
| Sockets | Close with a close frame, but bound the wait. Shutdown terminates whatever is left | `ws` `closeTimeout` (30 s); `_doClose` terminates leftover sockets in `src/server/server.ts` |

## Where leaks hide

- **An early `return`** between adding a resource and the code that releases it. Prefer a single release point, such as `finally` or one close function that every path calls.
- **A second path to the same state.** For example, two "give up reconnecting" branches where only one cleans up.
- **Errors in listeners or plugins** that skip the cleanup after them.
- **Retries and reconnects** that add a listener each time without removing the old one.

## How to test

- **Counts return to their start.** Check `listenerCount`, `pendingCalls.size` and map sizes through a named seam after N connect, call and close cycles.
- **Bounded shutdown.** `await server.close({ force: true })` returns within a bound such as 2000 ms, even with a peer that never answers (`audit-3-1-1` X1).
- **Every promise settles.** Use `Promise.allSettled` with a timeout, so a promise that never settles fails the test instead of hanging it.
- **Open handles.** A test file that keeps vitest running after its last test left a handle open. In a scratch script, `process.getActiveResourcesInfo()` lists what is left.
- **Real memory growth.**
  - Run the scenario in a loop under `node --expose-gc`, call `global.gc()` between rounds, and watch `process.memoryUsage().heapUsed` level off.
  - For the cause, compare two heap snapshots (`node --inspect`, then the Memory tab).

## Other leaks

- **Secrets in logs.** See `node-library-security`.
- **Internal types in the published declarations.** See `typescript-strict`.
