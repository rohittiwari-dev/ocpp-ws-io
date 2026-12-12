# Design

This file is the architecture an agent needs before changing code. The long-form version, with diagrams, is [system-design.mdx](../apps/docs/content/docs/ocpp-ws-io/system-design.mdx).

## Repository

| Path | What it is | Built and tested by |
| --- | --- | --- |
| `packages/ocpp-ws-io` | The library | tsup, vitest |
| `packages/ocpp-ws-board` | Monitoring UI and backend integration, published separately | Its own scripts |
| `apps/docs` | Documentation site (Fumadocs). Pages are MDX in `content/docs` | `bun run build --filter=docs` |
| `apps/backend` | Sample CSMS built on the library | None |
| `.github/workflows` | CI runs typecheck, build and test on Node 20, 22, 24 and 26. There are also Biome, CodeQL and publish workflows | GitHub Actions |

- Turborepo runs the tasks.
- Bun is the package manager, with the isolated linker.
- Biome formats and lints. Its settings: 2-space indent, double quotes, 80 columns.

## Library layout (`packages/ocpp-ws-io/src`)

| Folder | Role |
| --- | --- |
| `types/` | Public types: options, events, handlers, protocol enums, `JsonValue`. New types go here |
| `generated/` | Action and payload types per OCPP version, generated from the schemas. Never edit by hand |
| `codegen/` | The generator behind `generated/` and `ocpp generate` |
| `core/` | Shared runtime. Holds errors, option defaults and shared constants (`options.ts`), the queue, the LRU map, the middleware and handler runners, and utilities |
| `core/validation/` | Ajv validators and the bundled OCA schemas (`schemas/ocpp1_6.json`, `ocpp2_0_1.json`, `ocpp2_1.json`) |
| `client/` | `OCPPClient`, split into modules over a `ClientContext` |
| `server/` | `OCPPServer`, `OCPPServerClient` (one server-side connection), the router and the upgrade pipeline (`server/upgrade/`). Also sessions, presence, health and metrics, TLS, CORS and the worker pool |
| `browser/` | `BrowserOCPPClient`. Same protocol logic with no Node.js APIs. It duplicates the client logic on purpose |
| `adapters/` | The cluster adapter interface, plus in-memory and Redis implementations |
| `frameworks/` | Express, Fastify, Hono and NestJS bindings |
| `plugins/` | Optional plugins: metrics, OpenTelemetry, Kafka, MQTT, AMQP, PII redactor, circuit breaker, message dedup and more |
| `smart-charge/` | `SmartChargingEngine`, with its strategies and profile builders |
| `proxy/` | The version-translating proxy, with presets and adapters |
| `cli/` | The `ocpp` command: generate, simulate, test, load-test, fuzz, mock, certs, audit, bench, studio |

- **Entry points.** These are the `exports` in `packages/ocpp-ws-io/package.json`. Each one is public API.
- **Runtime dependencies.** Only `ws`, `@types/ws`, `ajv`, `ajv-formats` and `voltlog-io`. Adding one needs the maintainer's approval.

## Client (`client/`)

`OCPPClient` owns the state. Each concern is a module that takes a `ClientContext`, which exposes getters and setters over the client's fields:

| Module | Responsibility |
| --- | --- |
| `connection.ts` | Opens the socket and narrows the negotiated subprotocol. Flushes buffered frames through backpressure |
| `outbound.ts` | `call()`, the pending-call map, timeouts and abort. Owns the outbound buffer (frames held while connecting, bounded) and the offline queue (calls made while disconnected, replayed through `callQueue`) |
| `inbound.ts` | Parses frames and routes each CALL to its handler. Holds the duplicate message ID guard (`pendingResponses`) and the handler startup grace. Settles pending calls on CALLRESULT or CALLERROR |
| `reconnect.ts` | Handles close and backoff with jitter. Counts `maxReconnects` per outage (`STABLE_CONNECTION_MS`). `closePermanently` rejects pending and queued calls and clears the buffer |
| `keepalive.ts` | Sends pings. A pong timeout terminates the socket |
| `backpressure.ts` | `safeSend` queues frames while `ws.bufferedAmount` is high. Queued frames age out after 10 s |
| `ws-options.ts` | `assertSecurityProfile`, ws options and the Basic Auth header |

`callConcurrency` defaults to 1, so only one CALL is outstanding at a time, as OCPP-J expects.

## Server (`server/`)

`_handleUpgrade` in `server.ts` and `server/upgrade/*` run each WebSocket upgrade in this order:

1. **Admission.** Per-IP connection rate, `maxConnections`, pending-handshake slots, `allowedIPs`, and origins and CORS.
2. **Route and identity.** The route is matched with a radix trie, which yields the identity. The identity is checked against `maxIdentityLength`, and against the spec's rules in strict mode.
3. **Credentials.** Basic Auth per security profile (`requireBasicAuth`), then `isKnownIdentity`.
4. **Auth callback.** `server.auth()` or a route's auth accepts or rejects. It may change the identity, protocol or session.
5. **Duplicate connection.**
   - `replace` evicts the old connection with close code 4000.
   - `reject` refuses the new one with 409.
   - A handshake overtaken by a newer connection is refused with 409.
6. **Session.** The stored session is restored from the adapter, and strict-mode validators are checked.
7. **Registration.** `handleUpgrade`, then `registerClient`. This builds the `OCPPServerClient`, evicts any stale connection and records presence.

Each connection is an `OCPPServerClient`, built on the client modules. Server events are `client`, `message`, `close`, `closing`, `securityEvent`, `upgradeError` and `upgradeAborted`.

**Clustering.**
- The adapter carries cross-node calls and broadcasts. Presence keys have a TTL, and sessions are persisted.
- Redis delivery is at most once.

**Shutdown.** `close()` runs these steps in order:
1. Plugin `onClosing` hooks.
2. Drains `bufferedAmount`, unless `force` is set.
3. Closes every client. Each waits for pending answers unless `awaitPending` is false.
4. Terminates leftover sockets.
5. Closes the HTTP servers it owns, the worker pool and the adapter.

## Validation and types

- **Strict mode.** It validates inbound and outbound payloads against the bundled schemas. A handler's own invalid answer is sent as `InternalError`.
- **Compiler flags.** Source compiles with `strict`, `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess`. Test code relaxes the last two (`tsconfig.test.json`).
- **Overload order.** Overloads are ordered so editors suggest payload fields. `test/editor-suggestions.test.ts` checks it.

## Decisions worth knowing

| Decision | Why | Where |
| --- | --- | --- |
| One outstanding CALL by default | OCPP-J | `callConcurrency` |
| The reconnect counter resets only after 10 s up | OCPP-J 2.0.1 §5.3 and 2.1 §5.4 back off "until it has successfully reconnected" | `core/options.ts` `STABLE_CONNECTION_MS` |
| For a duplicate identity, the newest arrival wins | The charger's latest socket is its live one | `server.ts` `_handshakeOrder` |
| Error code names follow the negotiated version | The 1.6 errata keep `FormationViolation` | `packages/ocpp-ws-io/CHANGELOG.md` 3.1.0 |
| The client refuses an inconsistent `securityProfile` | So a password is never sent in clear | `client/ws-options.ts` |
| The browser client duplicates the client logic | No Node.js APIs in a browser bundle | `browser/client.ts` |
| The CHANGELOG is written by hand | Release notes people can read | `packages/ocpp-ws-io/CHANGELOG.md` |
