# ocpp-ws-board

## 1.1.0 (2026-12-20)

### Changed

- **Requires Node.js 22.12 or later** (`engines` was `>=20.0.0`), the same floor as `ocpp-ws-io` 3.2.0. Node.js 20 reached end of life on 2026-04-30. The build targets Node 22.
- **Disconnect and Remove close a charger with a close frame.** The board dropped the socket, so the charger saw 1006 and no reason. It now sends code 1000 with the reason `Board operator disconnect` (or `Board operator purge`), and drops a charger that does not answer the close frame within 5 seconds.
- **A calmer board.** Colour now marks state only: green online, amber warning, red error, grey offline. A status is a coloured dot and plain text. Security, message direction and frame type are plain text, and only CALLERROR frames are red. The Chargers page has one filter row: search, a status switch with counts (All, Online, Offline, Needs attention, and Evicted when a charger is evicted), protocol, sort, refresh and export. The "Recently connected" chips and the second row of status and protocol pills are gone, since they repeated those filters. Charger initials share one neutral colour, online dots no longer pulse, selected chips and timeouts are outlined rather than filled, page subtitles say what each page shows, table rows are shorter, and IDs and payloads use one regular-weight monospace font. A Command Center quick preset no longer stays highlighted, because Heartbeat and Status both lit up at once.
- **One less dependency.** The board no longer installs `@fontsource-variable/raleway`, which it never loaded.
- **`hono` 4.13.27 or later, or 5.** The board's `hono` dependency accepts either major, so a project on Hono 4 or 5 can use its own copy.

### Added

