# docs

## 2.7.1

### Patch Changes

- **Docs for ocpp-ws-io 3.2.1**: `maxPayloadBytes` defaults to 1 MiB (security, API reference, migration pages, upgrade guide); strict mode CALLERRORs list the schema problems in `errorDetails`; the framework pages say which contexts keep the server's protocols and how to type `OcppService`; the protocol proxy's events are typed as `ProxyEvents`; node-redis needs RESP2; `on()` does not chain to `listen()` in TypeScript; an `unchecked()` handler returns an object or `NOREPLY`; CI checks the published types on TypeScript 5.4.

- **Upgrade guides**: a new [Upgrading to 3.2.1](/docs/ocpp-ws-io/upgrading-to-v3-2-1) page. The 3.0 and 3.1 guides are removed. Their URLs redirect to Upgrading to 3.2, which points 3.0 and 2.x users to the CHANGELOG.
- **Docs match ocpp-ws-io after the 3.2.0 test report**: the payload limit page says OCPP sets no maximum size and that large device-model reports pass 64 KB; `close()`, `broadcastBatch()`, `send()`, `reconfigure()`, routing, `replayable` and the proxy (resent stops, `translateCallResult()`) describe what the code does.
- **Board REST API reference**: the security event routes are `/api/security-events` and `/api/security-events/stream`. Added `/api/errors`, `/api/system-events`, `/api/server`, `/api/commands`, `/api/telemetry/history`, and the reconnect and purge routes. The auth, disconnect, smart charging and proxy responses show what the board returns.

## 2.7.0

### Minor Changes

- **Instant navigation**: the site uses Cache Components and Partial Prefetching (Next.js 16.5). Every page is still prerendered. All docs pages share one App Shell, which a link prefetches once for the whole route, so a click shows the sidebar and an article placeholder at once and the article replaces it. Pointing at a sidebar link also prefetches that page's content, so the article itself appears with no placeholder. Blog posts work the same way. A docs page now prefetches about 120 KB on load, down from about 250 KB.
- **Home page**: each section has its own background that shows what it covers. Frames travel along wires behind the protocol rules, server nodes blink behind the runtimes, a telemetry chart scrolls behind the board, chargers share a site limit behind the toolkit, and a feed branches into each card under "Where to start". The square grid stays in the hero and the blog header. Every background holds still when the reader prefers reduced motion.
- **GitHub stars**: the hero's GitHub button reads "Star on GitHub" and shows the repository's star count, refreshed hourly. It shows no count if GitHub does not answer.
- **Blog posts**: the "On this page" list is the docs one, with the same stepped line for nested headings and the highlight on the section in view.

## 2.6.0

### Minor Changes

- **Home page**: rebuilt around what the library does. The hero shows a handler and the frames it exchanges for 1.6, 2.0.1 and 2.1. Sections follow for the protocol rules the library enforces, the servers and runtimes it runs in, the five board screens, the proxy, smart charging, the CLI and the simulator, and where to start. A faint square grid with a few slowly lit cells sits behind the hero and the closing section. It stays still when the reader prefers reduced motion.
- **Blog**: the index and the posts use the site header and footer. The index is one dated list with tags. A post is one reading column with the table of contents beside it, and related posts and docs after the article.
- **Sidebar**: category labels use full-strength text, and the pages under them sit one step in, with a guide line and slightly smaller text.

### Patch Changes

- **Blog post layout**: the related-docs column took most of the row and squeezed the article to a narrow strip. Two quick links led to pages that do not exist (`/docs/quick-start` and `/docs/api-reference`). Both are gone.
- **Tabs**: switching tabs near the end of a page no longer scrolls the page up. A tab group keeps the height of its tallest panel.
- **Page weight**: pages load about half the JavaScript they did. Mermaid loads only on pages with a diagram, and the home page and blog no longer load framer-motion. Sidebar links prefetch when pointed at or focused instead of when scrolled into view, which cuts about 0.66 MB of requests from a docs page. The build uses the React Compiler through the Rust port in Next.js 16.3 and later.
- **Release notes in the docs**: the CLI, proxy, smart charge and migration pages no longer say 3.1 is on npm's `beta` tag. The migration guides give Node.js 22.12 for 3.2. The packages page describes what the CLI does, and the comparison table lists 3.2.0 as the latest release.

## 2.5.0

### Minor Changes