- **Commands waiting to replay.** With the new `replayBuffer: { redis, prefix }` option, the Command Center lists the commands `replayBufferPlugin` holds for offline chargers, oldest first, with when each was queued, its failed replays and its payload. An operator can discard one after confirming. The board reads at most 200 offline chargers, the most recently disconnected first, through `GET /api/replay-queue`, and discards through `DELETE /api/replay-queue/:identity/:messageId`. It uses `readReplayQueue()` and `removeReplayCommand()` from ocpp-ws-io 3.2.1.
- **A charger on another node shows its messages and meters.** In a cluster, the charger page asks the board of the charger's node for its newest 100 messages, its session data and its meter report, over the `ocpp-ws-board:roster` channel. `GET /api/connections/:identity` adds `history` (the node asked, whether it answered, and how many messages it holds). The meters route adds `node`, and answers 504 when that board is silent for 3 seconds. An answer holds at most 1 MB, and each board answers at most 4 asks at a time. Events and command history stay on the charger's own board.
- **Shared workspace settings.** The Workspace page has a Shared settings section, backed by `GET` and `PUT /api/workspace`. An operator sets the workspace name shown in the sidebar, the Command Center's default timeout, whether times show in each browser's time zone or in UTC, and up to 50 chargers pinned for everyone. The Chargers page gains a Pinned view and a pin toggle on each row. The settings are saved in the `persist` snapshot as soon as they change, and a custom store can keep them with the new optional `getWorkspace` and `setWorkspace` methods. Theme, stars and the collapsed sidebar stay per browser.
- **Send a command to many chargers.** The Command Center has a Send to many chargers panel, backed by `POST /api/commands/batch`. It sends one command to every charger you tick, ten at a time, on this node and on the other nodes of a cluster. Chargers that are not connected, or are on a protocol the payload does not fit, are skipped with the reason. An operator can stop a batch, and the newest 20 batches are listed with each charger's answer and kept in the `persist` snapshot. The emergency message preset sends `SetDisplayMessage` with priority `AlwaysFront` and id `9001` to OCPP 2.0.1 and 2.1 chargers, and a clear preset removes it.
- **Alerts and webhooks.** `alerts` sets rules the server checks every `evaluateEveryMs` (30000 by default), whether or not anyone has the board open: a charger offline for `afterMs`, a charger whose answers are mostly errors (`errorRate`), and a burst of charger authentication failures (`authFailures`). Each alert that fires or resolves is POSTed to the configured webhooks, signed with HMAC-SHA256 when a `secret` is set, with a timeout and no redirects; failures go to `alerts.onError`. A new Alerts page lists open and resolved alerts, shows the open count in the nav, and lets an operator send a test webhook. `GET /api/alerts` shows webhook origins only. Open alerts are kept in the `persist` snapshot and are not sent again after a restart. In a cluster each board alerts only for its own chargers, and a charger online on another node is not reported offline.
- **Export as CSV or NDJSON.** The Messages, Security, Diagnostics, Commands and Chargers pages have an Export menu: CSV, NDJSON or JSON of the rows the page shows, after its filters. Two routes download everything the store retains: `GET /api/messages/export` (filters `identity`, `method`, `direction`) and `GET /api/security-events/export` (filters `category`, `identity`), with `format` set to `csv`, `ndjson` or `json`. A charger's Message Traffic tab downloads all of its retained frames. CSV starts with a UTF-8 byte order mark, and a text cell that starts with `=`, `+`, `-` or `@` gets a leading `'` so a spreadsheet does not run a charger-supplied value as a formula.
- **Viewer and operator roles.** In `custom` mode, `validate` can return `role: "viewer"` or `role: "operator"`. A viewer reads every page and export but gets 403 on sending a command and on disconnecting, reconnecting or removing a charger, and the board hides those controls: the Command Center composer, Send command links, and the disconnect and remove actions. Without `role` a user is an operator, so a `validate` written before roles keeps full access. Any other value signs in a viewer. `token` and `credentials` modes sign in operators. `/api/auth/login` and `/api/auth/session` report the role, and the `BoardRole` and `BoardUser` types are exported. `BoardEnvironment`'s `user` now carries `role`, so middleware that sets that user itself must set one.
- **Keep state across restarts.** `store: { persist: { load, save } }` saves a gzipped snapshot of the store and the command history every `intervalMs` (60000 by default) and in `cleanup()`, and loads it at start. `fileSnapshot(path)` keeps it in a file, created readable by its owner only and replaced through a temporary file. Restored chargers are offline until they reconnect, a charger that connects during the load keeps its live record, and a command still waiting for its answer comes back failed. Sign-in sessions and telemetry counters are not saved. A snapshot the board cannot read, or one from a newer board, goes to `onError` (`console.warn` by default) and is never overwritten. `board.ready` settles once the snapshot is loaded, and `cleanup()` now returns a promise that settles after the last save. The `BoardPersistOptions`, `BoardSnapshotStorage` and `BoardStoreSnapshot` types are exported.
- **Cluster graph.** The Cluster page draws every node, the chargers connected to each, message activity between a charger and its node, and roster traffic between boards, from `GET /api/cluster`. It works without `cluster` too, as one node named `local`. Links animate with traffic and are static lines under `prefers-reduced-motion: reduce`.
- **See every node of a cluster.** `cluster: {}` lists the chargers of every node on every board. The board talks over the server's own adapter, `server.adapter` (ocpp-ws-io 3.2.1 or later), and follows it when `setAdapter()` replaces it; `cluster.adapter` names another one. Each board announces its online chargers on the adapter every `heartbeatMs` (15000 by default) and each connect and disconnect as it happens. The chargers page gains a Node column, Settings names the nodes this board hears from, and `/api/connections` records carry `node` and `remote`. Commands reach a charger on another node through `server.sendToClient`, and Disconnect through `server.disconnectClient` (ocpp-ws-io 3.2.1 or later); both got 409 before. Remove stays on the charger's own node, where its records are. A node that stops announcing is dropped after three missed announcements, and at once when its board's `cleanup()` runs. Two boards with one `nodeName` each report it once through `cluster.onError` (`console.warn` by default) and on the Settings page. Boards in one process can share one adapter.
- **Chargers behind the protocol proxy.** The Integrations page lists each charger that talks through an `OCPPProtocolProxy`, with its versions, translation and error counts, and open transactions. A charger's row opens its transactions, each 2.x `transactionId` next to the 1.6 `transactionId` it stands for, with the last `seqNo` and the newest `eventType`, and its newest translation errors. The board pairs the IDs from what passes through `board.proxyMiddleware`, including the answer to StartTransaction, and keeps them in memory for up to 1000 chargers and 20 transactions each. `GET /api/proxy` returns them as `sessions`, described by the exported `ProxySession` and `ProxyTransaction` types. No ocpp-ws-io change is needed.
- **Meters & Energy tab for each charger.** A charger's page has a new tab built from the messages the board stores for it: MeterValues, StatusNotification, BootNotification, and the transaction messages of OCPP 1.6 (`StartTransaction`, `StopTransaction`) and 2.0.1 and 2.1 (`TransactionEvent`). It shows each connector's status, power, energy register, current, voltage and EV charge; power over the last 24 hours per connector, with a hover readout, a legend and a table view; energy per hour as a heatmap in the viewer's local time, with hours that have no readings hatched apart from 0 kWh; and charging sessions with their energy, duration and stop reason. Multipliers, units and per-phase samples follow OCPP's defaults. A charger that sends only its energy register gets power worked out from it. Power and the other instant figures clear once the newest reading is an hour old. Nothing is sent to the charger, and no ocpp-ws-io change is needed. `GET /api/connections/:identity/meters` returns the same report, and the `ChargerMeters` type describes it.
- **The Command Center checks a payload against the charger's schema.** As you type, the payload is checked against the OCA schema for the charger's OCPP version, and each problem is listed at its field, such as `csChargingProfiles.stackLevel must have required property 'stackLevel'`, with the allowed values for an enum. **Required fields** fills the payload with the fields the action requires. A payload with problems can still be sent, for conformance tests. New routes `POST /api/commands/validate` and `GET /api/commands/template`. Needs ocpp-ws-io 3.2.1.
- **Compare two frames.** On the Messages page, the compare button on two rows shows the differences between their payloads: each changed, added or removed field with its path, such as `chargingSchedulePeriod[0].limit`, and both values.
- **Open in Command Center.** A CALL the server sent opens in the Command Center with its charger, action and parameters filled in, from the row menu, the expanded row or the exchange view. The review checkbox still has to be ticked before sending.
- **Cluster adapter health.** The Integrations page's adapter card shows the stream backlog, read failures and overruns that `RedisAdapter.metrics()` reports, a 10-minute backlog trend, and a warning for each failure, with how much it rose. With no adapter, the card says so rather than showing placeholder metrics. `GET /api/adapter-health` returns the same report, and the `AdapterHealthReport` type describes it.
- **`/api/server` reports retention limits.** A new `retention` field holds `commands` (200) and `store`, the limits the store reports (`messages`, `securityEvents`, `errors`, `systemEvents`, `proxyEvents`, `smartChargeHistory`), or `null`. `CompressedMemoryStore` reports its limits as `limits`, and `BoardStorageAdapter` gains an optional `limits` for custom stores. The `BoardRetentionLimits` type is exported.
- **`BoardEnvironment` and `BoardIncomingMessage` are exported.** `expressAdapter()` and `createBoard()` return types that use them, and neither was exported. A project that emits declarations (`declaration: true`) could not export its board: TypeScript failed with TS2883.

### Fixed

- **The Overview's Command button names the charger.** It linked to `/commands?target=…`, which the Command Center does not read, so the charger was not filled in. It now uses `?identity=`.
- **The API reference describes the charger records the board sends.** `GET /api/connections` listed `status` and `protocol` query filters the route does not read, and `messageCount` and `lastMessageAt` fields it does not send. The single-charger route returns its messages in `messages`, not `recentMessages`.
- **The documented store defaults.** The integration guide listed `maxMessages` 5000, `maxProxyEvents` 1000 and `maxSmartChargeHistory` 500; the store keeps 10000, 2000 and 1000.
- **The Integrations page's proxy setup code translates.** It left out `proxy.translate(...)`, so a copied proxy had no translation map. It now passes `presets.ocpp16_to_ocpp21`.
- **The API reference's error codes.** It showed `Session expired` under 403; the board sends `Session expired. Sign in again.` with 401. The 403 section now lists the three refusals the board sends.
- **"Re-run action in composer" opened an empty composer.** The exchange view linked to `/commands?target=…`, which the Command Center does not read, so even the charger was not filled in. The link is now "Open in Command Center" for a CALL the server sent, and "Send command" with the charger filled in for any other exchange.
- **The logo, favicon and app icons show when the board is mounted under a path.** The sidebar and sign-in logo loaded `/logo.svg` from the site root, so a host that serves the board at a `basePath` such as `/board` answered 404 and the logo was blank. The logo is now bundled into the page. The board also ships a PNG favicon for browsers that do not use SVG favicons, an `apple-touch-icon`, and a web manifest with 192 and 512 px icons. All of them load relative to `basePath`, so the tab icon, the home-screen icon and an installed app's icon show.
- **The Integrations page setup code compiles.** It called `createBoard({ port })`, `server.registerPlugin()`, `new OCPPProxy({ upstreamUrl })` and `new SmartChargingEngine({ maxGridKw })`, none of which exist. The snippets now use `server.plugin()`, serve `board.app`, pass `board.proxyMiddleware` to `OCPPProtocolProxy` so translations are recorded, and give the engine its required `siteId` and `dispatcher`. A test compiles them against the published types.
- **The Workspace page shows the store's real limits.** It said 1,000 messages and 500 security events whatever the store kept; the default store keeps 10,000 messages and 1,000 security events. It also claimed dual-protocol support with one protocol in use, and called server session records charging sessions.
- **Filters show their labels.** On the Messages, Security, Diagnostics, Commands and Telemetry pages, a filter showed its raw value, so five Messages filters all read "All". They now read "Both directions", "All types" and so on.
- **Badges keep the case of their text.** Badges capitalised every word, so latency showed as "38 Ms", and an identity such as `cp-01` would have shown as "Cp-01".
- **Smaller fixes.** The breadcrumb names the Integrations and Help pages instead of "Workspace". The Overview uptime card shows when the board started instead of "Zero downtime recorded" and a bar fixed at 100%. Counts read "1 charger", not "1 chargers".
- **The Help page points at `/api/server` for the health status.** It named `/api/diagnostics`, which the board does not serve (404).
- **`expressAdapter()`'s handler serves its API on a plain `node:http` server** (N3). It expected the URL as Express passes it to a handler mounted at `basePath`, without the prefix. A `node:http` server passes the whole URL, so every `/board/api/*` call got the page's HTML instead of data. The handler now removes the part of `basePath` that Express has not already removed (`req.baseUrl`), so it works under `node:http`, under `app.use(basePath, handler)`, on a nested router, and at an Express app's root.

### Security

- **Sign-in compares secrets in constant time, and an empty secret is refused.** The token, username and password were compared with `===`, and a wrong username skipped the password check, so response times could reveal how much of a secret matched and whether a username was right. They are now compared with `timingSafeEqual` on SHA-256 digests, and both credentials are checked on every attempt. A `token` or `password` set to an empty string, such as an unset environment variable, let an empty sign-in in as an operator; `createBoard` now throws `auth.token must be a non-empty string` (or `auth.password`) instead of starting.
- **The session cookie is `Secure` when the board is served over HTTPS** (BD1). The `board-session` cookie had no `Secure` flag, so a browser could send it over plain HTTP. It is `Secure` when `publicOrigin` is `https://`, or, without `publicOrigin`, when the request arrived over HTTPS. Login and logout both set it.
- **`hono` is required at 4.13.26 or later.** The board's server runs on `hono`, and versions before 4.13.16 carry five moderate advisories. The dependency range was `^4.13.12`; it is now `^4.13.26`.

## 1.0.1 (2026-10-13)

### Changed

- **`createBoard()` takes its options as optional, and `auth` too.** Left out, `auth` is `{ mode: "none" }`: anyone who can reach the board uses it, the Command Center included. Set `auth` wherever the board is reachable by others. Before, `auth` was required by the types, and `createBoard()` without it threw a `TypeError`.

### Fixed

- **The Security and Diagnostics pages no longer recompute on every render.** Their event and error lists were rebuilt as a new array on each render (`… ?? []`), so the statistics and filters memoised on them were recalculated every time. The lists are now memoised on the data they come from.

## 1.0.0 (2026-10-11)

### Features & Highlights

- **General Availability Release**: Official production-ready stable release of `ocpp-ws-board` with multi-protocol support for OCPP 1.6, 2.0.1, and 2.1.
- **Messages & Packet Inspection Studio**:
  - Multi-view modes: Live Traffic, Correlated Exchanges (automatic pairing of CALL requests with CALLRESULT responses and latency tracking), Protocol Errors & Exceptions, and Charger Activity breakdown.
  - Quick presets: Calls only, Errors only, Transactions, Heartbeats & Status, Slow RPCs (>100ms).
  - Clickable interactive table rows with inline payload expansion and JSON copying.
- **Interactive RPC Command Center**:
  - Live operator RPC composer with built-in parameter presets for standard actions (RemoteStartTransaction, RemoteStopTransaction, Reset, UnlockConnector, TriggerMessage, ChangeAvailability, etc.).
  - Target station selector with live connection status pills and input validation.
  - Command audit log tracking sent parameters, responses, latencies, and execution status.
  - Optional read-only deployment toggle via `commandsEnabled: false` in `BoardOptions`.
- **Security Events Studio**:
  - Dedicated monitor for authentication failures, rate limiting spikes, anomalous packets, and protocol violations.
  - Severity classification (Critical, High, Medium, Low) with filter presets.
  - Inline accordion row expansion directly beneath targeted incidents.
- **Diagnostics & Lifecycle Studio**:
  - Real-time exception tracker with formatted monospace stack traces.
  - Host lifecycle event monitor tracking client evictions, backpressure triggers, pong timeouts, config reloads, TLS updates, and shutdowns.
  - Inline accordion row expansion directly beneath targeted diagnostic records.
- **System Telemetry & Live Infrastructure Monitoring**:
  - Interactive SVG Area charts with metric switching (throughput req/s, average latency, error rate, memory, active connections).
  - Live process memory tracking (Node.js Heap used, Heap allocated, RSS) and socket concurrency percentage relative to server peak.
  - Inline historical telemetry snapshot inspector.
- **Configurable Bounded Ring Buffer Storage**:
  - Introduced `StoreOptions` with customizable bounds (`maxMessages: 10000`, `maxProxyEvents: 2000`, `maxSmartChargeHistory: 1000`).
  - High-performance in-memory compression via `zlib` deflateSync/inflateSync to prevent heap leaks.
  - Pluggable `BoardStorageAdapter` interface for external persistent databases (PostgreSQL, SQLite, Redis).
- **Modern Dashboard UI & Accessibility**:
  - Full Shadcn UI / Tailwind CSS v4 design with Dark, Light, and System theme synchronization.
  - Responsive collapsible icon rail sidebar navigation.
  - Dedicated Help & Shortcuts studio (`/help`) and modal cheat-sheet (`?` or `Ctrl+/`).
  - Safe signout confirmation dialog preventing accidental session termination.
- **Framework Adapters & Zero-Overhead Integration**:
  - First-class adapters for Express / Connect (`expressAdapter`), Hono / Fetch (`honoAdapter`), and NestJS (`BoardModule`).
- **Bundle & Performance Optimization**:
  - Route code-splitting with dynamic `React.lazy()` imports, reducing initial bundle size to < 300 kB with zero Vite chunk warnings.
  - Added clean build pipeline eliminating legacy declaration artifacts from packages.

## 0.2.1-alpha.1 (2026-10-04)

### Changes

- **`ocpp-ws-io` peer range is now `^3.0.0`** (was `^2.3.2`): the board is built and tested against `ocpp-ws-io` 3.0.0.
- **Requires Node.js 20 or later** (new `engines` field: `>=20.0.0`), the same floor as `ocpp-ws-io` 3.0.0; Node 18 reached end of life in April 2025. The build now targets Node 20.

## 0.2.0-alpha.0 (2026-10-02)

### Changes

- **Smaller install.** The dashboard UI ships prebuilt in `dist/public`, so its build libraries (React, Base UI, Tailwind, Recharts and others) moved from `dependencies` to `devDependencies`. Installing the package now pulls in only `hono` at runtime.
- **`ocpp-ws-io` peer range is now `^2.3.2`** (was `*`), so a future major release of `ocpp-ws-io` is not picked up without a matching board release.

### Fixes

- Message and security log filters fall back to "all" when a dropdown selection is cleared, instead of filtering on an empty value.

## 0.1.0 (2026-04-13)

### Features

- **Real-time OCPP Message Inspector**: Live deep packet inspection of OCPP 1.6J and 2.0.1 payloads with filtering by method, direction, and type
- **Connection Management Dashboard**: Monitor all connected charging stations with real-time status, protocol version, and connection metadata
- **Server Logs Viewer**: Terminal-style logs interface with auto-scroll, pause/resume, search, and export capabilities
- **Telemetry & Metrics**: Real-time charts for messages per second, latency, error rates, memory usage, and connection counts
- **Security Events Monitor**: Track authentication failures, rate limiting, protocol violations, and policy rejections
- **Multi-Framework Support**: Adapters for Express, Hono, and NestJS
- **Authentication System**: Token-based, credentials, and custom auth modes with session management
- **SSE Streaming**: Server-Sent Events for real-time message and telemetry updates
- **Dark/Light Theme**: Full theme support with system preference detection
- **Responsive Design**: Mobile-first responsive layout with collapsible sidebar

### Architecture

- **Frontend**: React 19 + Vite + TypeScript + Tailwind CSS 4
- **Backend**: Hono framework for REST API and SSE streams
- **State Management**: In-memory ring buffers with configurable limits
- **Real-time**: EventSource/SSE for live updates
- **UI Components**: Shadcn/ui with custom theming