- **Navigation and home page**: the sidebar shows every page under titled sections (Get started, Build a CSMS, Frameworks, Types, then one section per package) instead of collapsed folders. The home page shows the monitoring board, the features 3.2 adds, and the board in the ecosystem list. The introduction starts with a table of where to begin for each goal.
- **Runnable examples**: a new page for the sample backend: a CSMS for 1.6, 2.0.1 and 2.1 with simulated chargers, a REST API and the board, and standalone examples for routing, clustering and the proxy. The routing, middleware, security, plugins, clustering, type safety, smart charge and proxy pages link to the file that runs each feature.
- **Upgrading to 3.2**: a new page for the changes from 3.1.x that can affect your code or peers, with what to do for each, and the new opt-in options. Node.js 22.12 or later is required (was 20), on the home page too.
- **ocpp-ws-io reference**: an unknown message type is not answered on OCPP 1.6; `close({ timeoutMs })`; `stableConnectionMs` and `outboundBufferMax`; `broadcastBatch()` and its `BroadcastBatchResult`; `trustProxy` as a number or a list of addresses and CIDR ranges; `verifyClientCertIdentity` and `tls.crl`; `onClientNotFound`.
- **Browser client**: `offlineQueue` and `offlineQueueMaxSize`; close code 4002 after too many bad messages; an unknown message type unanswered on 1.6; codes a browser refuses close with 1000.
- **Middleware**: what an `outgoing_call` chain returns resolves `call()`, and a call on a closed connection still runs the chain; `params` and `payload` as `JsonObject`; `RpcMiddleware` and `MiddlewareContext` for a middleware in its own module.
- **Routing and type safety**: a route's `protocols` must be among the server's; a router is typed by `config({ protocols })`; `HandlerOf`, `HandlerContextOf`, `RouteHandlerOf` for a route handler that uses `ctx.client`, the `OCPP16`, `OCPP201` and `OCPP21` namespaces (also when your project emits declarations, and their payload types are JSON values), 1.6's named nested types and enums, and the listener types; a handler registered without a version narrows `params` by `protocol`, and takes an enum member as its action; a route handler registered with a version gets `ctx.client` typed for that version; `ocpp-ws-io/enums` for each named enum's values at runtime; how to narrow a server connection's `protocol`.
- **Security**: `trustProxy` read from the right, and as a list; the profile 3 identity check, revocation lists, and OCSP not being built in; duplicate connections across nodes.
- **Clustering**: delivery is at most once, and `broadcastBatch()` reaches other nodes over Redis Streams; how a call to a node that died fails; a charger that moves to another node is evicted from the old one; `streamOverruns`.
- **Plugins**: the types of what `onBeforeReceive`, `onValidationFailure` and `onRateLimitExceeded` get; `replayBufferPlugin` queues for offline chargers; identities percent-encoded in MQTT topics and AMQP routing keys.
- **Protocol proxy**: your own `OCPPServer` for the charger port, with a warning that the adapter's own server has no auth; `sessionTtlMs`; `seqNo`; 1013 on CSMS loss; EVSE N to connector N, and 1.6 connector N reported as EVSE N, connector 1; refused resets; answers from call mappers; `validateTranslations` and `invalidTranslation`; the 1.6 to 2.1 value mappings; a secured CSMS through `upstream` (credentials per charger, TLS, logging) and `upstreamError`.
- **Smart charge engine**: limits in amps rounded down to one decimal; `NaN` and `Infinity` refused; `metadata` as a `JsonObject`.
- **CLI**: `--yes` for CI; `ocpp test` exit code and subprotocol checks; `ocpp load-test` stops on Ctrl+C.
- **Board integration**: `basePath` in the Express examples and the options table, without which the page loads but its data calls miss; the handler on a plain `node:http` server.
- **Fastify**: the OCPP server closes in `preClose`, so `fastify.close()` returns while chargers are connected.

## 2.4.1

### Patch Changes

- **Security**: the Profile 1 example compares SHA-256 digests with `timingSafeEqual` (`Buffer.equals` is not constant time); the client's `securityProfile` checks; what `handshake.password` is with `requireBasicAuth: false`; a frame over `maxPayloadBytes` closes the connection with 1009 and gets no CALLERROR; which of two connections for one identity stays.
- **ocpp-ws-io reference and browser client**: `maxReconnects` counts per outage; the client's `securityProfile` checks; a handshake overtaken by a newer connection is refused with 409.

## 2.4.0

### Minor Changes

- **Migration guides**: from `ocpp-rpc`, `@voltbras/ts-ocpp` and `ocpp-ts`, under `/docs/ocpp-ws-io/migrating`. Each maps the options, methods, events and errors. They also list the defaults and replies that differ and what to set to keep the old behaviour. Every difference was checked against that library and ocpp-ws-io 3.1.0-beta.3.
- **Comparison page**: each library's last npm release; ocpp-rpc's 2.0.1 and 2.1 support and its type declarations corrected; a link to the migration guides.
- **ocpp-ws-io reference**: `handlerTimeoutMs` and when a handler's `signal` aborts; `server.on("message")` with the connection; what `close()` waits for; a replaced connection closed with 4000; the Basic Auth `password` sent whenever it is set, as its bytes.
- **Upgrading to 3.1**: the 3.1.0-beta.3 changes that can affect a peer or your code.

## 2.3.0

### Minor Changes

- **The proxy, the smart charge engine and the CLI as part of `ocpp-ws-io`**: their pages install `ocpp-ws-io` (3.1.0) and import `ocpp-ws-io/proxy` and `ocpp-ws-io/smart-charge`; each opens with a note on the move and has a "Moving from …" section with the old-to-new imports or commands. The overview, packages and comparison pages name the new paths, and the CLI page the `ocpp` command of `ocpp-ws-io`.
- **Protocol proxy reference**: translation maps typed by `protocol:Action` key, with typed mapper params; `TranslationResult.payload` as `object`; the session store's `ProxyValue`; Node.js 20; the source layout in `ocpp-ws-io`.
- **Type generation**: `ocpp generate` uses the same generator as the library's own types.
- **Upgrading to 3.1**: a new page for the changes from 3.0.x — the wildcard handler's one-argument signature, empty OCPP 1.6 payloads, and the packages that moved into `ocpp-ws-io`.

## 2.2.0

### Minor Changes

- **One section per package**: the ocpp-ws-io pages moved under `/docs/ocpp-ws-io`, and new sections cover the board (`ocpp-ws-board`), the protocol proxy, the smart charge engine, the simulator and a packages overview.
- **Framework guides**: Express, Fastify, Hono, NestJS and Bun/Deno each have their own page, with a supported-versions table.
- **ocpp-ws-io reference**: Plugins page; middleware on outgoing responses and errors; security profiles 1–3 with Basic Auth `401`, charging station identity checks and TLS certificates, versions and ciphers; the connection phase in routing; message IDs (`idGenerator`, `idValidator`), compression (off by default) and the new server options in the API reference.
- **Site**: Next.js 16.3, Fumadocs 16.15 with fumadocs-mdx 15, TypeScript 6. Copied layout components follow the new Fumadocs translation API, and the GitHub and X icons are inlined after lucide-react 1.0 dropped brand icons.

## 2.1.8

### Minor Changes

- **New Page — Plugins**: Full documentation for all 7 built-in plugins (`heartbeatPlugin`, `metricsPlugin`, `connectionGuardPlugin`, `anomalyPlugin`, `sessionLogPlugin`, `otelPlugin`, `webhookPlugin`) with options tables, usage examples, and custom plugin creation guide.
- **Clustering — Connection Pooling**: New section documenting `poolSize` and `driverFactory` options for distributing Redis write operations across multiple connections via round-robin.
- **Clustering — Redis Cluster Mode**: New section documenting `ClusterDriver` with NAT mapping, hash-tag sharding, and ioredis peer dependency.
- **Clustering — Config Table**: Added `streamTtlSeconds`, `presenceTtlSeconds`, `poolSize`, `driverFactory` to the configuration options table.
- **API Reference — Compression**: Added `compression` option to both `ClientOptions` and `ServerOptions` tables. Added full `CompressionOptions` reference table (threshold, level, memLevel, noContextTakeover).
- **API Reference — Worker Threads**: Added `workerThreads` option to `ServerOptions` table.
- **API Reference — Offline Queue**: Added `offlineQueue` and `offlineQueueMaxSize` options to `ClientOptions` table.
- **Sidebar**: Added `plugins` page between Clustering and Type Safety.

## 2.1.5

### Minor Changes

- **Security Page — Payload Size Limit**: New section documenting `maxPayloadBytes` — when to use it, the 64 KB default, and why to avoid raising it unnecessarily.
- **Security Page — TLS Certificate Hot-Reload**: New section documenting `server.updateTLS()` with a Certbot post-deploy example and guidance on when not to use it (reverse proxy setups).
- **Security Page — Security Event Monitoring**: New section documenting the `securityEvent` event with full event type table (`AUTH_FAILED`, `CONNECTION_RATE_LIMIT`, `UPGRADE_ABORTED`) and SIEM integration examples for Datadog and PagerDuty.
- **API Reference — `maxPayloadBytes`**: Added `maxPayloadBytes` to the `ServerOptions` table with description and default value.
- **API Reference — `updateTLS()`**: Added `updateTLS(options)` method entry with code example and link to the Security page.
- **API Reference — `on("securityEvent")`**: Added `securityEvent` handler entry with example and link to the Security page.

## 2.1.4

### Minor Changes

- **Comparisons Page**: Added a comprehensive architectural comparison page detailing how `ocpp-ws-io` stacks up against `@voltbras/ts-ocpp`, `ocpp-eliftech`, and generic RPC WebSocket wrappers, including cloud cost and horizontal scalability analysis.
- **Enterprise Features Documentation**: Extensive documentation updates across `system-design.mdx`, `clustering.mdx`, and `api-reference.mdx`.
- **Idempotency Keys**: Documented the single source of truth delivery architecture using `idempotencyKey` inside `CallOptions`.
- **Redis Eager Rehydration**: Detailed the new eager reconnect synchronization mechanism natively built into the `RedisAdapter`.
- **Health Observability**: Added documentation for the new `healthEndpoint` configuration that exposes `/health` and Prometheus `/metrics` instantly on the native node server.

## 1.0.0

### Patch Changes

- **CLI Documentation**: Added comprehensive documentation for the CLI tool, covering Project Setup, Simulation, Monitoring, and Development workflows.
- **Performance**: General documentation site performance improvements.
- Type mismatch in OCPPServer client event
- Comprehensive updates to `README.md` and `apps/docs`.
- New guides for **Middleware**, **Clustering (Redis Streams)**, **Logging**, and **Connection Upgrades**.
- Added **Bun** and **Deno** integration examples
- Type mismatch in OCPPServer client event
- c2e1c7f: added packages rules, bumping version with chnages, uploading loading , fixed of potential linting fixes
