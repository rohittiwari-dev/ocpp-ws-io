# ocpp-ws-io

## v3.2.1 - Fixes from the 3.2.0 test report, strict mode as in ocpp-rpc, and types checked on TypeScript 5.4 to 7.0 (2026-12-20)

Fixes from a test report on 3.2.0 (findings B1, B2, B2b, B3, B4, B5, N4, R1, TR1). Two fixes change a documented behaviour: `broadcastBatch()` no longer rejects when the adapter fails, and `maxPayloadBytes` defaults to 1 MiB. [Upgrading to 3.2.1](https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/upgrading-to-v3-2-1) lists each change that can affect your code, and what to do. Type fixes from a project moving from ocpp-rpc to 3.2.0 (T1, T3, T6) and from checking the published types on TypeScript 5.4 to 7.0 under each module setting (K3, E3, E4), and from a second pass over every type a user can name or pass (M3 to M6, B4, B6). Two type changes can stop code compiling: `sendBatch()` results and `reconfigure({ strictModeMethods })`, both under Changed.

### Changed

- **On a client or route for several versions, `ctx.params` has every version's fields, so the editor suggests them** (UX1, UX1a). An editor suggests only the fields every version has, and versions often share none: on a client for 1.6 and 2.0.1, `ctx.params.` in a `BootNotification` handler suggested nothing until `ctx.protocol` was checked. Now each version's request also has the fields only the others have, as optional `never`, named `NotInThisVersion<...>` in hover text. A field of another version reads as `undefined`, and checking `ctx.protocol` still narrows to the version's request. The answers of `call()`, `safeCall()` and `sendToClient()` on several versions work the same way. What you may notice in type tests: in a narrowed branch, `toEqualTypeOf<RequestOf<V, M>>()` fails, `keyof typeof ctx.params` includes the other versions' keys, and `Required<typeof ctx.params>` cannot be built. Assigning `ctx.params` to `RequestOf<V, M>` works as before; check it with `toExtend<RequestOf<V, M>>()`. One version's types are unchanged.
- **The framework contexts keep the server's protocols** (FW1). The Express, Fastify and Hono contexts and the NestJS `OcppService` took a server for every protocol, so on a server with `protocols: ["ocpp1.6"]` their `sendToClient()` and `safeSendToClient()` accepted 2.0.1 actions and payloads, and `getClient()` returned a client for every version. `createOcppExpressContext()`, `createOcppFastifyContext()`, `createOcppHonoContext()`, `attachOcppExpress()` and `attachOcppHonoNode()` now keep the server's protocols, so a wrong-version action is a type error. Type the NestJS service as `OcppService<"ocpp1.6">`. `req.ocpp`, `request.ocpp` and `c.get("ocpp")` are declared once for every app and still accept every version. On `OcppService`, `sendToClient` and `safeSendToClient` are now read-only properties bound to the server, so a subclass can no longer override them as methods.
- **`BrowserOCPPClient` takes only the events it emits** (BR1). `BrowserClientEvents` ended in an index signature, so `client.on("conect", …)` compiled and its listener never ran. Any name outside `open`, `close`, `closing`, `disconnect`, `error`, `connecting`, `reconnect`, `message`, `call`, `callResult`, `callError`, `callResultError` and `badMessage` is now a type error, in `on()`, `once()`, `off()` and `emit()`. An app that emitted its own event names on the client needs its own emitter for them.
- **The protocol proxy's events are typed** (PX1). `OCPPProtocolProxy` listeners got untyped arguments, though the docs listed each event's signature, so `proxy.on("connection", (identity: number) => …)` compiled. Its events now come from the exported `ProxyEvents` map, so a listener with the wrong arguments is a type error and the editor suggests the event names. A mapper or middleware that throws something other than an `Error` now reaches `translationError` and `middlewareError` listeners as an `Error`, and the CALLERROR sent for such a mapper carries the thrown text instead of "Unknown error occurred".
- **`maxPayloadBytes` defaults to 1 MiB** (R1). It was 64 KB, but OCPP sets no limit and valid messages pass it: a 2.0.1 `NotifyReport` with 200 variables is 87 KB and a 1.6 `GetConfiguration` answer with 400 keys 74 KB. The server closed such a frame with 1009, and the charger sent it again after every reconnect. Now the default is 1048576 bytes, which still bounds one frame. Set `maxPayloadBytes: 65536` to keep the old limit.
- **A strict mode CALLERROR names the schema problems, and stays small** (SM-4, SM-9). The CALLERROR for an incoming message that broke its schema had empty `errorDetails`, and its description listed every problem: a 29 KB Heartbeat with 3000 unknown fields got a 126 KB answer, more than 4 times the call, which can break the peer's own frame limit. Now `errorDetails` is `{ errors: [{ path, keyword, message }] }` for the first 10 problems, with `more` counting the rest; a field name in `path` is cut to 120 characters, and the description to 1024. Neither echoes the payload. A thrown validation error carries the same details on the side that sends.
- **Strict mode refuses to send a message ID over 36 characters** (SM-5b). It refused such IDs from peers but sent its own, so an `idGenerator` or `idempotencyKey` longer than 36 characters reached a strict peer, which refused the call. Now `call()` and `send()` reject with a `TypeError` before the frame is written, on `OCPPClient` and the server's connections. Without `strictMode`, nothing changes.
- **Strict mode refuses an action it has no schema for, as ocpp-rpc does** (S3). A vendor action such as `VendorPing` on a strict `ocpp1.6` connection went through unchecked. Now a call you send rejects before it is sent, with an `RPCNotImplementedError`, and a call you receive is answered with the CALLERROR `NotImplemented` without running its handler (ocpp-rpc sends `ProtocolError`; OCPP-J defines `NotImplemented` as an action the receiver does not know). Both emit `strictValidationFailure`. To keep a vendor action, add its schema in `strictModeValidators`, list the actions to validate in `strictModeMethods`, leave its protocol off a `strictMode` list, or set `strictMode: false` on its route. Applies to `OCPPClient` and the server's connections.
- **Strict mode needs `protocols` on the client and in `reconfigure()`** (S1, SM-1). `new OCPPClient({ strictMode: true })` without `protocols`, and `reconfigure({ strictMode: true })` on a server or client without them, were accepted and validated nothing. They now throw `strictMode requires protocols to be specified`, as the `OCPPServer` constructor did and as ocpp-rpc does.
- **A route's strict mode is checked when the route is configured** (SM-6). A route whose `config({ strictMode })` covered a protocol without a validator refused each connection with HTTP 500. `config()` now throws, and `server.reconfigure()` checks every route again. A route with `protocols: []` on a strict server negotiates no protocol, so it must set `strictMode: false`, or `config()` throws.
- **`sendBatch()` resolves to one result per call, each typed by its own call** (B6). It resolved to an array of the union of every call's answer, so `const [config, reset] = …` typed both the same. A call with empty params, such as `{ method: "ClearCache", params: {} }`, next to any other call made that union every answer of the version. Now `config` is the `GetConfiguration` answer and `reset` the `Reset` answer, each `| undefined`. A batch passed as an array variable still resolves to an array. Code that assigns the results to an `Array<…>` it declared still compiles.
- **`reconfigure()` checks `strictModeMethods` against the configured versions** (M5). `server.reconfigure({ strictModeMethods: ["TransactionEvent"] })` compiled on a 1.6 server, though the constructor refused it. It is now a type error, as in the constructor, on `OCPPServer` and `OCPPClient`.
- **`replayBufferPlugin` skips a queued command whose params are not a JSON object.** It sent one on as a CALL with that payload, which no OCPP schema allows. Such entries only come from a Redis list edited by hand or another writer; the plugin logs a warning naming the action and moves on to the next command.
- **A protocol without types takes any action name, as in ocpp-rpc** (WS-2). With `protocols: ["ocpp1.6", "vendor-x"]` and no types declared for `vendor-x`, `client.call("vendor-x", "Ping", params)` failed with TS2769 and needed `unchecked("Ping")`. Now `call()`, `safeCall()`, `handle()`, `removeHandler()`, `sendToClient()` and `safeSendToClient()` take any action name after a version without types. When no listed protocol has types, or with `protocols: []`, the version can be left out, and `send()`, `callImmediate()`, `broadcast()` and `broadcastBatch()` take any name too: `client.call("Ping", params)`. Typed versions still check their names and payloads, and the editor still suggests them. A server without `protocols` is unchanged: its names are checked against the OCPP versions. Run time is unchanged, so strict mode still needs a validator for each protocol it covers. Applies to `OCPPClient`, `BrowserOCPPClient`, the server's connections, `OCPPServer` and routers.
- **`RedisLikeClient` lists the commands `RedisAdapter` sends** (RD1). It listed `publish`, `subscribe` and `unsubscribe` only, so a client typed by hand compiled without `get`, `set`, `del`, `eval`, the stream commands or pipelines, and the adapter failed at run time when it first sent one. It is now an ioredis client (`IoRedisClient`) or a node-redis client (`NodeRedisCommands`), and `pubClient`, `subClient`, `blockingClient` and `createDriver()` check them. ioredis 5 and 6 clients and node-redis 4 and 5 clients fit as before. A hand-built object that has only some commands is now a type error. Add the missing commands, or cast a test double. A class cannot `implements RedisLikeClient` any more, because it is a union: implement `IoRedisClient` or `NodeRedisCommands`.
- **voltlog-io is now `^1.0.11`.** 1.0.9 was published from the 1.0.8 code. 1.0.11 exports the option types of `heapUsageMiddleware` and `ipMiddleware`, so `ocpp-ws-io/logger` exports `HeapUsageOptions` and `IpMiddlewareOptions` too. Logging in ocpp-ws-io behaves as before.

- **ES modules get the ES module declarations** (E4). Each entry point gave one `types` file to `import` and `require`, so TypeScript read the types as CommonJS in an ES module. Under `module: node16` or `nodenext` before TypeScript 5.8, `ocpp-ws-io/hono` failed with TS1479. `import` now has its own `.d.mts` files. Runtime files are unchanged.
- **`broadcastBatch()` reports an adapter failure per identity instead of rejecting** (B4). When the adapter's presence lookup or publish failed or did not settle within `timeoutMs`, the promise rejected with a `TimeoutError`, and the caller lost the result for the chargers on this node, which had already received the call. Now the identities that step was for are listed under `failed`, each with the adapter's error, and the promise resolves. Code that caught the rejection should read `failed` instead.

### Added

- **Editor hints where no protocol has types** (OP2). With `protocols: []`, or only protocols without types such as `"vendor-x"`, any action name and any object are accepted, and an editor suggested nothing. It now suggests the OCPP action names, and for an OCPP action the request's fields: in the params of `call()`, `safeCall()`, `callImmediate()`, `sendToClient()`, `safeSendToClient()`, `broadcast()` and `broadcastBatch()`, and in `ctx.params` of a handler registered by name on `OCPPClient`, `BrowserOCPPClient`, the server's connections and routes. What compiles is unchanged, and typed clients are unchanged.
- **`ocpp fuzz` and `ocpp load-test` take `--duration <seconds>`** (C1). Both ran until Ctrl+C, so a timed or scripted run had to be killed, and a killed run wrote no report. They now stop at `--duration`, on Ctrl+C or on SIGTERM, and each way prints the final counts and writes the report.
- **`strictValidationFailure` carries ocpp-rpc's fields** (S4): `messageId`, `method`, `params`, `result`, `outbound` and `isCall`, next to `message` and `error`, so listeners written for ocpp-rpc work unchanged. The payload type is exported as `StrictValidationFailure`.
- **The types public methods use can be imported** (M3, M6). A project that emits declarations failed with TS2742 or TS2883 when it exported `server.log`, a configured router or a `sendBatch()` result, because their types had no exported name. Now exported: from `ocpp-ws-io`, `RequestOf`, `ResponseOf`, `SendRequestOf`, `StrictModeMethod`, `StrictServerOptions`, `RelaxedServerOptions`, `BatchCall`, `BatchResult`, `BatchResults`, `AnyOCPPRouter`, `LoggerLikeNotOptional` and `StreamEntry`; from `ocpp-ws-io/adapters/redis`, `RedisLikeClient`, `RedisPubSubDriver` and `StreamEntry`; from `ocpp-ws-io/plugins`, `AmqpEvent`, `KafkaEvent`, `MqttEvent`, `RedisPubSubEvent` and `WebhookEvent`; from `ocpp-ws-io/proxy`, `CallMessage` and `TranslatedCall`.
- **`EmptyObject`**, from `ocpp-ws-io` and `ocpp-ws-io/browser`: the payload of an action with no fields.
- **`PluginLogger` and `LogDetail`**, from `ocpp-ws-io` and `ocpp-ws-io/plugins`, the type of every plugin's `logger` option, and `SessionLogLogger` for `sessionLogPlugin`, which needs `info` and `warn`.
- **`LogEntry`**, the record `logging.handler` receives, from `ocpp-ws-io` and `ocpp-ws-io/browser`. It was a type from `voltlog-io/client`.
- **`server.disconnectClient(identity, options?)` closes a charger's connection on any node.** A charger on this node is closed directly. With an adapter, a charger on another node is closed by that node, which answers once the socket is closed. It resolves `true`, or `false` when no node holds the charger, and rejects with a `TimeoutError` when the owning node does not answer within `timeoutMs` (else `callTimeoutMs`) plus `remoteCallGraceMs`. `options` takes `code`, `reason`, `awaitPending`, `force` and `timeoutMs`, typed as the new `DisconnectClientOptions`. Every node needs 3.2.1: an older node that holds the charger answers that it is not found.
- **`readReplayQueue()` and `removeReplayCommand()` in `ocpp-ws-io/plugins`.** They list the commands `replayBufferPlugin` holds for a charger, oldest first, with each one's `method`, `params`, failed `attempts` and `queuedAt`, and remove one by its `messageId` so it is never sent. They need `lrange` and `lrem` on the Redis client (`ReplayQueueRedis`), and take the plugin's `prefix`.
- **`IoRedisClient` and `NodeRedisCommands`**, from `ocpp-ws-io/adapters/redis`: the two client shapes `RedisLikeClient` joins.
- **`UntypedProtocol<P>`, `UncheckedName<P>` and `VersionActionName<P, V>`**, from `ocpp-ws-io`: the protocols among `P` without types, and the action names the calls above take, for code that wraps them.
- **`server.adapter`.** A read-only getter for the adapter passed to `setAdapter()`, or `null` before it and after `close()` detaches it.
- **`Validator.check()` and `Validator.schemaFor()`.** `check(schemaId, params)` returns every problem a payload has against its schema as a `ValidationIssue`: a JSON Pointer `path` to the field, the schema `keyword`, a `message` that names the allowed values for an enum, and the `errorCode` a CALLERROR carries in that version. It never throws. `schemaFor(schemaId)` returns a copy of a registered schema. Both take the ids strict mode uses, `urn:<Action>.req` and `urn:<Action>.conf`, and work on the validators `getStandardValidator()` and `createValidator()` return. `validate()` is unchanged. The ocpp-ws-board Command Center uses them to check a payload field by field before it is sent.

### Fixed

- **`ocpp load-test` reconnects a dropped charger** (C2). It drops about 5% of its connections every 30 seconds to load the server's reconnect path, but never reconnected, so **Connected** only fell (300 to 288 in a 5-minute run). A dropped charger now connects again after 5 seconds, counted as **Reconnects**. A refused connection counts as **Failed** only; it also lowered **Connected** and raised **Dropped**, which could go below zero.
- **`ocpp bench` measures the server, not a timer** (C3). Each client sent a Heartbeat every 10 ms whether or not the last one was answered, so the throughput was capped by the platform's timer (about 64 messages a second per client on Windows: 316 msg/s for 5 clients against a server answering in 0.6 ms). Each client now sends its next Heartbeat when the answer arrives, one call outstanding: about 13,000 msg/s for the same run.
- **The editor suggests action names when the rest of the call is already written** (ED1). Asking for suggestions inside `call("", {})`, `handle("", () => …)`, `safeCall`, `send` or `sendToClient` never returned, on every client, server connection and the browser client; with nothing after the name it worked. TypeScript walked the exact-key check of every possible payload while the payload type was still unknown. The names now come back at once. Type checking and the exact-key errors are unchanged; the error now shows the check as `NoInfer<{ … }>`.
- **`handlerError` is emitted only when the handler ran** (H1). An incoming call for an action with no handler (`NotImplemented`) or one strict mode refused also emitted `handlerError`, so `onHandlerError`, `metricsPlugin`, `otelPlugin` and `sessionLogPlugin` counted calls no handler saw. Those calls still get the same CALLERROR, and `callError` and `strictValidationFailure` still report them.
- **An empty interface answers an action with no fields** (B4). `client.handle("StatusNotification", async (): Promise<Acknowledged> => ({}))` with `interface Acknowledged {}` failed with TS2769: OCPP 1.6's eleven fieldless payloads were `Record<string, never>`, which an interface does not fit. They are now `EmptyObject`, which takes `{}`, an empty interface or `Record<string, never>`, and still refuses any key, a number or a string. `ocpp generate` writes the same type, imported from `ocpp-ws-io`.
- **The plugins take `server.log` and pino as their logger** (M4). The `logger` option of `circuitBreakerPlugin`, `messageDedupPlugin`, `rateLimitNotifierPlugin`, `replayBufferPlugin`, `schemaVersioningPlugin`, `sessionLogPlugin`, `asyncWorkerPlugin` and `connectionGuardPlugin` was typed as functions taking `unknown`, so `server.log` and a pino logger failed with TS2322. It takes any logger whose methods take a message and details.
- **An extra key inside an array is named with its path** (ExactKeys). The error read `setVariableData.[]extra`; it now reads `setVariableData[].extra`.
- **A typed connection fits the plain type on TypeScript 5.x** (T1). On TypeScript 5.4 to 5.9, `OCPPServerClient<"ocpp1.6">` did not fit `OCPPServerClient`, a `Map` of them or an `on("client")` annotation (TS2345, TS2375, TS2379), and nor did typed `OCPPClient`, `OCPPServer` and routers. So the framework bindings and the bundled plugins did not take a typed server. `BrowserOCPPClient<"ocpp1.6">` did not fit `BrowserOCPPClient` on any version. All of them fit now. A plain connection still does not fit a typed one.
- **An option given as `undefined` compiles with `exactOptionalPropertyTypes`** (K3). `pingIntervalMs: env.PING ? Number(env.PING) : undefined` failed with TS2345, though the option keeps its default at run time. The options of `OCPPServer`, `OCPPClient` and `BrowserOCPPClient`, of `reconfigure()`, `call()` and `close()` now take `undefined`.
- **Every options type takes an option given as `undefined`** (K5). K3 fixed this for the options of `OCPPServer`, `OCPPClient` and calls only. With `exactOptionalPropertyTypes`, `circuitBreakerPlugin({ failureThreshold: env.X ? Number(env.X) : undefined })` still failed with TS2379, and so did the options of every plugin, `RedisAdapter`, the Express, Fastify, Hono and NestJS bindings, `SmartChargingEngine`, the profile builders, the proxy, a route's `config()`, `rateLimit`, `connectionRateLimit`, `logging`, CORS, compression and the health endpoint. They now take `undefined`, which keeps the default. `TLSOptions` is unchanged: `updateTLS()` merges the update over the current options, so `cert: undefined` would remove the certificate.
- **`ocpp generate` writes types that compile for schemas outside the OCA set** (CG1 to CG11). An action named `my-action`, a nested key such as `"x-id"`, an enum value with a quote or a backslash, a `$ref` to `#/$defs/…` and a protocol name that starts with a digit each produced a file that did not compile. A top-level `$ref` or `allOf`, a tuple (`items` as a list, or `prefixItems`) and an `additionalProperties` schema were typed as any JSON value. A SEND message whose name has `_` or `-` was left out. Each is now typed from its schema. A name that is not an identifier keeps its name as the map key, and its types use `_` in place of each character an identifier cannot hold (`my_actionRequest`). The library's own generated types are unchanged.
- **A wildcard handler's `ctx.protocol` is one of the client's protocols** (WS-7). It was `string`, so `client.handle((ctx) => …)` on an `OCPPClient<"ocpp1.6">` lost the version. A handler written for another version's connections is now a type error.
- **`SmartChargingEngine`'s `addListener`, `removeListener`, `prependListener` and `prependOnceListener` take only its events.** They took any event name, as `on`, `once` and `off` did not.
- **A session key can be declared as a `Date`** (T6). Declaring `lastSeen: Date` on `OCPPSession` failed with TS2411 when `skipLibCheck` is off, though `ctx.accept({ session })` takes a `Date`. A `Date` stored through the cluster adapter is still read back on another node as its ISO string.
- **The types load under `moduleResolution: node10`** (T3). The declarations imported `voltlog-io/client`, a subpath `node10` cannot resolve, so every import failed with TS2307 when `skipLibCheck` is off. `node10` is the default for `module: commonjs` before TypeScript 6.
- **The types load without `esModuleInterop`** (E3). The declarations default-imported `ws`, which failed with TS1259.
- **`close()` no longer waits for calls that never reached the socket** (B1). A call queued behind an outstanding one, or buffered while the client reconnected, stayed pending until its own timeout, and `close()` waited for it. Such a call now rejects at once with "Client closed before the call was sent", and `close()` returns. Applies to `OCPPClient` and the server's connections.
- **A `client` listener that throws closes the connection with 1011** (B2, B2b). The throw reached the upgrade handler, which dropped the socket (1006) after the charger had seen the connection open, and emitted `upgradeError`. Now the server logs the error with the identity, emits `error` with a message that names it, and closes the connection with 1011 "Internal error". This covers listeners on the server and on routes, and the common cause: one action handled twice for one connection.
- **`replayBufferPlugin` queues only commands it would replay** (B3). A command outside `replayable` was answered `Queued` while its charger was offline, then dropped when the charger came back. A command that `replayable` refuses at age 0 is now not queued, and its caller gets the usual offline error.
- **The proxy keeps a resent StopTransaction as the same `Ended` event** (B5). A charger that lost the answer to a StopTransaction and sent it again produced a second `TransactionEvent` with a new transaction ID and `seqNo` 0. A stop with the same `transactionId`, `meterStop` and `timestamp` as the last answered stop is now sent with the same transaction ID and `seqNo`.
- **The close code for a refused frame is reported as sent** (N4). A frame over `maxPayloadBytes`, or one that is not valid UTF-8 or breaks the WebSocket framing, closes the connection with 1009, 1007, 1002 or 1008. The side that refused it reported 1006 in its `close` event. It now reports the code it sent. Applies to `OCPPClient` and the server's connections.

### Docs

- A handler registered without a version on a connection for several versions is checked against all those versions' answers together, so an answer for the wrong version compiles. The type safety page said the answer must fit every version; it now says so, and how to check each version's answer.
- `translateCallResult()` documents its `call` argument, which transaction answers need (TR1).
- `server.reconfigure()` reaches only connections that open afterwards; `send()` returns a rejected promise; the proxy beta note is gone.

## v3.2.0 - Fixes from the 3.1.1 test report, typed handlers and routes, and ten new options (2026-12-15)

Fixes from a test report on 3.1.1 (findings H1-H7, M1-M14, L1-L10, S3, S5, X1-X3, X6-X9, X11-X18), the type gaps it and the sample backend found (T17, TY11-TY14, BX1-BX12), the gaps the sample backend found in the proxy and router (N1, N2, N5) and ten features from its backlog (F1-F10). Node.js 22.12 or later is now required. The changes that can affect your code or your peers are under Changed, and in [Upgrading to 3.2](https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/upgrading-to-v3-2) with what to do for each.

### Changed

- **Node.js 22.12 or later is required** (was 20). Node.js 20 reached end of life on 2026-04-30. `engines` is `>=22.12.0`, and the build targets Node 22. npm warns when you install on an older version, and refuses with `engine-strict`. 22.12 is the first Node 22 release that loads ES modules with `require()` without a flag, which NestJS 12 and Hono 5 need from CommonJS.
- **OCPP payload types are JSON values** (BX3). They were interfaces, which TypeScript never assigns to an index signature, so a payload could not go where a `JsonValue` is expected: a session key declared on `OCPPSession` (TS2411), or your own function that takes JSON. The payload types in `OCPP16`, `OCPP201` and `OCPP21` are now `type` aliases, and so are `BroadcastResult`, `BroadcastBatchResult` and `MetricsSnapshot`. `CustomDataType`'s extra keys take `JsonValue` (was `JsonValue | undefined`). The maps such as `OCPP16Methods` stay interfaces, so module augmentation works as before. Code that merges fields into a payload type by declaring an interface of the same name no longer compiles; extend the type instead. `ocpp generate` still writes interfaces.
- **Values off the wire are typed as JSON** (BX8). They were `unknown` or `Record<string, unknown>`, so reading one took a cast. A frame is checked to be a JSON object before your code sees it, and now its types say so: a wildcard handler's `ctx.params`, middleware `params` and `payload`, `strictValidationFailure`'s `message` (and `onValidationFailure`'s) and CALLERROR details are `JsonObject`; `rateLimitExceeded`'s `rawData` (and `onRateLimitExceeded`'s and `onLimitExceeded`'s) is a `JsonValue`; `onBeforeReceive` gets the socket's `RawData`. What you send is typed the same way. A wildcard handler (on a client or a route) answers with an object, so a string, which threw at runtime, is a type error. RPC error `details` and `createRPCError()`'s take a `JsonObject`, so a `Date`, which arrived as a string, is a type error. A smart charging session's `metadata` is a `JsonObject`, as `getSnapshot()` is for `JSON.stringify`. Code that puts `undefined` values or values of an `interface` type in error details or metadata must leave them out or use `type` aliases.
- **The proxy's protocols are typed as OCPP versions** (BX10). `upstreamProtocol` and `OcppWsIoAdapter`'s `protocols` took any string, so a typo such as `"ocpp16"` compiled and failed at the handshake. They now take `OCPPProtocol`, which includes a protocol you declare in `OCPPMethodMap`, and `protocols` takes a readonly list. A protocol read from configuration as a `string` must be checked first.
- **What an `outgoing_call` middleware returns resolves `call()`.** The value was dropped, and `call()` always resolved with the charger's answer. A middleware that returns a value now replaces the result. One that returns nothing passes the outcome on, result or error, so `await next();` with no `return` behaves as before. On `OCPPClient`, the server's connections and `BrowserOCPPClient`.
- **A middleware that catches the error from `next()` keeps its own result.** After every middleware, the chain awaited `next()` again, so a middleware that caught the error and returned a value had it replaced by the error. The chain now awaits `next()` itself only when the middleware never read it.
- **A call on a closed connection runs the outgoing middleware.** Without `offlineQueue`, a call on a connection that was closing or closed failed before the middleware ran, so no plugin could answer it. It now runs the chain, and fails with the same `Cannot call: client is in state <state>` unless a middleware answers. A logging middleware sees these calls. A call made while connecting still fails at once. On `OCPPClient` and the server's connections; `BrowserOCPPClient` still fails at once.
- **A `RedisAdapter` starts reading a node stream after its newest entry** (H2). Entries written to the stream before the adapter subscribed are not delivered. It started at the beginning, so `setAdapter()` on a running server handled every entry still in the stream a second time. `OCPPServer` picks a new node ID per process, so this changes only code that reuses a node channel name across restarts. A custom `RedisPubSubDriver` needs the new optional `xlastId()` for this; without it a reader starts at the beginning as before.
- **The proxy's 1.6 transaction IDs start at the seconds since 2020-01-01** (X3). They started at 1 in every process, so a restarted proxy gave a charger IDs it had already used. They now count up from the start-up time, and stay within 32 bits until 2088.
- **The proxy keeps a charger's session for a week after it disconnects** (X6). It cleared the session at once, so a 1.6 charger that reconnected during a transaction lost it: its StopTransaction ended a transaction with a new ID that the CSMS never saw start, and the real one never ended. The session now stays for `sessionTtlMs` (a week by default) unless the charger comes back, and a transaction's keys are deleted once its stop is answered. `sessionTtlMs: 0` clears it at once, as before.
- **The proxy numbers each transaction's events with `seqNo`** (X14). `Started` was always 0, every `Updated` 0 and `Ended` 1. `Started` is still 0, and each event after it takes the next number once the CSMS answered the one before, so a resent event keeps its number.
- **The proxy closes a charger whose CSMS connection is lost** (X15), with code 1013 and reason `CSMS connection lost`, as OCPP 2.0.1 Part 4 §6.3 asks of a local controller. It reconnected to the CSMS on its own while the charger stayed connected, so the charger's calls failed in the meantime. A CSMS that was down when a charger connected was never retried: every call from that charger failed with `InternalError` until the charger reconnected, and the failed connection was an unhandled rejection. The charger now queues its messages and reconnects, and the proxy opens a new CSMS connection for it.
- **The proxy sends a 2.1 command for EVSE N to 1.6 connector N** (X7). UnlockConnector, ChangeAvailability and TriggerMessage used the 2.1 `connectorId` first. A 2.x `connectorId` counts from 1 within its EVSE, so a CSMS that numbers connectors that way reached connector 1 of the charger for every EVSE. The EVSE id is now the 1.6 `connectorId`. A CSMS that sends `connectorId` equal to the EVSE id, as the proxy reported them before 3.2, is not affected.
- **The proxy reports 1.6 connector N as EVSE N, `connectorId` 1** (X17). It reported `connectorId` N, but 2.x counts connectors from 1 within each EVSE ("The id of the connector within the EVSE"), and a 1.6 connector is an EVSE with one connector, so connector 2 named a connector its EVSE does not have. StatusNotification and the TransactionEvent `evse` of StartTransaction and MeterValues now carry `connectorId` 1. Connector 0, the whole charger, stays EVSE 0, `connectorId` 0. A CSMS that stored a 1.6 charger's connectors as EVSE N, connector N sees connector 1 instead; commands work either way, since the proxy reads the EVSE id.
- **The proxy refuses resets a 1.6 charger would get wrong** (M10). A 2.1 Reset with an `evseId` is answered `Rejected`; it reset the whole station. Reset `OnIdle` is answered `Rejected` while a transaction started through the connection is open; it went on as a 1.6 Soft reset, which stops running transactions.
- **Proxy call mappers and `OCPPTranslator` can return a reply.** `CallMapper` may return a `TranslationReply`, and `translateUpstreamCall()` and `translateDownstreamCall()` may return a CALLRESULT. Code that calls a mapper or these methods itself and reads `.payload` or `.action` checks which it got first (`"reply" in result`, `result.type`).
- **The proxy sends a 1.6 MeterValues outside a transaction as 2.1 `MeterValues`** (H5). It sent a `TransactionEvent` with no `transactionInfo`, which 2.1 requires. Readings for a transaction the proxy knows still go as `TransactionEvent` `Updated`. Samples 2.1 cannot hold are left out: `SignedData` samples, and the `Temperature` and `RPM` measurands.
- **`BrowserOCPPClient` closes with code 4002 after too many bad messages** (M12). It closed with 1002, which a browser refuses in `close()`, so in a browser the connection never closed.
- **A handler that returns nothing answers `{}`** (M14). `undefined` went out as `[3, id, null]`. OCPP-J allows `null` but recommends `{}`, and a peer that checks the payload against the response schema refuses `null`.
- **On OCPP 1.6, a frame with an unknown message type is not answered** (S5). It was answered with a CALLERROR `MessageTypeNotSupported` under message ID `"-1"`, a 2.0.1 code that 1.6's error-code table does not have. OCPP-J 1.6 §4.1.3 says the receiver "SHALL ignore the message payload". It still counts as a bad message: `badMessage` fires, and it counts toward `maxBadMessages`. OCPP 2.0.1 and 2.1 still answer `MessageTypeNotSupported`. On `OCPPClient`, `BrowserOCPPClient` and the server's connections.
- **`buildOcpp16Profile()` and `buildOcpp201Profile()` round `limit` and `minChargingRate` down to one decimal** (M11). Amps had many decimals, such as 68.84 A and 2.8985… A. `limit` in watts and limits passed in `periods` are unchanged.
- **`trustProxy: true` reads `X-Forwarded-For` from the right** (X1). The client IP is the entry the proxy added, not the left-most one, which the client writes. Behind one proxy that appends to the header, as nginx and most load balancers do, nothing changes for honest clients. `trustProxy` also takes a number of proxies, as in Express, for a chain such as a CDN in front of a load balancer.
- **`mqttPlugin` and `amqpPlugin` percent-encode the charger identity** (M6, X2). In MQTT topics, `%`, `#`, `+`, `/` and NUL; in AMQP routing keys, `%`, `.`, `*` and `#`. An identity with these characters gets a new topic or key (`CP#` is published as `CP%23`); plain identities are unchanged. A custom `topicBuilder` still gets the identity as sent.
- **`securityProfile` must be one of the integers 0 to 3** (L3). The client and the server throw for any other value, at creation and on `reconfigure()`. A config read from the environment must convert it: `Number(process.env.SECURITY_PROFILE)`.
- **The HTTP server that `listen()` creates answers plain HTTP with `426 Upgrade Required`** when `healthEndpoint` is off (L5), with `Upgrade: websocket`, and closes the connection. On your own HTTP server, nothing changes.
- **`ocpp test` exits with code 1 when a HIGH-severity check fails** (L10), so CI fails with it.
- **A typed handler's `ctx.method` is its action and `ctx.protocol` is one of the client's or route's protocols** (T17). `client.handle('Reset', ctx => …)` on a 1.6 client gets `ctx.method: 'Reset'` and `ctx.protocol: 'ocpp1.6'`; registered with a version, `ctx.protocol` is that version. Both were `string`. Handlers typed with `HandlerContext` keep compiling. Code that compares either with a value the handler never sees, such as `ctx.protocol === 'ocpp2.0.1'` on a 1.6 client, is now a type error (TS2367); remove the dead branch. A client or route whose protocols are only known at runtime keeps `string | undefined`.
- **In a route handler registered with a version, `ctx.client` is typed for that version** (BX12). It was typed for all the route's versions, so a 1.6 handler on a route for three versions could call `client.call("ocpp2.1", …)` on a connection that speaks only 1.6. OCPP-J negotiates one subprotocol per connection, and such a handler runs only on connections of its version, so `client` is now an `OCPPServerClient` of that version, for CALLs and for 2.1 SENDs. It can still be stored as the route's connection type. Handlers registered without a version are unchanged.
- **A route's `protocols` must be among the server's** (X18). The handshake picks from the route's list alone, so a route listing a version the server does not serve negotiated it, and `server.on('client')`, typed for the server's versions, got a connection of another version. `attachRouters()`, `config()` on an attached route, and `reconfigure()` now throw a `TypeError` naming that version. Add the version to the server's `protocols`, or remove it from the route's. A server without a `protocols` list is not affected.
- **A charger that reconnects to another node is evicted from the old one** (F9). At its next presence heartbeat (a third of `presenceTtlSeconds`), a node that holds a socket whose presence entry now names another node closes it with 4000 "Evicted by new connection", as `duplicateConnection: "replace"` does on one node. The close leaves the new owner's presence entry and session alone. The node only logged "Presence held by another node — local socket is stale" and kept the socket until the ping timed out. Under `duplicateConnection: "reject"` the socket stays, as before. The `onEviction` plugin hook does not run, because this node has no new connection to pass it.

### Added
- **The proxy's charger port can be your own `OCPPServer`** (N2). `OcppWsIoAdapter` built its charger-facing server from `protocols` alone, so chargers reached the proxy with no authentication, TLS or limits, and it logged to stdout. `new OcppWsIoAdapter({ port, server })` now listens with a server you configure as any other: security profile, `auth()`, TLS, `rateLimit`, logging and plugins. The adapter closes it with the proxy. `protocols` still works as before, and its doc comment says what that server lacks.
- **The proxy's connection to the CSMS takes credentials, TLS and logging** (N5). The proxy connected to the CSMS with only the endpoint, the version and the charger's identity, so a CSMS under security profile 1, 2 or 3 could not be reached through it, and each connection logged to stdout. The `upstream` option gives that connection `password`, `securityProfile`, `tls`, `headers` and `logging`. As a function, it gets each charger's `identity`, `protocol` and own Basic Auth `password`, so each charger connects with its own credentials, or passes its own on. A connection that cannot open emits the new `upstreamError` event with the error and the identity, and the charger is closed with 1013 as before. `IConnection` has an optional `password`, which `OcppWsIoConnection` takes from the handshake. New types: `ProxyUpstreamOptions` and `ProxyUpstreamCharger`.
- **`ocpp-ws-io/enums` has each named enum's values at runtime** (BX2). The enum types, such as `OCPP16.MessageTrigger` and `OCPP201.MessageTriggerEnumType`, hold no values, so checking input against one meant listing its values again by hand. `OCPP16Enums`, `OCPP201Enums` and `OCPP21Enums` have one list per named enum, in schema order, generated from the same schemas as the types. Each list is frozen and typed by its enum. The subpath has no Node.js imports, so a front end can load it, and `ocpp-ws-io` and `ocpp-ws-io/browser` do not grow. It also exports the `OCPP16`, `OCPP201` and `OCPP21` types its lists use.
- **`RpcMiddleware` and `MiddlewareContext` type a message middleware by name** (BX7). `defineRpcMiddleware()` returned a type whose context was not exported, so a project that emits declarations could not export a middleware: TypeScript failed with TS2883. `MiddlewareContext` is now exported from `ocpp-ws-io` and `ocpp-ws-io/browser`, with `RpcMiddleware`, the middleware type `use()` takes.
- **`RouteHandlerOf<V, M>` types a route handler that uses the connection** (BX1). `HandlerOf` has no `client`, and the context a route handler gets was not exported, so a route handler that needed `ctx.client` had to stay inline. `RouteHandlerOf` is `HandlerOf` with `client`, typed for `V`. A 1.6 handler on a route for three versions is `RouteHandlerOf<"ocpp1.6", "StartTransaction">`, registered with `route.handle("ocpp1.6", "StartTransaction", handler)`. `RouterHandlerContext`, its context, is exported too.
- **Types for code split into modules** (T17). `HandlerOf<V, M>` and `SendHandlerOf<V, M>` type a handler written apart from its `handle()` call; `HandlerContextOf<V, M>` types its context, and with several versions `protocol` narrows `params`. `OCPP16`, `OCPP201` and `OCPP21` namespaces hold each version's named payload and enum types. `RPCErrorCode` lists the CALLERROR codes in both spellings, and `createRPCError()` suggests them. A router from `createRouter()` is typed for the versions its `config({ protocols })` accepts, which are also the only ones it negotiates; `createRouter()` takes no type argument, so a route cannot be typed for versions it does not limit itself to (TY8). `OCPP16` names 1.6's nested objects as OCPP 1.6 §7 does: `ChargingProfile`, `ChargingSchedule`, `ChargingSchedulePeriod`, `IdTagInfo`, `MeterValue`, `SampledValue`, `KeyValue` and `AuthorizationData` (TY10), and its enums, such as `RegistrationStatus`, `ChargePointStatus`, `ChargePointErrorCode`, `AuthorizationStatus` and `Measurand` (TY14). `ServerListener<E, P>` and `ClientListener<E>` type event listeners, and `BrowserClientListener<E>` from `ocpp-ws-io/browser` types a `BrowserOCPPClient` listener, with the browser's `Event` for `open` and `error` (TY9). All from `ocpp-ws-io`, and the handler, namespace and error-code types from `ocpp-ws-io/browser` too.
- **A handler registered without a version narrows by protocol** (TY12, TY13). On a client or route for several versions, `handle('StatusNotification', ctx => …)` gets one context per version, so checking `ctx.protocol` narrows `ctx.params` to that version's request; `params` was the union of every version's request, whatever `protocol` held. A `HandlerOf` for several versions, such as `HandlerOf<'ocpp1.6' | 'ocpp2.0.1', 'StatusNotification'>`, registers there as well. Handlers written for the single context keep compiling.

- **`onClientNotFound` plugin hook.** It runs when `server.sendToClient()` names a charger that no node has. A plugin returns a response to resolve the caller with it, or `undefined` to pass. With no plugin answering, `sendToClient()` rejects with `Client <identity> not found` as before. Its argument is the new `UnroutableCall` type.
- **`ReplayRedisLike.expire`, optional.** With it, `replayBufferPlugin` sets each queue to expire after `maxQueueAgeMs`, so a queue whose charger never returns does not stay in Redis.
- **`RedisAdapter.metrics().streamOverruns`** (H1). It counts reads that found this node a whole `streamMaxLen` behind, with the last entry it read already trimmed, and the adapter logs a warning each time. Before, a burst that trimmed unread unicast entries left no trace.
- **`sessionTtlMs` proxy option** (X6). How long a disconnected charger's session is kept: a week by default, `0` to clear it at once, `Infinity` to never clear it (then expire keys in a store that several proxies share). Other values throw a `RangeError`.
- **`IConnection.close(code, reason)`, optional.** The proxy calls it to close a charger whose CSMS connection is lost (X15). `OcppWsIoConnection` has it; with a custom adapter that lacks it, the charger stays connected.
- **`ISessionStore.nextTransactionId(identity)`, optional.** A session store with it supplies the core preset's 1.6 transaction IDs (X3), for example from Redis `INCR`.
- **A proxy call mapper can answer the call itself.** It returns `{ reply }` (the new `TranslationReply` type) and nothing is sent on. The reply is typed as the response of the action the mapper's key names (`AnswerAt`).
- **`TranslationContext.call` in proxy answer mappers, and the `AnsweredCall` type.** It holds the call an answer replies to, before and after translation. `OCPPTranslator.translateCallResult()` and `translateDownstreamResult()` take it as a new optional last argument.
- **`RedisPubSubDriver.xlastId()`, optional.** It returns the ID of a stream's newest entry. The three built-in drivers have it.
- **`redisPubSubPlugin({ closeClient: false })`** leaves the app's Redis client open when the server closes. The default still quits it. Set it when the client is shared, or the server is restarted with `close()` then `listen()`.
- **`ocpp-ws-io/package.json` is exported** (F1), so `require("ocpp-ws-io/package.json").version` and tools that read the installed version work. It threw `ERR_PACKAGE_PATH_NOT_EXPORTED`.
- **`stableConnectionMs` and `outboundBufferMax` client options** (F2). `stableConnectionMs` (default 10 s, on `OCPPClient` and `BrowserOCPPClient`) is how long a connection must stay up before a later drop starts a new `maxReconnects` count. `outboundBufferMax` (default 1000, `OCPPClient`) is the most frames held while not connected; past it the oldest is dropped and its call rejects. Both were fixed. Each must be a whole number (`stableConnectionMs` 0 or more, `outboundBufferMax` 1 or more), or the constructor and `reconfigure()` throw a `RangeError`.
- **`ocpp --yes`** (`-y`, F3). Every prompt takes the answer Enter would give, and prints it, so a command runs in CI with no terminal. A prompt with no usable default stops the command with exit code 1 and names it. `ocpp audit` now preselects every domain, so Enter, or `--yes`, audits them all.
- **`close({ timeoutMs })`** (F4), on `OCPPClient`, `BrowserOCPPClient` and `OCPPServer`. Past the deadline, what is still open is dropped as `force` drops it: the wait for pending calls ends, and a socket still waiting for the peer's close frame is terminated. `server.close({ timeoutMs })` drops every connection then; plugin hooks keep `pluginShutdownTimeoutMs`. A browser still closes its socket when its close handshake completes.
- **`broadcastBatch()` resolves with a result per identity** (F5), the new `BroadcastBatchResult`: `delivered` and `failed` (with the reason) for chargers on this node, `published` for chargers on another node (handed to the adapter, not answered), and `notFound`. It resolved with nothing, so a CSMS could not tell who got the command.
- **`trustProxy` takes the proxies' addresses** (F6): IP addresses and CIDR ranges, such as `["10.0.0.0/8"]`, in `cors()` and `connectionRateLimit`. From the socket's peer back through `X-Forwarded-For`, each address in the list is a proxy and the first one that is not is the client, so the number of proxies may vary. `X-Forwarded-Proto` is read at the same hop. An entry that is not an address or a range throws. The new `TrustProxy` type names the option.
- **The proxy can check its translations** (F7): `validateTranslations: "warn" | "refuse"` checks each translated call and answer against the schema of the version it is sent in, with the bundled OCPP schemas. A mismatch emits `invalidTranslation`. `"warn"` sends the message anyway; `"refuse"` does not, and answers its sender `InternalError`. Off by default. It catches a custom preset or middleware that writes a message the other side would reject.
- **`BrowserOCPPClient` has `offlineQueue`** (F8), as `OCPPClient` does: with `offlineQueue: true`, calls made before `connect()` or while reconnecting are held and sent, in order, once the connection opens. `offlineQueueMaxSize` (default 100, a whole number of at least 1) caps it: past it, the oldest call is dropped and its promise rejected. `close()` and giving up on reconnecting reject what is held. Off by default; without it, such a call still throws `Cannot call`.
- **Profile 3 can check the certificate names the charger, and `tls` takes a `crl`** (F10). `verifyClientCertIdentity: true` answers HTTP 401 (with an `AUTH_FAILED` security event) when the client certificate's subject CN and DNS subjectAltNames do not include the identity in the URL, or there is no certificate. OCPP 2.0.1 puts the station's serial number in the CN (A00.FR.405), so it suits fleets whose identities are their serial numbers; others compare in the auth callback. Off by default. `tls.crl` takes certificate revocation lists, on the server and the client: a certificate they list fails the TLS handshake, and `updateTLS()` reloads them. OCSP is not built in.

### Fixed

- **`close()` no longer hangs on a call that times out or is aborted while it waits** (H7). `close()` waits for this side's pending calls. A call that timed out or was aborted during that wait never told it so, and `close()` stayed pending with the client stuck in CLOSING. `server.close()` hung the same way, since it closes each connection like this. Every way a call ends now counts as answered. On `OCPPClient`, the server's connections and `BrowserOCPPClient`.
- **`close({ force: true })` ends a close already in progress.** It returned the same pending promise as the first `close()`. It now stops that wait and drops the socket, and both promises resolve. `server.close({ force: true })` during a `server.close()` force-closes the connections that close is waiting on.
- **`fastify.close()` returns while a charger is connected** (H6). `ocppFastifyPlugin` closed the OCPP server in an `onClose` hook. Fastify runs that after it closes its HTTP server, and that close waits for every open socket, chargers included, so `fastify.close()` never finished. The plugin now closes the OCPP server in `preClose`.
- **`replayBufferPlugin` queues commands for an offline charger** (H3, M5). It never queued anything. `sendToClient()` to a disconnected charger threw `Client <identity> not found` before any plugin ran. A call on a stored connection threw before the middleware ran. A call cut off by a dropped socket rejected with `Connection closed (1006: )`, which the plugin's text match missed, and its synthetic answer was then dropped by the middleware chain. The plugin now decides by the connection's state, answers `sendToClient()` through `onClientNotFound`, and resolves the caller with `{ status: "Queued" }` in all three cases. A replay that fails again goes back to the queue with its attempt count and its original queue time, so `maxReplayAttempts` and `maxQueueAgeMs` still hold.

- **A StartTransaction the charger resends through the proxy stays one transaction** (X16). A charger that lost the answer to a StartTransaction sends it again, and the proxy gave the resend a new 2.x transaction ID, so the CSMS saw two transactions for one charge. The resend also took a new 1.6 ID, and the first one, which the charger never got, was never stopped, so Reset `OnIdle` was refused until the session expired. A start with the same connector, `idTag`, `meterStart` and `timestamp` as the last start on that connector now goes to the CSMS under the same 2.x ID, and gets the same 1.6 ID once the CSMS has answered it.
- **The proxy answers each 1.6 transaction call with its own answer** (H4). Every `TransactionEventResponse` became a StartTransaction.conf, so StopTransaction.conf and MeterValues.conf failed the 1.6 schema and each took a new transaction id. StopTransaction now gets `idTagInfo` (when the CSMS sent `idTokenInfo`), MeterValues an empty answer, and only StartTransaction uses a transaction id.
- **The `TransactionEvent` the proxy builds passes the 2.1 schema** (H5). A 1.6 stop reason went out as `triggerReason`, `HardReset` and `SoftReset` as `stoppedReason`, and meter values as strings with a `unit` field. The table on the proxy page lists each mapping.
- **`availabilityMap21to16` and `availabilityMap16to21` hold `Operative` and `Inoperative`** (L7). They mapped to `Available` and `Unavailable`, which are 1.6 connector statuses: a 1.6 ChangeAvailability built from them failed the schema. The proxy did not use them.
- **The proxy maps 2.1 values 1.6 lacks** (L6, M10). A 2.1-only authorization status such as `NotAtThisLocation` reaches the charger as `Invalid`, and Reset `Immediate` as `Hard`. TriggerMessage `TransactionEvent` becomes `MeterValues` and `LogStatusNotification` becomes `DiagnosticsStatusNotification`. The other 2.1-only trigger values are answered `NotImplemented`; they reached a 1.6 charger, which refused them as invalid.

- **An adapter that throws, or returns no promise, no longer crashes or half-registers** (M1, M2). A `publish()` that threw on a cross-node call rejected the call but left its timer to reject later with nobody listening, which exits Node by default; on the answering node the same throw went unhandled. A `setPresence()` or `setSession()` that returned no promise stopped registration before the `client` event, and a presence removal that threw escaped the close handler. Every adapter call now runs through one guard.
- **`broadcast()`, `broadcastBatch()` and `publish()` give up on an adapter that never answers** (M3). Each adapter step waits at most the call's `timeoutMs`, else `callTimeoutMs`.
- **`server.close()` finishes when the adapter hangs or fails** (M4). Withdrawing presence, the last writes and `disconnect()` wait at most 2 seconds each; a failure is logged as a warning. A `disconnect()` that rejected made `close()` reject and left the server open.
- **`BrowserOCPPClient.close()` finishes with any code** (M12). A browser WebSocket throws on a code other than 1000 and 3000 to 4999, so `close({ code: 1001 })` rejected and left the client in `CLOSING`, and every later `close()` rejected too. Such a code now closes with 1000 and keeps the reason.
- **`BrowserOCPPClient` rejects calls queued behind `callConcurrency` when the connection drops** (M13). They went to the dead socket and waited out `callTimeoutMs`. `close()` also rejects them before they are sent, as `OCPPClient` does.
- **`close()` finishes with a reason over 123 bytes** (X8). The socket threw on it, on `OCPPClient`, the server's connections and `BrowserOCPPClient`, and the connection stayed in `CLOSING`. The reason is now cut to 123 UTF-8 bytes at a character boundary.
- **A CALL whose action is not a non-empty string is refused** (M9). It reached the wildcard handler and was answered as a success. It now gets `FormationViolation` on 1.6 and `FormatViolation` on 2.0.1 and 2.1, under its own message ID, and no handler runs. A SEND with such an action is a bad message.
- **A handler result that is not a JSON object is answered `InternalError`** (M14). A string, an array or a number went on the wire as the payload. The peer dropped the frame, and its call timed out with no error on either side. `handlerError` now names the method.
- **`BrowserOCPPClient` refuses a malformed CALL** (X9). It never checked a frame's length or payload, so a CALL with no payload, or with a string or an array as its payload, reached the handler and was answered as a success. It now runs the same frame checks as `OCPPClient`.
- **1.6 charging profiles in amps pass the 1.6 schema** (M11). `buildOcpp16Profile()` with `rateUnit: "A"` sent a `limit` such as 68.84 and a `minChargingRate` such as 2.8985…; the schema's `multipleOf: 0.1` rejects both, so the charger refused `SetChargingProfile`. Both are now rounded down to one decimal, which keeps the site under the grid cap. `buildOcpp201Profile()` rounds the same way, as 2.0.1 accepts at most one digit fraction.
- **`SmartChargingEngine` refuses `NaN` and `Infinity`** (L8). `maxGridPowerKw`, `safetyMarginPct` and `voltageV` in the constructor, `setGridLimit()` and `setSafetyMargin()` let them through, because `NaN <= 0` is false, and every allocation became `NaN`. They now throw `SmartChargingConfigError`.
- **The engine no longer loses a hundredth of a kW to float error** (X11). Its two-decimal round-down turned a 2.3 kW `minChargeRateKw` into 2.29 kW, and a 4.1 kW grid into 4.09 kW, because 2.3 × 100 is 229.99999999999997 in floating point. Values already in hundredths now keep their value; everything else still rounds down.
- **`cors({ allowedIPs, trustProxy })` checks the forwarded client IP** (M8). It checked the socket address, which behind a proxy is the proxy's, so allowed chargers got 403. The allowlist and `connectionRateLimit` now use the same client IP.
- **A client can no longer choose its own IP behind a trusted proxy** (X1). The left-most `X-Forwarded-For` entry was used, which the client writes, so a client could pick its own `connectionRateLimit` bucket.
- **`X-Forwarded-Proto` is compared without case** (L4). `HTTPS` was read as plain `ws`, so `allowedSchemes: ["wss"]` refused it. A list is read from the right, like `X-Forwarded-For`.
- **One charger can no longer break `mqttPlugin` for all** (M6). An identity with `#` or `+` (sent as `%23` in the URL) put a wildcard into the PUBLISH topic, a protocol violation, so the broker dropped the connection and every charger's events were lost.
- **`amqpPlugin` builds routing keys literally** (X2). An identity holding `$&` was expanded as a replacement pattern (`ocpp.connect.{identity}`), and a `.` added routing-key words.
- **`asyncWorkerPlugin` accepts tasks again after `close()` then `listen()`** (M7). It had no `onInit`, so after a restart `enqueue()` returned false for good, and the MQTT, AMQP, Kafka and Redis plugins that publish through it went silent.
- **A drain timeout from `close()` no longer empties the queue after a restart** (X12). The timer was never cleared, so up to `drainTimeoutMs` after a restart it dropped the queued tasks and logged a false drain timeout.
- **An `asyncWorkerPlugin` task that throws before returning a promise frees its slot** (L2). It held the slot for good and the error escaped from `enqueue()`; it now reaches `onError`, and the next task runs.
- **No unhandled rejection when a broker plugin closes its client** (L1, X13). node-redis `quit()` and amqplib `channel.close()` reject on a client already closed; `redisPubSubPlugin` and `amqpPlugin` now handle it.
- **The string `"3"` as `securityProfile` no longer skips the profile 3 certificate check** (L3). The client compared it to the number 3; the server served plain HTTP for any value other than 2 and 3, such as 4.
- **A plain HTTP request is answered** (L5). With `healthEndpoint` off, a load balancer probe or a browser held its socket with no answer until `requestTimeout` (30 s).
- **`ocpp test` no longer fails a server that follows OCPP-J on a missing subprotocol** (L10). A server that completes the handshake without a protocol and then closes, as OCPP-J says, now passes. Keeping the connection open still fails.
- **`ocpp load-test` stops everything on Ctrl+C** (L9). Heartbeat, drop-simulation and pending ramp-up timers kept running, sending on closed sockets and holding the process open.
- **A CALLERROR whose `errorDetails` is `null`, not an object, or missing ends its call at once** (S3). It was dropped as malformed, so the call waited for its timeout. The call now rejects with the peer's error code, and the details read as `{}`. `BrowserOCPPClient` too.
- **A route with more than ten handlers prints no listener warning** (N1). Each `handle()` on an `OCPPRouter` added its own `client` listener, so the eleventh printed Node's `MaxListenersExceededWarning` at startup, though nothing leaked. A route now applies all its handlers, in order, from one listener. Node still warns about listeners you add with `route.on()` past its limit.
- **A payload mistake in a version-named call is reported as one** (BX11). `call("ocpp2.0.1", "Reset", { type: "Later" })` reported only "not assignable to `UncheckedAction`", because TypeScript shows the last overload that takes as many arguments, and that was the one for unchecked actions. The typed overload is now that last one, so the error names the payload's type (`ResetEnumType`). This holds for `call()` and `safeCall()` on `OCPPClient`, `BrowserOCPPClient` and the server's connections, and for `sendToClient()` and `safeSendToClient()`. Which overload a call resolves to is unchanged.
- **`buildOcpp201Profile()` fits a typed 2.0.1 `SetChargingProfile`** (BX5). Its schedule type had `powerTolerance`, which only OCPP 2.1 defines, so a typed 2.0.1 call refused the profile (`keys not defined by the OCPP schema`). The builder never set the field. `powerTolerance` is now on `Ocpp21ChargingSchedule` only.
- **Payload types can be named in your own declarations** (BX6). A project that emits declarations (`declaration: true`: a library, a composite project) could not export a value whose type the package inferred from a payload, such as `() => client.call("Reset", …)`. TypeScript failed with TS4023, because the published `.d.ts` reached the payload types only through aliases. `OCPP16`, `OCPP201` and `OCPP21` are now real namespaces in the published types, in the main and browser entries. TypeScript names a payload `OCPP16.ResetResponse` there, and in error messages and hovers, where it showed `ResetResponse$2`. `OCPP16Methods` and the other maps stay interfaces, so module augmentation works as before.
- **A string enum member names an action in `handle()`** (TY11). `handle(Action.Heartbeat, …)` typed the answer as `never`, so no answer compiled. It is now typed as `handle('Heartbeat', …)` is, on `OCPPClient`, `BrowserOCPPClient` and routes, with or without a version. `call()` already took enum members.

## v3.1.1 - Security profile checks, reconnect backoff and calls that settle once (2026-12-12)

Fixes from an audit of 3.1.0 and a run of field scenarios against it. Three changes can affect your code or a peer: a client refuses a `securityProfile` its other options do not meet; `maxReconnects` counts per outage, so a client that the CSMS keeps closing straight after it connects stops trying; and the server refuses a handshake overtaken by a newer connection for the same identity.

### Changed

- **A client checks its `securityProfile`.** The option was stored and never enforced, so a client on profile 2 with a `ws://` endpoint sent its password in clear. `OCPPClient` now throws at construction, and `reconfigure()` throws and changes nothing, when profile 2 or 3 has an endpoint that is not `wss://`, profile 1 or 2 has no `password`, or profile 3 has no `tls.cert` and `tls.key`. Profile 0, or no profile, is unchanged.
- **`maxReconnects` counts per outage.** The reconnect counter and backoff were reset on every open. A CSMS that accepted a connection and closed it at once (an eviction, a policy close) made the client reconnect at the minimum delay forever, and `maxReconnects` was never reached. The counter now resets once a connection stays up for 10 seconds, as OCPP-J 2.0.1 §5.3 and 2.1 §5.4 back off "until it has successfully reconnected". A connection closed sooner counts as a failed attempt. On `OCPPClient` and `BrowserOCPPClient`.
- **A handshake overtaken by a newer connection is refused with HTTP 409.** When two connections for one identity were in the handshake together, the one whose auth finished last replaced the other, even if it arrived first. An older handshake with a slow auth callback evicted the charger's newer, live connection with 4000 and left the server on the stale one. The connection that arrived last now stays; the older handshake is refused with 409 and "Superseded by a newer connection". This applies with either `duplicateConnection` setting.

### Fixed

- **A call that timed out or was aborted while the client was reconnecting is not sent.** A call made while the socket was down waited in a buffer, and was still sent on reconnect after its caller had seen it time out or abort. The charger then ran it, such as a transaction the app thought had failed. Buffered frames are now sent through backpressure, and only while their call is pending.
- **A full outbound buffer rejects the call it drops.** The buffer drops its oldest frame past its limit, and that call's caller waited out its whole timeout. It now rejects with "Outbound buffer full — call dropped before it was sent".
- **A third CALL with a message ID already in progress is refused.** The duplicate-ID guard answered the second CALL with an error and then removed the first call's marker, so a third CALL with the same ID ran the handler again. The marker is now set before any wait and removed only by the call that set it. On `OCPPClient`, the server's connections and `BrowserOCPPClient`.
- **Queued calls settle when reconnecting gives up.** When `maxReconnects` ran out, or the close code was one the client does not retry, calls in the offline queue never settled, and buffered frames stayed to be sent by a later `connect()`. Every permanent close now rejects pending and queued calls with "Connection closed permanently (code: reason)" and clears the buffer.
- **`server.close({ force: true })` returns at once with a dead evicted connection.** A connection evicted by a reconnect waits for the peer to answer its close frame, up to `ws`'s 30 s `closeTimeout`. When that peer was gone, `close()` waited the full 30 s. It now cuts off what is left once every connection is closed.

### Added

- **Hono 5 is accepted as a peer.** The `hono` peer range is `^4.12.34 || ^5.0.0`. The Hono middleware uses only Hono's `MiddlewareHandler` type, and its tests pass on Hono 5.0.2. Hono 5 needs Node.js 22.12 or later.

### Security

- **`ws` is required at 8.23.2 or later.** `ws` before 8.23.0 answers every ping with a pong and buffers those answers without a limit, so a peer that floods pings and never reads can exhaust the process's memory ([GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr)). The dependency range was `^8.22.0`, which still let a lockfile keep 8.22. It is now `^8.23.2`.

## v3.1.0 - Handler time limits, answers on their own connection and error codes by version (2026-11-14)

Seven changes reach the wire. Five changes can affect a peer or your code, and [Upgrading to 3.1](https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/upgrading-to-v3-1) lists them with what to do:
- everything in beta 3, beta 1 and beta 2

## v3.1.0-beta.3 - Handler time limits, answers on their own connection and error codes by version (2026-10-14)

Seven changes reach the wire. Five changes can affect a peer or your code, and [Upgrading to 3.1](https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/upgrading-to-v3-1) lists them with what to do:
- a client sends its `password` on every security profile;
- a thrown format violation goes out under the version's name;
- strict mode answers `InternalError` when a handler's own answer breaks the schema;
- `close()` waits for the answers that handlers are working on;
- a handler's `signal` aborts when its connection closes.

The rest correct what was sent. A `Buffer` password arrives as its bytes. A replaced connection gets a close frame with 4000. A client no longer answers a call on a connection the call did not come in on. New: `handlerTimeoutMs`, a time limit for handlers.

### Changed

- **A client sends its `password` whenever it is set.** It sent Basic Auth only on security profile 1 or 2, and dropped the password on the others without a word. So a client given only a `password`, as other OCPP libraries take it, connected without credentials. The `Authorization` header now goes out whenever `password` is set, on any profile, with the identity as the username. Profiles 1 and 2 are unchanged. A client with a `password` on profile 0 or 3 now sends it.

### Added

- **`handlerTimeoutMs`: a time limit for handlers.** A handler that never settled left the peer's call unanswered until the peer's own timeout, and a charger waits for that answer before it sends its next call. With `handlerTimeoutMs` set, a handler that runs past it is answered `InternalError` with the code's standard text, its `signal` aborts with a `TimeoutError`, and `handlerError` reports that error. The handler is not stopped: what it returns later is dropped. Off by default (`0`). On `OCPPClient`, `BrowserOCPPClient` (which logs the error) and `OCPPServer`, whose connections take it when they connect; `reconfigure()` changes it for handlers started afterwards. For an OCPP 2.1 SEND, which is never answered, only the signal aborts.

### Fixed

- **`server.on("message")` fires.** `OCPPServer`'s `message` event was typed but never emitted, so a listener compiled and received nothing. It now fires for every frame of every connection, received and sent, with the same payload as the connection's own `message` event and the connection as a second argument: `server.on("message", ({ message, direction, ctx }, client) => …)`. A listener that takes only the payload still fits.
- **A replaced connection is closed with 4000, "Evicted by new connection".** With `duplicateConnection: "replace"`, the old connection was meant to close with code 4000. But it was terminated without a close frame, so the charger saw 1006, as for a dropped network, and never learned why. It now gets a close frame with 4000 and the reason "Evicted by new connection". Nothing on the old connection is waited for. A peer that does not answer the close frame is cut off after `ws`'s `closeTimeout` (30 s, set in `wssOptions`).
- **`close()` lets out the answers that handlers are working on.** With `awaitPending`, the default, `close()` waited only for this side's calls. A handler still working on a call from the peer lost its answer when the socket closed. So a CSMS shutting down with `server.close()` dropped the answers to requests the chargers had already sent. `close()` now also waits for those answers, at most `callTimeoutMs`, so a handler that never settles cannot hold up a shutdown. A handler still running then has its `signal` aborted when the connection closes. `force: true` and `awaitPending: false` close at once, as before. This applies to the server's connections, `OCPPClient` and `BrowserOCPPClient`.
- **Strict mode answers `InternalError` when a handler's own answer breaks the schema.** The peer got the validation error's code and text, for example `OccurenceConstraintViolation`, "data must have required property 'currentTime'". That told the peer its request was malformed, though OCPP-J's error codes describe the payload received. The peer now gets `InternalError` with the code's standard text, as ocpp-rpc sends. `strictValidationFailure` still reports the schema error, and `handlerError` gets an `Error` with it as its `cause`. A request that breaks the schema is answered with the validation code, as before.
- **A `Buffer` password reaches the server as its bytes.** The client built the Basic Auth header from `password.toString()`, which decodes the bytes as UTF-8, so every byte that is not valid UTF-8 arrived as `EF BF BD`. A binary key, such as 1.6's `AuthorizationKey`, did not authenticate. The bytes are now sent as given, and a string password is sent as UTF-8, as before.
- **A thrown format violation goes out under the version's name.** On OCPP 1.6, a handler or connection middleware that threw `FormatViolation` sent `FormatViolation`, a code 1.6's error table does not have. OCPP-J 1.6 §4.2.3 names it `FormationViolation`, and the 1.6-J errata (§5.2) keep that name on the wire: "Do not fix, this is a message level change, might break implementations". It is now sent as `FormationViolation` on 1.6. On 2.0.1 and 2.1, a thrown `FormationViolation` is sent as `FormatViolation`. The validator and the bad-message path already sent each version's name. The message and details are unchanged, and `outgoing_error` middleware sees the code that is sent. 1.6's `OccurenceConstraintViolation` stays as it is, as the errata keep it (§5.1). This applies to the server, `OCPPClient` and `BrowserOCPPClient`.
- **A handler's answer stays on the connection its call came in on.** A client that reconnected while a handler ran sent the answer on the new connection, under the old call's message ID. That was an answer to a call the new connection never made. Where message IDs are counted per connection, it was also the answer to a different call with the same ID, which then resolved with the wrong payload. The answer is now dropped when its connection has closed, and logged at debug level; no `callResult`, `callError` or `message` event reports it sent. This applies to `OCPPClient` and `BrowserOCPPClient`. A server's connections already answered only on their own socket; they no longer report an answer they could not send.
- **A handler's `signal` aborts when the connection closes.** `ctx.signal` never aborted, so a handler could not learn that its answer could no longer be delivered, and went on with its side effects for a charger that had gone. It now aborts when the connection closes before the handler settles, with an `Error` reading `Connection closed (code: reason)` as the reason, as ocpp-rpc's does. On the server, `OCPPClient` and `BrowserOCPPClient`, for CALLs and OCPP 2.1 SENDs.
- **`ocpp-ws-io/browser` no longer brings Node's types into a front end.** Its declarations reached the server's through shared modules, and with them `@types/node`, `ws`'s types and `undici-types`, so in a front end that imported it, `setTimeout()` returned `NodeJS.Timeout` instead of a number. The browser entry's declarations now load only `ajv`'s and `voltlog-io/client`'s besides the package's own. The build checks this with a front-end project: DOM types, no Node types, `skipLibCheck: false`. Types only: `ConnectionOf`, the route handler types and the two middleware helpers moved to modules of their own, and every entry exports the same names.

## v3.1.0-beta.2 - Error replies by the specification, proxy translation fixes and a smaller package (2026-10-13)

Three changes reach the wire; [Upgrading to 3.1](https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/upgrading-to-v3-1) lists them with what to do. On OCPP 1.6, a frame whose message ID cannot be read is answered with `GenericError`. A thrown RPC error's own message and details reach the peer. `client.protocol` is `undefined` when no subprotocol was negotiated. The protocol proxy now translates charging profiles, composite schedules and CALLERRORs in both directions, and the package is 675 kB packed (was 1.6 MB).

### Added

- **Licence notices for the CLI's bundled packages.** `dist/cli.mjs` (the `ocpp` command) bundles 24 MIT and ISC packages; `dist/THIRD_PARTY_NOTICES.md` now lists each with its licence text. 3.1.0-beta.1 shipped the bundle without them. The build writes the file from the packages actually bundled and fails if one has no licence to copy.
- **Proxy: `createTelemetryMiddleware({ onLatency })`.** The proxy's `TelemetryMiddleware` measured each translation step and reported the latency nowhere. The new factory passes it to `onLatency(action, ms, context, direction)`. `TelemetryMiddleware` is still exported and still reports nothing.

### Changed

- **The wildcard handler's one-argument form stays.** `handle((ctx) => …)` replaces 3.0's `handle((method, ctx) => …)` for good (see 3.1.0-beta.1); TypeScript reports a two-parameter wildcard handler. The new [Upgrading to 3.1](https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/upgrading-to-v3-1) page lists the changes from 3.0.x.
- **The CLI answers to `ocpp` and `ocpp-ws-io` only:** `ocpp-ws-cli` is no longer one of this package's command names (3.1.0-beta.1 had it). A script that runs `ocpp-ws-cli` runs `ocpp`; the deprecated `ocpp-ws-cli` package still installs that name.
- `ocpp generate` writes `// Auto-generated by ocpp-ws-io …` at the top of the augmentation and the validator (was `… by ocpp-ws-cli …`); the rest of what it writes is unchanged.
- The smart charge engine's fallback error log, written when nothing listens for `error`, is prefixed `[ocpp-ws-io/smart-charge]` (was `[ocpp-smart-charge-engine]`).
- Documentation comments and the README use the new import paths (`ocpp-ws-io/proxy/presets`, `ocpp-ws-io/smart-charge/builders`).
- **Optional members the library can leave `undefined` say so** (types only). The library is now compiled with `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess` and `noImplicitOverride`. Where it passes or produces `undefined`, the member reads `?: T | undefined`: `SecurityEvent.ip` and `identity`, `HandshakeInfo.password` and `clientCertificate`, `MessageEventContext.latencyMs`, `OCPPServerStats.webSockets`, `MiddlewareContext`'s `protocol`, `RateLimitAlert.ip` and `identity`, `SignedMessageSigner.thumbprint`, and the `ClientOptions` a server sets for a connecting client (`callTimeoutMs`, `pingIntervalMs`, `strictMode` and others). A project compiled with `exactOptionalPropertyTypes` can now pass `undefined` to them; for others nothing changes.
- **On OCPP 1.6, a frame whose message ID cannot be read is answered with `GenericError`** (was `RpcFrameworkError`, which is not in the 1.6J error-code table, Table 7), still under message ID `"-1"`. This covers invalid JSON, a frame that is not an array, a message type that is not a number, and a message ID that is not a string, on the server, `OCPPClient` and `BrowserOCPPClient`. 2.0.1 and 2.1 still answer `RpcFrameworkError`, as their §4.2.3 requires, and a duplicate or rejected message ID already got `GenericError` on 1.6.
- **`client.protocol` is `undefined` when no subprotocol was negotiated** (was `""`, from `ws`), on a server's clients and on `OCPPClient`, as its type says and as `BrowserOCPPClient` already did. Only a server without a `protocols` list, or a client that offers none, connects with no subprotocol.
- **Proxy: a response mapper for a charger's answer is keyed by the charger's protocol and the action it was sent** (`"ocpp1.6:SetChargingProfileResponse"`), so its params are typed as that answer. Keyed by the CSMS's protocol and action (`"ocpp2.1:SetChargingProfileResponse"`), as before, its params were typed as the CSMS's response the mapper never gets. That key still works when the new one has no mapper, and emits a `DeprecationWarning` (code `OCPP_PROXY_RESPONSE_KEY`) once. The smart-charging preset's two answer mappers use the new keys.
- **A thrown RPC error says what the peer reads.** A handler or connection middleware that throws `createRPCError("NotSupported", "Reset is off on this site", { retryAfter: 3600 })` now answers with that message and those details, as ocpp-rpc does. The description was the code's standard text (only `GenericError` kept its message) and the details were sent only with `respondWithDetailedErrors`. Any other error is still answered `InternalError` with that code's standard text, so its message stays on this side. On the server, `OCPPClient` and `BrowserOCPPClient`.
- **One copy of the library for every entry.** Each Node entry was bundled on its own, so `ocpp-ws-io/proxy`, `ocpp-ws-io/proxy/adapters` and `ocpp-ws-io/nestjs` each carried their own client, server and OCPP schemas (about 1 MB per file, CJS and ESM), and their classes were others than those of `ocpp-ws-io`: the proxy adapter's server was not `instanceof OCPPServer`. The entries now share chunks: the package is 675 kB packed (was 1.6 MB) and 3.5 MB unpacked (was 9.5 MB), and `instanceof` holds across entries. The entry points and their exports are unchanged; `dist/` holds `chunk-*.js` and `chunk-*.mjs` files.
- The server and the client are split into modules by job (`src/server/upgrade/`, `src/client/inbound.ts`, `src/client/outbound.ts` and others). Behaviour and the public API are unchanged.

### Fixed

- **`@types/ws` is a dependency.** The published declarations import `ws`'s types, but `@types/ws` was only a dev dependency, so a project type-checking its dependencies (`skipLibCheck: false`) got TS7016, "Could not find a declaration file for module 'ws'", until it installed `@types/ws` itself.
- **An option given as `undefined` keeps its default.** `new OCPPClient({ callTimeoutMs: undefined })` — the shape of `callTimeoutMs: env.X ? Number(env.X) : undefined` — and the same on `OCPPServer` and `BrowserOCPPClient` left the option undefined instead of at its default, so every call timed out at once (`callTimeoutMs`), the client never reconnected (`maxReconnects`), and the server never dropped a connection for bad messages (`maxBadMessages`). `undefined` now means not set, in the constructors and in `reconfigure()`, which leaves an option given as `undefined` as it was.
- **`ocpp test` passes servers that answer as the specification says.** Its RPC checks failed a 1.6 server for answering a malformed payload with `FormationViolation`, 1.6's name for `FormatViolation`, and a 2.0.1 or 2.1 server for answering a message ID it cannot read under `"-1"` with `RpcFrameworkError`. On 1.6 the check also passes `GenericError` under `"-1"`.
- **`ocpp simulate` on 2.0.1 and 2.1.** The simulator read `ChangeAvailability` and `ReserveNow` by their 1.6 field names, so an Inoperative request left the connector Available and a reservation could not be cancelled. It sent its BootNotification in the 1.6 shape, which a CSMS that validates rejects; reported SuspendedEV, SuspendedEVSE and `UploadFailed`, which 2.x does not have (now Occupied and `UploadFailure`); and sent NotifyDisplayMessages with a field and a priority 2.x does not have. On every version, a reserved connector is now reported Reserved (was Preparing).
- **The proxy's `smartChargingPreset` sends 1.6 charging profiles.** It passed a 2.x `chargingProfile` on as 1.6's `csChargingProfiles` unchanged, which a 1.6 charger that validates rejects (no `chargingProfileId`, a schedule array instead of one schedule, 2.x purpose names). It now converts the profile: `id` to `chargingProfileId`, `ChargingStationMaxProfile` to `ChargePointMaxProfile`, the 2.x transaction id to the 1.6 one the core preset gave it, the one schedule to an object without its `id`, `salesTariff` and the periods' `phaseToUse`. What 1.6 cannot hold is refused with a `NotSupported` CALLERROR: a `Dynamic` profile, the purposes `ChargingStationExternalConstraints`, `PriorityCharging` and `LocalGeneration`, more than one schedule, a period without a `limit`, a transaction the proxy has no 1.6 id for. `ClearChargingProfile` renames the purpose the same way and refuses the ones 1.6 has not (left out, it would clear every profile). A 1.6 `NotSupported` answer to SetChargingProfile reaches the CSMS as `Rejected` with `statusInfo.reasonCode` `NotSupported`.
- **The proxy answers GetCompositeSchedule in the 2.x shape.** A charger's 1.6 answer (`connectorId`, `scheduleStart`, `chargingSchedule`) reached the 2.x CSMS unchanged, so an Accepted answer had no `schedule`. It now becomes `schedule` with `evseId`, `duration`, `scheduleStart`, `chargingRateUnit` and the periods; what the 1.6 answer leaves out comes from the request (`scheduleStart`: when the proxy sent it).
- **The proxy passes a CSMS's CALLERROR on to the charger.** A charger always got `InternalError` with a generic description: the proxy read the code from `err.code`, which RPC errors do not have, its adapter turned the CALLERROR into a plain `Error`, and nothing applied the `errors` map. The CSMS's code, description and details now go through the `errors` map (the core preset's turns `FormatViolation` into 1.6's `FormationViolation` and so on) to the charger, with the `pre` and `post` error middleware around it. The map is keyed by the CSMS's protocol (`"ocpp2.1:Error"`, as the preset has it); `OCPPTranslator.translateCallError()` read `sourceProtocol:Error`, a key nothing used. The preset's map keeps `SecurityError`, which 1.6 has too, and turns `RpcFrameworkError` into 1.6's catch-all `GenericError`; both were `InternalError`.
- **The proxy passes a charger's CALLERROR on to the CSMS in 2.x's terms.** A charger's refusal of a CSMS call reached the 2.x CSMS with its 1.6 code (`FormationViolation` and `OccurenceConstraintViolation` are not 2.x codes) and was emitted as a `translationError`. It now goes through the `pre` and `post` error middleware and the `errors` map keyed by the charger's protocol (`"ocpp1.6:Error"`, new in the core preset: `FormationViolation` → `FormatViolation`, `OccurenceConstraintViolation` → `OccurrenceConstraintViolation`), keeps its description and details, and is not a `translationError`. New: `OCPPTranslator.translateDownstreamError()`.

## v3.1.0-beta.1 - One package: the proxy, smart charging and the CLI (2026-10-10)

`ocpp-protocol-proxy`, `ocpp-smart-charge-engine` and `ocpp-ws-cli` are now part of this package. Their last releases (0.3.0, 0.5.0 and 1.3.0) only re-export or run it, and are deprecated.

| Before | Now |
|:---|:---|
| `ocpp-protocol-proxy`, `/presets`, `/adapters` | `ocpp-ws-io/proxy`, `/proxy/presets`, `/proxy/adapters` |
| `ocpp-smart-charge-engine`, `/strategies`, `/builders` | `ocpp-ws-io/smart-charge`, `/smart-charge/strategies`, `/smart-charge/builders` |
| `ocpp-ws-cli` (the `ocpp` command) | the `ocpp` command of `ocpp-ws-io`, or `npx ocpp-ws-io` |

### Added

- **`ocpp-ws-io/proxy`**, the OCPP version translation proxy from `ocpp-protocol-proxy`, with `ocpp-ws-io/proxy/presets` and `ocpp-ws-io/proxy/adapters`, as CJS and ESM. Its translation maps are typed: a key names a protocol and an action the types know (`"ocpp1.6:BootNotification"`), so a misspelt key is a compile error, and each mapper's params are that action's request or response. A payload is a `ProxyPayload` (a JSON object); a session store holds `ProxyValue`s.
- **`ocpp-ws-io/smart-charge`**, the smart charging engine from `ocpp-smart-charge-engine`, with `ocpp-ws-io/smart-charge/strategies` and `ocpp-ws-io/smart-charge/builders`. Its API is unchanged; the 2.1 builder's options accept a period's own `dischargeLimit` (types only), which it already honoured.
- **The CLI, as this package's `ocpp` command**, also named `ocpp-ws-cli` for old scripts and `ocpp-ws-io` for `npx ocpp-ws-io`. Its commands and options are those of `ocpp-ws-cli` 1.2.1, and `--version` reports this package's version. Its dependencies are bundled into `dist/cli.mjs`, so the package's runtime dependencies stay `ajv`, `ajv-formats`, `voltlog-io` and `ws`.

### Changed

- **One type generator.** `npm run generate` and `ocpp generate` use the same generator; a types file `ocpp generate` writes now starts as the library's own do, `// Auto-generated from <schema> — DO NOT EDIT` (was `… by ocpp-ws-cli from …`). The rest of what it writes is unchanged.
- **The proxy's firmware preset reads only 2.x fields:** it no longer falls back to a top-level `location` or `retrieveDate`, which a 2.x `UpdateFirmware` request does not have.
- **Wildcard handlers receive one context argument.** Node and browser clients and router wildcard handlers now call `handler(context)` instead of `handler(method, context)`. Read the action from `context.method`; router contexts still include `context.client`. NestJS wildcard dispatch and the protocol proxy have been updated to use this signature. This is a breaking callback-signature change from 3.0.4: migrate `client.handle((method, ctx) => ...)` to `client.handle((ctx) => ...)`, using `ctx.method` for the former first argument. Named-action handlers keep their existing signature. (`61ed387`)
- **Empty OCPP 1.6 payloads must be objects.** Generated empty request and response interfaces now extend `Record<string, never>`. `{}` remains valid; numbers, strings, arrays, and additional fields are rejected at compile time. Asynchronous empty responses and `NOREPLY` remain supported.

### Fixed

- **The proxy translates remote start and stop from a 2.x CSMS.** The core preset kept them under `ocpp2.1:RemoteStartTransaction` and `ocpp2.1:RemoteStopTransaction`, but 2.x names them `RequestStartTransaction` and `RequestStopTransaction`, so they reached the charger untranslated.
- **`DataTransfer` handler inference no longer exceeds TypeScript's instantiation limit.** Exact-field checking stops at identical nested types before expanding recursive JSON unions. Async handlers can return an accepted status or echo JSON data without the "Type instantiation is excessively deep and possibly infinite" error; invalid response fields remain rejected. (`97a7768`)
- **Custom protocol declarations are shared by the main and browser entry points.** Augmenting `OCPPMethodMap` or `OCPPSendMethodMap` now supplies the same custom action names, request payloads, and response types to Node and browser clients in the built package.
- **`unchecked()` shares one declaration brand across entry points.** A helper imported from `ocpp-ws-io` or `ocpp-ws-io/browser` is accepted by either client's overloads.
- **Short typed calls accept optional options.** `client.call(method, params, options)` accepts `CallOptions | undefined` on Node and browser clients, matching the version-specific form while preserving response inference and the literal `noReply: true` overload.
- **Wildcard type-test fixtures match the context-only signature**, restoring the core package's typecheck command.

### Tests

- The proxy's, the engine's and the CLI's tests run in this package (1557 tests in all), and `src/generated` is checked against what the generator writes.
- Added regression checks for empty payloads, optional call options, and published frontend event declarations, including role-based server connection maps. The package build now checks its published declarations so source-only checks cannot hide declaration-bundling regressions.

## v3.0.4 - Handshake now has more options

### Added

- **`handshake.url` and `handshake.endpoint`**, on `ctx.handshake` in connection middleware and auth callbacks, and on `client.handshake`. `url` is the URL the charger requested, with its query: `ws://host:9000/ocpp/CP001?token=abc`, `wss:` when the server's socket is TLS (a proxy terminating TLS in front of it is not seen). `endpoint` is the path without the identity's segment: `/ocpp` for `/ocpp/CP001`, `/api/v16` for a route `/api/:identity/v16`, `/` when the identity is the whole path. Both stay as requested when the auth callback changes the identity. Code building a `HandshakeInfo` itself (test fixtures) needs the two fields.

## v3.0.3 - Session Values (2026-10-04)

### Changed

- **Sessions take a `Date` and `undefined` at any depth** (types only). `ctx.state.when = new Date()`, `ctx.state.user = { id, joined: new Date() }`, `ctx.next({ since: new Date() })` and `ctx.accept({ session: { at: new Date() } })` were refused with `Type 'Date' is not assignable to type 'JsonValue | undefined'`. `SessionData` and `PersistedSession` (the server hands sessions to the adapter as it) now hold the new `SessionValue`: JSON, a `Date` or `undefined`, also inside nested objects and arrays. `JsonValue` itself is unchanged. A key you do not declare reads as `SessionValue` instead of `JsonValue | undefined`. The cluster adapter stores a `Date` as its ISO string, so another node reads it back as a string. An object declared with `interface` is still refused (it has no index signature): declare it with `type`, or write it through `sessionOf<T>().to()`.
- **`sessionOf<T>()` gives back `T` as declared, and takes any object type** (types only). `from()` returns `T` instead of `Partial<T>`, so a key reads as declared: declare it optional (`company?: string`) when a session may not have it. `T` is no longer checked for JSON values (3.0.1 and 3.0.2 refused a `Date`, `unknown` or a function): with the cluster adapter, keep values JSON, as it stores sessions as JSON. `to()` still takes `Partial<T>` and checks its keys and types. Code written for 3.0.1 or 3.0.2 keeps compiling, except an assignment of `undefined` to a required key of `from()`'s result: declare that key optional.

## v3.0.2 - Optional Session Keys (2026-10-04)

### Fixed

- **`sessionOf<T>()` takes optional keys and objects declared with `interface`** (types only). `sessionOf<{ company?: string }>()` and a key holding an interface (`{ org: Company }`) were refused with TS2344, although JSON holds both: the check compared each key's type with `JsonValue`, which has no `undefined` (part of every optional key's type) and needs an index signature an interface does not have. Each key is now checked by its shape. A key may hold `undefined`, which JSON leaves out like an absent key. Still refused: a `Date`, function, `Map`, `Set`, class instance with methods, `bigint`, `symbol`, `unknown`, `undefined` inside an array, or a `T` that is not an object.
- **Sessions take `undefined`** (types only). `ctx.state.company = company` with a `string | undefined`, `ctx.next({ company })` and `ctx.accept({ session: { company } })` were refused (TS2322), as was an optional key declared on `OCPPSession` (`company?: string`, TS2411), though one charger may have a value and another not. `OCPPSession`, `SessionData` and `PersistedSession` now take `undefined` as a value. Nothing changes at runtime: in memory the key holds `undefined`, a later `undefined` replaces an earlier value (`accept({ session })` over `ctx.state`), and the cluster adapter's JSON leaves the key out. A key you do not declare now reads as `JsonValue | undefined`, as a session may not have it, so code that passes one on as a `JsonValue` needs a check (`?? null`). A nested object declared on `OCPPSession` still needs `type`, not `interface`.

## v3.0.1 - Session Helper (2026-10-04)

### Added

- **`sessionOf<T>()`**: typed access to a connection's session without declaring `OCPPSession`. `to()` checks the keys and types where a session is written (`ctx.next()`, `ctx.accept({ session })`), `from()` reads one (`client.session`, `ctx.state`) as `T`, each key possibly missing. Both return what they are given, so nothing changes at runtime; a `T` with values JSON cannot hold (a `Date`, a class instance) is refused. Two servers in one process can keep different session types this way. See Sessions in the TypeScript guide.

## v3.0.0 - Typed by Configuration (2026-10-04)

Upgrading from 2.x: see the [migration guide](https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/upgrading-to-v3), which lists each breaking change, who it affects and the option that keeps the 2.x behaviour.

### Breaking changes

- **Clients are typed for the protocols they are configured with** (types only; nothing changes at runtime). `new OCPPClient({ protocols: ["ocpp1.6"] })` is an `OCPPClient<"ocpp1.6">`: calls, handlers and responses use the 1.6 types (reading `idTagInfo` from a 1.6 `Authorize` answer no longer needs a cast), and a version named in a call must be configured, so a call, handler or field of a version the client is not configured for no longer compiles. Such a client still fits a variable typed as plain `OCPPClient`, typed for every version as before. The same for `BrowserOCPPClient`, except that a typed one does not yet fit plain `BrowserOCPPClient`: type the variable for its protocols, or use the new `AnyBrowserOCPPClient`. Clients without `protocols`, from plain `ClientOptions`, or with a runtime `string[]` keep the plain type. See the migration guide.
- **Servers, their routes and connections are typed for the server's protocols** (types only). `new OCPPServer({ protocols: ["ocpp1.6"] })` is an `OCPPServer<"ocpp1.6">`: the `client` event, `getLocalClient()` and `clients` give `OCPPServerClient<"ocpp1.6">`, and routes and their handlers, `ctx.accept({ protocol })`, `sendToClient()`, `broadcast()` and inline plugins take only its versions; a route's `config({ protocols })` must be a subset of the server's, and a route's wildcard handler gets its connection (`ctx.client`) typed for the route's protocols, as its action handlers do. A handler, call or accepted protocol for a version the server does not offer no longer compiles; no charger could negotiate it. Typed servers, routes and connections still fit plain `OCPPServer`, `OCPPRouter` and `OCPPServerClient`, and the framework adapters, `defineAuth()` / `combineAuth()` callbacks, handlers typed with plain `RouterHandlerContext`, and plugins typed `OCPPPlugin` fit any server. See the migration guide.
- **Typed methods take only known actions, with exact payloads** (types only; nothing changes at runtime). `call`, `safeCall`, `callImmediate`, `handle`, `send` and `removeHandler` on clients and server connections, and `sendToClient`, `safeSendToClient`, `broadcast`, `broadcastBatch`, `sendBatch` and route `handle` on the server, no longer have an untyped fallback; each `sendBatch` call is typed by its action: a misspelt action, an action of another version, wrong or missing params, a response missing a field, or `send()` on a client without OCPP 2.1 no longer compiles. A key the OCPP schema does not define is rejected at any depth, also from a variable, an async handler or one branch of a returned union; the error names the keys. Objects the schemas leave open (2.x `customData`, `DataTransfer`'s `data`) take any JSON. Use `unchecked("VendorAction")` for an action the types do not know, or declare it on its version's method map. A type argument on a typed call now names the action, so `call<{ status: string }>(...)` no longer compiles. See the migration guide.
- **Strict mode needs a validator for every protocol it covers.** The server and client constructors and `reconfigure()` throw `Missing strictMode validator for subprotocol "…"` for a protocol with neither built-in schemas nor a `strictModeValidators` entry, as ocpp-rpc does; a route that turns strict mode on refuses a connection on such a protocol (HTTP 500, logged). Such a protocol, `"ocpp2.0"` for one, used to run unvalidated with only a debug log. Add a validator, or limit strict mode: `strictMode: ["ocpp1.6"]`.
- **`createValidator` throws for a schema `$id` that names no action.** An `$id` that mentions `urn:` but is not `urn:` plus an action name (`'"urn:Heartbeat.req"'`, `'urn:Heartbeat.req"'`, a space, `URN:`) now throws a `TypeError` naming it and the formats to use. ajv refused some of these with `URI scheme is malformed.`; it kept others under an id no lookup uses, so strict mode let invalid payloads through. An `$id` without `urn:` is unchanged.
- **A protocol listed twice throws at construction** (server, client, browser client, route `config()`, `reconfigure()`) and is a type error at the repeat. To report it, `OCPPServer`, `OCPPClient` and `BrowserOCPPClient` take the list as a second type parameter, inferred; annotations such as `OCPPServer<"ocpp1.6">` are unchanged.
- **Strict-mode options name only what is configured** (types only). `strictModeValidators`, a `strictMode` list and `strictModeMethods` on clients, servers and routes take the configured protocols and their actions (CALL and SEND, plus `unchecked()` names); `createValidator("vendor-proto", schemas)` returns a `Validator<"vendor-proto">`. A validator, protocol or action for anything else compiled and did nothing. `reconfigure()` still takes any declared action in `strictModeMethods`.
- **The types need TypeScript 5.4 or later**, for `NoInfer`, which keeps those lists from widening the configured protocols.
- **NestJS `@OcppMessageEvent()` takes an action that exists**, in the protocol when one is given (types only). A misspelt action registered a handler nothing called. Use `unchecked()` for an action the types do not know.
- **Sessions are typed by a declared `OCPPSession`** (types only). Declare its keys once (`declare module "ocpp-ws-io" { interface OCPPSession { tenantId: string } }`) and `client.session`, `ctx.accept({ session })`, `defineAuth` / `combineAuth` callbacks, and connection middleware's `ctx.state` and `ctx.next(payload)`, which all end up in the session, are typed by them. Values are JSON, as the cluster adapter stores sessions, and undeclared keys take any JSON value: `client.session` was `Record<string, any>`, and a `Date` or class instance in a session no longer compiles. `SessionData` is the session as held (declared keys optional); `AuthCallback`, `AuthAccept` and `AuthContext` default to it.
- **The framework bindings send as the server does** (types only). `sendToClient()` and `safeSendToClient()` on Express's `req.ocpp`, NestJS's `OcppService` and the Fastify and Hono contexts take the actions of every declared protocol with exact params, as a plain `OCPPServer` does; they had their own overloads with `AllMethodNames<any>` and an untyped string fallback. A misspelt action, wrong params or a response type argument no longer compiles; use `unchecked()` for an action the types do not know.
- **The browser client's events are typed** (types only), as the Node client's are: `BrowserOCPPClient` takes `BrowserClientEvents`, so `client.on("reconnect", ({ attempt, delay }) => …)` gets numbers instead of implicit `any`, and a listener annotated with other types, or `emit()` of a declared event with other arguments, no longer compiles. `error` carries a DOM `Event` or an `Error`. Events the client does not declare still take any arguments.
- **Declarations that took `any` take their exact types** (types only): middleware given to NestJS `@UseOcppRpcMiddleware()` gets a `MiddlewareContext`; `OcppModule.forRootAsync()`'s `imports` and `inject` take Nest's own module and injection types (`useFactory` still takes whatever it injects); Hono's `binding.close()` takes `CloseOptions`; `createLoggingMiddleware()` returns `MiddlewareFunction<MiddlewareContext>`; `MiddlewareStack.use()`'s `TReturn` defaults to `unknown`. See the migration guide.
- **Node.js 20 or later is required** (`engines` was `>=18.0.0`, and the build now targets Node 20). Node 18 reached end of life in April 2025. The test suite runs on Node 20, 22, 24 and 26.
- **`maxBadMessages` default changed from `Infinity` to `50`, and it now counts bad messages in a row.** Every valid message resets the count, so a working charger that sends an occasional odd frame is never disconnected; only 50 consecutive malformed messages close the connection. Empty frames, which some charge point vendors send, are ignored rather than counted. Set `maxBadMessages: Infinity` explicitly to restore the previous behaviour (a startup warning is logged when this value is used).
- **An unknown message type is answered under message ID `"-1"`.** A type number the negotiated protocol does not define (anything but 2–4, or 5–6 outside OCPP 2.1) is still a bad message answered with `MessageTypeNotSupported`, but the reply now carries message ID `"-1"` instead of echoing the frame's ID.
- **A frame whose message ID cannot be read is answered with `RpcFrameworkError` under message ID `"-1"`** on every protocol version. This covers invalid JSON, a frame that is not an array, a message type that is not a number, and a message ID that is not a string. Such frames were previously answered only when an ID could be guessed from the raw text, and then with `FormatViolation` (`FormationViolation` on 1.6) under the guessed ID; otherwise they got no reply. 2.0.1 and 2.1 §4.2.3: "When also the MessageId cannot be read, the CALLERROR SHALL contain "-1"".
- **On OCPP 1.6, a CALL reusing the message ID of a CALL still being handled is answered with `GenericError`** instead of `RpcFrameworkError`, which is not in the 1.6J error-code table (Table 7). 2.0.1 and 2.1 still answer with `RpcFrameworkError`.
- **On OCPP 2.0.1 and 2.1, the error description of an outgoing CALLERROR or CALLRESULTERROR is cut to 255 characters**, the `string[255]` limit on `ErrorDescription` (Table 7). A longer description from a handler's error or from `createRPCError()` was sent in full. OCPP 1.6 sets no limit and is unchanged.
- **A malformed CALLRESULT or CALLERROR is no longer answered with a CALLERROR.** A CALLERROR only ever answers a CALL (OCPP-J §4.2.3), and answering an error with an error let two peers loop. On OCPP 2.1 a malformed or schema-invalid CALLRESULT is answered with a CALLRESULTERROR instead (2.1 Part 2 FR.06).
- **Under security profile 1 or 2, a connection without Basic Auth credentials is answered with HTTP 401.** This covers a missing or non-Basic `Authorization` header, an empty password, and a username that is not the charging station identity (OCPP 2.0.1 / 2.1 A00.FR.203/204 and A00.FR.302/303; the 1.6 security whitepaper has the same rules). Such a connection used to reach the auth callback with `handshake.password` undefined, and with no auth callback registered it was accepted. The reply carries `WWW-Authenticate: Basic`, the auth callback is not called, and an `AUTH_FAILED` security event is emitted. Set `requireBasicAuth: false` to restore the previous behaviour.
- **Reconnect waits never drop below `backoffMin` and stay random at `backoffMax`.** The wait is now `min(backoffMin × 2^(attempt − 1), backoffMax) × (1 + random × 0.25)`. It used to be `min(backoffMax, backoffMin × 2^(attempt − 1) × (0.5 to 1))`, so the first wait could be half of `backoffMin`, and once `backoffMax` was reached every client waited exactly `backoffMax` and reconnected in step after a CSMS restart (OCPP-J 2.0.1 / 2.1 §5.3 asks for a new random value on every attempt). With the defaults, waits are 1–1.25 s, 2–2.5 s, 4–5 s, and so on up to 30–37.5 s. Node and browser clients.
- **In strict mode, a request whose message ID is longer than 36 characters is rejected.** OCPP-J §4.1.4 limits message IDs to 36 characters and lists "unique identifier too long" as a reason for a CALLERROR. Such a CALL is answered under message ID `"-1"` with `RpcFrameworkError` on OCPP 2.0.1 and 2.1, and `GenericError` on 1.6, which has no `RpcFrameworkError`; a SEND is not answered. Both count as bad messages. With `strictMode` off, any string is still accepted.
- **`OCPPClient` no longer offers WebSocket compression unless `compression` is set.** It was documented as off by default, but `ws` offers `permessage-deflate` unless told not to, so a client with `compression` unset, or set to `false`, negotiated it with any CSMS that accepts it. Set `compression: true` to keep compressing. The server was already off by default and is unchanged.
- **With no subprotocol in common, the handshake now completes and the connection is closed (code 1002), instead of HTTP 400.** OCPP-J §3.2: the CSMS "MUST complete the WebSocket handshake with a response without a Sec-WebSocket-Protocol header and then immediately close the WebSocket connection". The same applies when the charger offers none. Route, Basic Auth, `isKnownIdentity`, middleware and auth checks now run before this decision, so an unknown path now gets 404 and a refused charger its own status, where both used to get 400.
- **`accept({ protocol })` with a version the charger did not offer is refused** the same way. It was sent anyway, which RFC 6455 forbids; the charger then failed the connection while the server had already created a client for it.
- **In strict mode, an OCPP 2.0.1 / 2.1 charging station identity must follow the spec**: an identifierString (`a-z A-Z 0-9 * - _ = + | @ .`) without `:`, at most 48 characters (OCPP-J §3.1.1; `:` is "SHALL NOT" in 2.1 and the 2.0.1 errata 2023-12). Other identities are answered with HTTP 400. 1.6 sets no rule and is unchanged, as is everything without `strictMode`.
- **Fastify 4 is no longer supported; the `fastify` peer range is now `^5.12.5`.** Fastify 4 is end of life, and an authentication bypass via malformed URLs affects every 4.x release with no fix. The Fastify plugin now declares `fastify: "5.x"`.
- **Anything thrown during a handshake, instead of `ctx.reject()`, is answered with HTTP 500 `Internal Server Error`.** An exception in an auth callback, connection middleware, `combineAuth` or `isKnownIdentity` was answered with 401 and its message as the body, so a database error could reach the charger with host names or credentials in it, and a 401 makes chargers record a `FailedToAuthenticateAtCsms` security event for what is an outage. The error is now logged on the server and emitted as the new `UPGRADE_ERROR` security event instead of `AUTH_FAILED`. A numeric `code` on a thrown error no longer sets the status: it may be an SDK's own code (MongoDB `11000`, a cloud API's `403`). Use `ctx.reject(code, message)` to choose the status and message, which is unchanged.
- **`combineAuth` passes an exception in a callback on to the server** (answered 500 and logged, as above) instead of rejecting with 500 `"Internal Server Error during auth compose execution"` and dropping the error.

### Security

- **`ws` raised to `^8.22.0`.** 8.20.0 and earlier are affected by a memory-exhaustion DoS from tiny fragments (GHSA-96hv-2xvq-fx4p, high, fixed in 8.21.0) and an uninitialized-memory disclosure (GHSA-58qx-3vcg-4xpx, fixed in 8.20.1); the old range `^8.19.0` still allowed them.
- **`ajv` raised to `^8.20.0`**, and the lockfile now resolves its `fast-uri` to 3.1.8, past the host-confusion, SSRF and path-traversal advisories in 3.1.0.
- **Peer dependency ranges start at releases without known advisories**: `express` `^4.21.2 || ^5.0.1`, `hono` `^4.12.34`, `fastify` `^5.12.5`. NestJS 12 (`@nestjs/common`, `@nestjs/core`) is now supported alongside 10 and 11, and `fastify-plugin` 6 alongside 5.

### Added

- **`RedisAdapterMetrics`**, exported from `ocpp-ws-io/adapters/redis`: what `RedisAdapter.metrics()` reports (`pendingMessages`, `activeStreams`, `streamDetails`, `pollErrors`, `lastPollError`). It returned `Record<string, unknown>`; the fields are unchanged.
- **`forProtocol(protocol)`** on `OCPPClient`, `BrowserOCPPClient` and `OCPPServerClient`: the same client or connection typed for one of its protocols, or `undefined` while it speaks another or is not connected. With `AnyOCPPClient`, `AnyBrowserOCPPClient`, `AnyOCPPServerClient` (lists of differently configured clients or connections, without the calls typed by protocol) and `KnownProtocol<P>` (the protocols among P that have types).
- **`ConnectionOf<typeof server>`**: the connection type of a server or route, to store connections with their exact type.
- **`createPlugin<"ocpp1.6">({ ... })`** types an app's own plugin for its server's protocols (`OCPPPlugin<P>`); only a server with those protocols accepts it. Without a type argument a plugin fits any server, as before. `defineAuth()` and `combineAuth()` written inline in `auth()` take the server's protocols.
- **`unchecked(action)`**, with `UncheckedAction`, `UncheckedHandler` and `JsonObject`: the explicit way to use an action the types do not know (a vendor action, a name passed through from the wire, a deliberately invalid payload). Returns the name unchanged. Editors suggest the fields of a typed handler's response and of a call's params while they are being written, in both the method-only and the version-named forms.
- `ServerOptions.maxIdentityLength` — the longest charging station identity accepted, in characters. Enforced with or without `strictMode`, and replaces the spec's 48 in strict mode; a longer identity is answered with HTTP 400. Must be a positive integer, also through `reconfigure()`.
- `ServerOptions.isKnownIdentity(identity, handshake)` — answers HTTP 404 to an identity the CSMS does not recognize (OCPP-J §3.2), before middleware and auth run. A throw answers 500 and emits `UPGRADE_ERROR`; a refusal emits `AUTH_FAILED`. Basic Auth credentials are checked first, so requests without them never reach the lookup. Typed by the exported `IdentityLookup`.
- `ServerOptions.duplicateConnection` (`"replace"` | `"reject"`, default `"replace"`) — what to do when a charger connects while already connected, which OCPP leaves open. `"replace"` keeps today's behaviour (the old connection is evicted); `"reject"` refuses the new one with HTTP 409. Typed by the exported `DuplicateConnectionPolicy`.
- `TLSOptions.cert` / `key` accept arrays, so a CSMS can serve an RSA and an ECDSA certificate together and support all four cipher suites OCPP 2.0.1 requires. New `minVersion`, `maxVersion` and `ciphers`, on the server (`listen()`, `updateTLS()`) and the client, for example to let legacy OCPP 1.6 charge points use TLS 1.0/1.1 as the 1.6 security whitepaper allows.
- `idGenerator` and `idValidator` on `ClientOptions`, `ServerOptions` (passed to every charging station connection) and the browser client's options, typed by the new exported `MessageIdGenerator` and `MessageIdValidator`. `idGenerator` creates the message ID of each outgoing CALL and SEND; a per-call `idempotencyKey` still wins, and without either a random UUID is used. `idValidator` checks each incoming CALL and SEND message ID, with or without `strictMode`, in place of the built-in check; returning `false` or throwing rejects the ID as above.
- `ServerOptions.requireBasicAuth` (default: `true`) — the 401 for missing Basic Auth credentials under security profile 1 or 2. Set `false` to leave the check to the auth callback. Changeable through `reconfigure()`. A warning is also logged once when a server on security profile 1, 2 or 3 accepts a connection with no auth callback registered, since the password or client certificate is then not checked.
- **OCPP 2.1 SEND (message type 6).** An incoming SEND, such as `NotifyPeriodicEventStream`, reaches the handler registered with `handle()`, with `ctx.unconfirmed` set. It is never answered, even when the handler throws, is missing, or fails strict validation (2.1 Part 4 §4.2.4, Part 2 FR.07 / N15.FR.02). The new `send(method, params)` on the Node and browser clients sends one; it does not wait behind an outstanding CALL. SEND messages are typed through the generated `OCPP21SendMethods` map (`SendMethodNames`, `OCPPSendRequestType`), so `call()` cannot send them as a CALL.
- **OCPP 2.1 CALLRESULTERROR (message type 5).** A received CALLRESULTERROR emits `callResultError` and is never answered. `MessageType` gains `CALLRESULTERROR` and `SEND`, and `OCPPSend` / `OCPPCallResultError` are exported.

- `ClientOptions.badMessageWindowMs` / `ServerOptions.badMessageWindowMs` — also forgets a run of bad messages once it is older than the window. The window opens at the first bad message of a run, and the next bad message after it has elapsed starts a new count. Example: `{ maxBadMessages: 10, badMessageWindowMs: 60_000 }` closes the connection on its 10th bad message in a row within a minute.
- A startup warning is logged when `maxBadMessages` is set to `Infinity`, alerting operators to the unlimited malformed-message risk.
- A warning is logged when `respondWithDetailedErrors` is on, which sends a handler error's properties to the peer in CALLERROR `details`: once per server (not per charger), and once per Node or browser client, at creation or when `reconfigure()` turns it on. Another is logged when `listen()` serves `/health` and `/metrics` without `healthEndpoint.auth`.
- `ServerOptions.headersTimeout` (default: 30 000) — max time the HTTP server waits for a client to finish sending headers. Hardens servers created by `listen()` against HTTP slowloris attacks. Set `0` to disable, at startup or through `reconfigure()`. User-provided servers are unaffected.
- `ServerOptions.requestTimeout` (default: 30 000) — max time for the complete HTTP request. Works alongside `headersTimeout` to protect the HTTP layer. Set `0` to disable.
- Both timeouts are immediately reconfigurable via `server.reconfigure()` on owned HTTP servers.
- `ServerOptions.healthEndpoint` now accepts `HealthEndpointOptions` in addition to `boolean`. Pass `{ auth: { bearer: "token" } }` for bearer-token auth or `{ auth: { username, password } }` for basic auth on `/health` and `/metrics` endpoints. Credentials are compared in constant time. Unauthenticated requests receive `401 Unauthorized`. Missing or empty credentials throw when the server is created, so an unset token environment variable fails at startup rather than on the first probe.
- `EventAdapterInterface` gains optional `setSession()` and `getSession()`, typed with the new exported `PersistedSession` and `JsonValue`. When implemented — the shipped `RedisAdapter` does — sessions survive a charger reconnecting to another node. The stored copy is read on connect (waiting at most 1 s) and replaces the node's local one. The session is written on connect, on disconnect, and at most every 30 s on messages, and `close()` waits for the final writes. No configuration required.
- **`call(method, params, { noReply: true })`**: sends a CALL without waiting for its answer and resolves with `undefined` once it is written, on the Node client, the server's charger connections and the browser client. The answer, which OCPP-J still requires the peer to send, is dropped quietly while it can arrive (`timeoutMs`) instead of being logged for an unknown message ID. The call waits its turn in the `callConcurrency` queue and frees it once sent, so the next CALL can go out before it is answered (OCPP-J §4.1.1). Typed by the exported `NoReplyCallOptions`: the result is `void`, and `retries` is rejected.
- **`ClientOptions.wsOpts`**: raw `ws` client options passed to `new WebSocket()`, for example a proxy `agent`, `localAddress`, `family`, `origin`, `maxPayload`, `followRedirects` or `closeTimeout`. Its type, the exported `WsClientOptions`, leaves out what the client sets itself: `handshakeTimeout` (use `connectTimeoutMs`), `perMessageDeflate` (`compression`), `headers` (`headers`), the TLS settings (`tls`) and `autoPong`, since pings are always answered (RFC 6455 §5.5.2). Passed from plain JavaScript anyway, they are dropped with a warning naming what to use instead. Node client only.
- **`ServerOptions.wssOptions`**: raw `ws` server options passed to `new WebSocketServer()`, such as `maxFragments` and `maxBufferedChunks` (limits against fragment floods), `allowSynchronousEvents`, `skipUTF8Validation`, a `WebSocket` subclass or `closeTimeout`. Its type, the exported `WsServerOptions`, leaves out what the server sets itself: binding (`listen()`, `handleUpgrade`), `path` (`route()`), `handleProtocols` (`protocols`), `verifyClient` (`auth()`, middleware, `isKnownIdentity`), `maxPayload` (`maxPayloadBytes`), `perMessageDeflate` (`compression`), `clientTracking` (`stats()` needs it) and `autoPong` (charger pings are always answered). Dropped with a warning when passed from plain JavaScript. `reconfigure({ wssOptions })` applies to new connections.
- **`closing` client event**: emitted when `close()` starts, before it waits for pending calls, on the Node client, the browser client and the server's charger connections (so `server.close()` emits it on each). No reconnect follows it, and `close` fires once the socket has closed. A close the peer starts gives `disconnect`, as before. The server already emitted `closing`.
- **`query` as a string**: the client `query` option (Node and browser) is typed `Record<string, string> | string`, so `query: "token=abc"` compiles; a leading `?` is optional. It already worked at runtime. Either form is added after any query in `endpoint`, and the identity stays the last path segment.
- **Signed messages plugin** (`ocpp-ws-io/plugins`): `signedMessagesPlugin` for the server and `signedMessagesMiddleware` for the Node client implement OCPP 2.0.1 / 2.1 Part 4 chapter 7. Received `<Action>-Signed` messages are unwrapped before validation and routing and, with `verify`, checked (ES256, RS256 or RS384, a header bound to the action and message type, no `crit`); `sign` picks the calls to sign, replies to signed requests are signed, and `requireSignature` refuses unsigned ones. Keys as PEM or `KeyObject` with an optional certificate for `x5t#S256`, or a custom signer for an HSM or measuring chip. Interoperates with the `jose` library in both directions. Register it before other middleware plugins; it signs after every middleware, so strict mode checks calls unsigned.
- **`wrap` on outgoing calls and results** (middleware context): a middleware that puts a message in an envelope, such as a signature, sets `ctx.wrap`; it runs after every middleware and after strict mode has checked the plain call, and what it returns goes on the wire. The reply to a wrapped call is matched to the plain action. Type `WireCall`, exported from `ocpp-ws-io` and `ocpp-ws-io/browser`. Middleware that does not set it behaves as before.
- `SecurityEvent` type `UPGRADE_ERROR` — something thrown during a handshake, answered with 500, with the error in `details.error`. `AUTH_FAILED` now only covers rejections that were chosen.

### Fixed

- **The Node client's `open` event and `connect()` give the handshake response.** `response` was always `undefined`, though typed `IncomingMessage`, so reading `response.statusCode` or its headers threw: the client read it from `ws`'s private request, which `ws` clears before `open`. It now comes from `ws`'s `upgrade` event, as in ocpp-rpc.
- **The Express and NestJS guides no longer call `safeSendToClient` fire-and-forget.** It waits for the charger's answer like `sendToClient` and only resolves with `undefined` instead of throwing, so code awaiting it to answer at once could wait for the call timeout.
- **The browser client's `incoming_error` middleware gets the CALLERROR frame** (`OCPPCallError`), as its type, the middleware guide and the Node client give it. It got an `RPCError` object instead, so a middleware reading `ctx.error[2]` for the code got `undefined`, and one that replaced `ctx.error` made the call reject with a plain array instead of an `RPCError`. The call still rejects with an `RPCError`, now built from the frame the middleware leaves, and the `callError` event carries that frame with its `details` (they were always `{}`). A browser middleware that read `ctx.error.rpcErrorCode` reads `ctx.error[2]`.
- **`createDriver` is exported from `ocpp-ws-io/adapters/redis`.** `RedisAdapter`'s `poolSize` needs a `driverFactory`, and the clustering guide builds each driver with `createDriver`, which the entry did not export, so a pool could not be set up as documented.
- **A custom protocol can send and receive SEND messages.** The types let a protocol that declares SEND messages in `OCPPSendMethodMap` use `send()` (and `ocpp generate` declares them), but `send()` threw `SEND messages exist only in OCPP 2.1` for anything but `"ocpp2.1"`, and an incoming SEND counted as a bad message. A custom protocol now works like OCPP 2.1 for SEND; OCPP 1.6 and 2.0.1 still refuse it, as their RPC framework has no SEND. CALLRESULTERROR stays OCPP 2.1 only.
- **Generated types follow `additionalProperties`.** OCPP 2.0.1 and 2.1 `CustomDataType`, which the schemas leave open for vendor data, was generated as a closed type; it now takes any JSON key. `DataTransfer`'s `data` (any JSON in the schema) is `JsonValue` instead of `unknown`.
- **A misspelt version name no longer compiles.** `call("ocpp16", ...)` matched the untyped custom-protocol overload; a named version must now be one of the client's protocols.
- **A configured custom protocol can be listed in `strictMode`.** `strictMode: ["vendor-proto"]` was a type error for a protocol not declared in `OCPPMethodMap`, though the runtime validated it.
- **The browser client's typed handlers can return `NOREPLY`**, which its runtime already supported; it needed a cast before.
- **Typed handlers can return `NOREPLY` from an async function**, alone (`async () => { await queue.push(params); return NOREPLY; }`) or as one of its answers, on clients, routes and the browser client. The runtime awaits a handler before checking for `NOREPLY`, but only the untyped overload accepted it.
- **`strictModeValidators` add to the built-in validators**, as documented, instead of replacing them: with a vendor validator next to OCPP 1.6, 1.6 messages went unvalidated.
- **Route handlers can return `NOREPLY`, and OCPP 2.1 SEND messages have typed route handlers.** Both ran on the client's runtime already, but only the untyped overload accepted them.
- **Declaring a custom protocol no longer breaks the library's own types.** Augmenting `OCPPMethodMap`, as the TypeScript guide and `ocpp generate` (its `augment.d.ts`) do, gave 10 `TS2344` errors inside the client types, because the SEND types required every protocol to be in `OCPPSendMethodMap` too. `SendMethodNames` and `OCPPSendRequestType` now take any protocol name; a protocol with no SEND entry has no SEND messages. The browser entry's re-exports of these two types take any protocol name too.
- **A middleware that throws before `next()` no longer leaves the peer to time out.** On a received CALL the peer is now answered with a CALLERROR (the error's RPC code, or `InternalError`), as OCPP-J requires an answer to every CALL; on a received CALLRESULT or CALLERROR the waiting `call()` is rejected with the error. All three were dropped before, so the only outcome was a timeout. The same holds in the browser client, where the error also escaped as an unhandled promise rejection. `schemaVersioningPlugin` with `unmatchedBehavior: "reject"` therefore answers a CALL it refuses with `InternalError` instead of leaving it unanswered.
- **The client's `tls` settings apply on every security profile.** They were used on profiles 2 and 3 only and silently ignored otherwise, so `tls: { ca }` for a `wss://` CSMS on a private CA had no effect on profile 0 or 1.
- **A middleware that calls `next()` without `await` or `return` can no longer crash the process or settle a call early.** The rest of the chain ran on a promise nobody held: in connection middleware, an auth rejection or error after it became an unhandled rejection and Node ended the process (the charger got no answer); in message middleware, `call()` resolved with `undefined` before the answer arrived, and a failing call resolved too, then its error ended the process. Both chains now keep the promise `next()` returns and wait for it, so the charger gets its 403 or 500 and a call settles with its real outcome. Code after an un-awaited `next()` still runs straight away.
- **An `async` auth callback can no longer crash the server.** The promise it returned was not awaited, so a rejection by `ctx.reject()` (which throws to stop the callback) or any exception became an unhandled rejection, and Node ends the process on one unless the application installs a handler. Any client that could reach the port could do it with a wrong password, using the pattern the docs show. An exception now gets a prompt 500 instead of waiting for the handshake timeout, and an error thrown after `accept()` or `reject()` is logged.
- **`ctx.reject(401)` sends `WWW-Authenticate`**, which RFC 9110 requires on every 401, and `ctx.reject()` with a status outside 400–599 is answered 500 (with a warning logged) instead of producing an invalid HTTP status line.
- **Connection middleware without an auth callback no longer changes the negotiated subprotocol.** It replaced it with the charger's first offer, so a server could end up speaking a version it does not support (e.g. 1.6 on a 2.0.1-only server).
- **`updateTLS()` with only a new certificate no longer drops the CA.** The TLS context was rebuilt from the update alone, which also would have dropped `minVersion` and `ciphers`; it is now built from the merged options.
- **The browser client now uses a per-call `idempotencyKey` as the message ID.** Its `call()` accepted the option but always generated a new ID.
- **A call whose message ID is already used by a pending call now rejects** instead of being sent. Both calls were registered under one ID, so the second took over the first one's response. It needs a repeated `idempotencyKey` or `idGenerator` value while calls overlap (`callConcurrency` above 1, or `sendBatch`).
- **A `null` payload is accepted as `{}`** on CALL and CALLRESULT frames, in both the Node and browser clients. Every OCPP-J version allows an absent payload to be sent as `null` (1.6J §4.2.1, 2.0.1/2.1 §4.1.5). It was answered with `FormationViolation` and counted as a bad message, so a charger using that notation was eventually disconnected.

## v2.3.2 - Leap Towards Stability (2026-09-08)

A full review of the package, worked subsystem by subsystem. One authentication bypass, a class of defects that were silent rather than wrong, and the API surface corrected where it described behaviour the code did not have. Several of the findings came from driving real messages and reading what arrived rather than from reading the source, which is how the protocol-conformance and plugin defects below surfaced at all. Every fix carries a regression test confirmed to fail without it; the suite went from 840 to 1076.

### Security

- **An unmatched path was upgraded without authentication whenever a global `server.use()` middleware existed** — global middleware routers always match but never mark a terminal route, so the unknown-path 404 became unreachable and a path with no route had no auth callback to run. Any deployment combining `server.use()` with `server.route().auth()` was affected.

### Breaking changes

- **`piiRedactorPlugin` no longer redacts outbound payloads by default (`outgoing` is now `false`).** It redacts the payload rather than a logging copy, and an outbound message is built from the payload _after_ middleware runs — so redacting `idTag`, the key the plugin's own example used, sent `"***REDACTED***"` to the charge point and broke every `RemoteStartTransaction`. Enable it only for keys the charger does not act on; redact at the sink otherwise.
- **OCPP 1.6 validation failures now report `OccurenceConstraintViolation`** (one `r`, as 1.6 Part 4 spells it) instead of the 2.0.1 `OccurrenceConstraintViolation`. 2.0.1 and 2.1 are unchanged. Check any 1.6 code branching on that string, or on `instanceof RPCOccurrenceConstraintViolationError`, and use the new `RPCOccurenceConstraintViolationError` there.
- **A frame with an unsupported MessageTypeId is answered with a CALLERROR** rather than dropped, so a peer that was previously met with silence now receives `MessageTypeNotSupported`.
- **`replayBufferPlugin` answers `{ status: "Queued" }` instead of `{ status: "Accepted" }`** for a command it only queued, since `Accepted` is the charge point's own commitment to carry it out — narrow it with the new `isQueuedOffline()`, and check any call site branching on `status === "Accepted"`.
- **Route-level `auth()` now wins over a global `server.auth()`** instead of the first callback found winning, so a permissive global auth no longer silently discards every route-specific one.
- **Registering the same plugin object twice now registers it once** rather than doubling every hook; two distinct instances sharing a name are still both kept.
- **`close()` detaches the event adapter**, so a restarted server runs single-node and warns until `setAdapter()` is called again, rather than looking clustered while cross-node RPC was dead.
- **Connection pooling selects by destination rather than round-robin**, so one charger's commands cannot overtake each other in flight.
- **A remote timeout arrives as `TimeoutError`**, not `GenericError`, so `catch (e) { e instanceof TimeoutError }` behaves the same locally and cross-node.
- **Connection-level rate limiting runs before plugin `onBeforeReceive`**, so a plugin no longer observes messages the limiter dropped — `onRateLimitExceeded` is the hook for watching drops.
- **`broadcast()` and `broadcastBatch()` return a `BroadcastResult`** instead of `void`; existing `await` callers are unaffected.

### Added

- `ClientOptions.connectTimeoutMs` (30000), `retryInitialConnect` (`false`) and `handlerGraceMs` (1000) — bound the WebSocket upgrade, retry a failed _first_ connect, and let an early CALL wait for a handler that is about to be registered.
- `ServerOptions.remoteCallGraceMs` and `pluginShutdownTimeoutMs` (5000) — cover adapter round-trip latency on cross-node calls, and stop one hung plugin blocking shutdown forever.
- `ServerOptions.connectionRateLimit.trustProxy` — resolve the client IP from `X-Forwarded-For` without configuring CORS; the server warns once if it sees that header while trusting no proxy.
- `AuthAccept.identity` — override the connection identity from an auth callback, so `/tenant-a/CP001` and `/tenant-b/CP001` stop colliding on one registry entry.
- `EventAdapterInterface.removePresenceIfOwned()` / `.claimPresence()`, `RedisPubSubDriver.evalScript()` — optional presence fencing, atomic on Redis via Lua; adapters that omit them keep the old unconditional behaviour.
- `RedisAdapterOptions.logger` and `ClusterDriverOptions.blockingReads` (`true`) — route transport errors into structured logging, and open a dedicated connection for blocking XREAD instead of polling with a 1s sleep.
- `getStandardValidator(protocol)`, `getStandardProtocols()` and an optional protocol list on `getStandardValidators()` — build only the validators a server actually needs.
- `webhookPlugin`: `maxConcurrent`, `includePayload`, and a `"message"` event that can now be enabled at all.
- `mqttPlugin.onPublishError` and `amqpPlugin.onError` — optional, observational, and unset by default, so a bridge plugin that has stopped delivering can say so.
- `replayBufferPlugin`: `maxQueueAgeMs` (300000), `replayable`, `maxReplayAttempts` (3), plus exported `SAFE_TO_REPLAY`, `isQueuedOffline()` and `QueuedOfflineResponse`.
- `Queue.clear()` — reject everything still queued.
- `RPCOccurenceConstraintViolationError` — the OCPP 1.6 spelling of the occurrence-constraint code, exported from both the Node and browser entry points and produced automatically for 1.6 subprotocols.
- Middleware now runs on the `outgoing_result` and `outgoing_error` phases, so a response and a CALLERROR can be transformed on the way out — previously the two context types were declared but their chain never executed. A middleware that throws while a response is being built fails open with what the handler produced, so a broken middleware cannot leave a charge point waiting for a CALLRESULT that never arrives.

### Fixed

**Clustering and presence**

- `sendBatch` had no cross-node path at all and returned an array of `undefined` for any charger not on the calling node.
- Three presence writes were unfenced under ordinary reconnect churn, so a node could delete or steal back an identity another node had just claimed.
- Bulk presence calls are chunked at 1000, where a 100k-connection node previously issued one 100k-key MGET per cycle.
- Cross-node results were accepted from any publisher; replies now have to come from the node the call was sent to.
- The presence heartbeat refreshes three times per TTL with jitter and an overlap guard, instead of landing the next write exactly at expiry.
- An adapter without `getPresence()` lost cross-node routing in silence; `setAdapter()` now warns.

**Redis adapter**

- `xaddBatch` pipelined across hash slots, which Redis Cluster rejects — failed entries are now retried individually rather than replaying the whole batch.
- `natMap` was nested inside `redisOptions`, where ioredis never looks for it, so the Docker and Kubernetes setups it exists for were silently unfixed.
- The subscriber connection had no `error` listener, so a routine Redis failover crashed every CSMS node at once.
- Presence rehydration was triggered on `reconnecting`, which fires while the connection is still down, so it threw into an empty catch and never re-ran.
- `publishBatch` omitted the TTL lease `publish` sets, leaving a permanent stream key behind on every pod restart.
- Pipeline results were discarded, so total failure reported as success; the blocking client was never closed; batches were unbounded; an empty XREAD hot-spun; poll failures were invisible.

**Node client**

- Offline-queued calls never settled after `close()` or after reconnects were exhausted.
- `close()` during an in-flight reconnect resurrected the client and left it stuck in CONNECTING.
- A post-open socket error was re-emitted with no listener guard, crashing the process.
- An aborted call was still transmitted if it was waiting in the concurrency or offline queue.
- Pong timers were overwritten without clearing, so a stale timer terminated the next healthy socket.
- `_outboundBuffer` was never cleared or bounded, replaying stale messages on a later `connect()`.
- Backpressure covered outbound CALLs only — every CALLRESULT and CALLERROR went out on a raw send.
- Reconnect backoff is floored at 50 ms, where `backoffMin: 0` produced a tight loop.
- A CALL arriving before handlers were registered was answered `NotImplemented`, telling the peer a charger does not support an action it does.

**Handshake and sockets**

- The server echoed the client's first subprotocol rather than the negotiated one, telling the peer it had agreed a version the server was not speaking.
- `maxConnections` overshot under concurrent async auth, and three separate file-descriptor leaks let sockets accumulate.
- `X-Forwarded-For` was never parsed, so every client behind a proxy resolved to the proxy's address.

**Ordering, backpressure and the worker pool**

- A stalled worker wedged a connection permanently and silently; `postMessage` to a dead worker hung; a crash-respawn loop had no backoff.
- The per-connection inbound chain was unbounded and the socket was never paused, so a fast sender became unbounded heap growth.
- `AdaptiveLimiter` measured the host rather than the container, leaving it blind or permanently tripped under cgroup limits.
- Setting `rateLimit.methods` silently disabled `workerThreads` — the pairing the docs recommend above 10k connections ran with a fully allocated, idle pool.
- `rateLimit.sampleIntervalMs` was honoured by the constructor and dropped by `reconfigure()`.
- `RouterConfig.rateLimit.adaptive` was accepted by the type and ignored.

**Validation**

- `date-time` was 85% of the cost of validating a message and is now roughly 1.5× faster, accepting exactly what it did before — pinned by a test comparing it against `ajv-formats` across leap years, month and day bounds, offsets and leap seconds.
- Validators are cached per protocol and built when the server is constructed, moving a measured 45 ms off the event loop at the moment a reconnect herd arrives.

**Plugins**

- An async hook that rejected became an unhandled rejection, which terminates the process by default — one plugin with a briefly unreachable backend took down the CSMS; fourteen dispatch sites also swallowed synchronous throws with an empty catch.
- A duplicate-identity eviction fires the replacement's `onConnection` before the evicted socket's `onDisconnect`, so six plugins keyed by identity string had the late disconnect delete the survivor's state — `otel` ended the replacement's span, leaving the live connection untraced.
- `close()` tore every plugin down but `listen()` never re-initialised them, so a restarted server came back with its plugins dead and the next `close()` sent them a second `onClose`.
- A plugin registered while chargers were connected received their `onBeforeSend`, `onBeforeReceive` and eventual `onDisconnect` for connections it never saw open.
- `onBeforeSend` and `onBeforeReceive` failed open silently, so a security plugin throwing on every message admitted everything with nothing recorded.
- `/metrics` wrote its 200 header before awaiting `getCustomMetrics()`, so a slow plugin held the scrape open with no body and no way back to an error status.
- `circuitBreakerPlugin` captured its `CircuitInfo` once per connection while the store is LRU-bounded, so above that bound the breaker silently stopped fast-failing.
- `replayBufferPlugin` lost a command on any failure that did not look like a closed socket, and replayed a stale one whenever the charger returned — a `RemoteStartTransaction` queued for one driver and delivered an hour later reaches a connector where somebody else has since started a session.
- `piiRedactorPlugin` did not cover inbound CALLRESULT or CALLERROR, so unredacted payloads reached broker plugins running `includePayload`; outbound CALLRESULT is now covered too, and the one remaining gap — the `details` object of a CALLERROR this server sends, which is not part of the middleware context — is documented.
- `schemaVersioningPlugin` transformed requests but silently never transformed the responses going back, because the `outgoing_result` phase its rules were written against never ran the middleware chain. A CSMS adapting a fleet down to an older version sent every answer in the wrong shape.
- `amqp`, `redis-pubsub` and `webhook` silently dropped every `message` event, and the webhook `close` notification was never sent.
- `webhookPlugin` signed only the body, so a captured request replayed forever, and built its idempotency key from event plus millisecond, so chargers connecting together shared one key.
- `redis-pubsub` swallowed publish failures before the async worker could report them, and `mode: "stream"` degraded to fire-and-forget PUBLISH in silence on clients without a lowercase `xadd`.
- `kafkaPlugin` reported a session duration of zero for reconnecting chargers.

**Protocol conformance**

- OCPP 1.6 peers received `OccurrenceConstraintViolation`, the 2.0.1 spelling, where 1.6 Part 4 has `OccurenceConstraintViolation` with one `r` — a code no 1.6 charge point's enum contains. The matching `FormationViolation`/`FormatViolation` rename was already handled; this second one was missed, and it fires on every missing required field.
- A frame whose MessageTypeId was not 2, 3 or 4 was dropped in silence even when its UniqueId was readable, so the sender waited out its full timeout instead of receiving the `MessageTypeNotSupported` the spec requires — reachable from any 2.1 charge point, since 2.1 adds message types 5 and 6.
- Three structural checks — a non-string UniqueId, a short frame, a non-object payload — reported `MessageTypeNotSupported` where the problem was a malformed frame; they now report the format violation for the negotiated version. The message type is also settled before those checks run, since each of them indexes into the frame by type.

**Server lifecycle**

- `listen()` did not restart the session garbage collector after a `close()`, so a restarted server stopped expiring sessions by age and grew `_connectionBuckets` by one entry per distinct client IP for the life of the process.
- Adaptive rate limiting was stopped by `close()` and never restarted, leaving the limiter attached and pinned at a multiplier of 1 — configured, reported as enabled, and silently never shedding load again.
- The telemetry push was only ever started by `plugin()`, so a restarted server never pushed telemetry again unless the application happened to register another plugin.
- A second `close()` while the first was still draining returned immediately, so `await server.close()` resolved on a server that was still shutting down — the ordinary shape of a SIGTERM and SIGINT handler both firing. Concurrent callers now await the same shutdown.
- Cached node-liveness answers were never pruned; node ids are per-process, so a cluster doing rolling deploys accumulated one entry per release.

**Framework adapters**

- The NestJS adapter left a filtered-out WebSocket upgrade socket open instead of destroying it, leaking one file descriptor per non-matching upgrade. Express, Fastify and Hono already had this fix; Nest is the adapter most likely to be filtering, since a gateway pattern or `upgradePathPrefix` is the normal way to mount it. As in the others, a socket is only destroyed when no other `upgrade` listener could want it.

**Documentation**

- Both clustering examples threw: the README passed an ioredis client positionally to a constructor taking an options object, and the Redis Cluster guide built a `ClusterDriver` that was then never used.
- The Kafka `events` default was documented as "all events" while the code publishes four of six, so `auth_failed` and `eviction` never fired unless named.
- `ServerOptions.strictMode` and `protocols` had no documentation at all, making the opt-in default undiscoverable without reading source.
- The plugin hook table said `onInit` fires when the server starts listening, and four ordering rules that this release turned into real defects were written down nowhere.

### Removed

- `EventBuffer` — added in the initial documentation commit and never wired in: not imported, not exported, not a build entry, absent from every published tarball.
- Off-thread AJV validation in the parse worker — implemented and unit-tested, but nothing ever supplied the `schemaInfo` that activates it, and wiring it as designed would have cloned 5.2 ms of OCPP 2.1 schemas per frame to save 0.016 ms of validation. `workerThreads` is unaffected and still offloads `JSON.parse`.
- `ClusterDriverOptions.prefix` — since deleting it would break compilation for anyone setting it this is notified here.

## v2.3.1 - Subpath Type Declarations (2026-09-05)

Patch release. No runtime changes — types only.

### Fixed

- **`ocpp-ws-io/browser` shipped without type declarations.** The two `tsup` configs run concurrently against the same `outDir`, and `clean: true` on the Node config raced the browser config's declaration output: `dist/browser.d.ts` and `dist/browser.d.mts` were written and then deleted whenever `dist/` already existed (always true at publish time, since `prepublishOnly` builds over it). TypeScript consumers importing `ocpp-ws-io/browser` resolved the JS through the `exports` map, found no `types` target, and fell back to an implicit `any`:

    ```
    Could not find a declaration file for module 'ocpp-ws-io/browser'.
    '.../node_modules/ocpp-ws-io/dist/browser.js' implicitly has an 'any' type.
    ```

    Cleaning now happens once in the `build` script, before the concurrent tsup runs.

- **Subpath types were invisible to `moduleResolution: "node"`.** Legacy TS resolution ignores `exports`, so every subpath (`/browser`, `/adapters/redis`, `/plugins`, `/logger`, `/express`, `/nestjs`, `/fastify`, `/hono`) resolved to `any` — only the root entry carried types. Added `typesVersions` so all subpaths resolve under `node`, `node16`, and `bundler`.

### Added

- `scripts/verify-dist.js`, run as part of `build`: fails the build if any file declared in `exports` / `main` / `module` / `types` is missing from `dist/`. An incomplete `dist` can no longer be published silently.

## v2.3.0 - Review Hardening (2026-06-11)

Fixes every finding from the full-codebase security & reliability review
(3 critical, 8 high, 14 medium, ~12 low). 52 new regression tests
(840 total).

### Fixed

- **Worker-thread parse pool was silently non-functional**: `parse-worker.cjs` now ships in `dist/` and decodes binary frames (`Buffer` → `Uint8Array` across `postMessage`). The pool shuts down on `server.close()` so worker threads no longer pin the process, and is re-created on a later `listen()`.
- **OCPP 2.1 strict-mode validation was a silent no-op**: `Request`/`Response`-style schema ids now resolve (validator and worker).
- **Cluster presence TTL is heartbeat-refreshed** (every `presenceTtlSeconds / 2`); long-lived connections stay routable. Evicted duplicate connections no longer wipe the presence entry their replacement just registered.
- **Cross-node `sendToClient` now returns the remote client's response** (correlation ids over the adapter). Stale registry entries answer immediately with "not found" instead of timing out; adapter publish failures settle the call cleanly (no leak, no unhandled rejection).
- AbortSignal listeners detach when calls settle (node + browser clients); offline-queue overflow rejects the dropped call instead of stranding its promise.
- Inbound message processing is serialized per connection — async plugins and worker parsing can no longer reorder OCPP messages.
- Per-IP connection-rate buckets are garbage-collected; `x-forwarded-proto` is only honored behind the new `trustProxy` CORS option (scheme-spoofing fix).
- External HTTP servers passed to `listen(..., { server })` are no longer 404-hijacked by `healthEndpoint` nor closed by `server.close()` (also respected by the `listen({ signal })` abort path).
- Redis adapter: presence cache pruned on removal, no `__seq` payload mutation, stream offsets survive resubscribe, non-blocking polls when no dedicated blocking client exists, and a direct `driver` option (ClusterDriver is now actually usable; honest construction errors; cross-slot-safe presence batches).
- Strict mode validates inbound CALLRESULT payloads; OCPP 1.6 emits the spec spelling `FormationViolation` (2.x keeps `FormatViolation`).
- `message-dedup` only dedups CALLs (results/errors reuse the CALL id) and replays cached responses to retrying chargers; webhook plugin treats non-2xx as failure, clears timers, and backs off between retries.
- Detailed CALLERRORs no longer include stack traces; Basic-Auth identity comparison is timing-safe; malformed percent-encoding in upgrade URLs no longer crashes the handshake.
- `sendBatch` no longer mutates the client's `callConcurrency` (uses `callImmediate`); backpressured sends share one FIFO drain timer per client; `server.reconfigure()` actually applies `maxPayloadBytes` / `compression` / `rateLimit.adaptive` / `presenceTtlSeconds` changes; `connect()` failures reject instead of throwing uncaught when no `error` listener is attached; late `router.route()` patterns register with the server; client endpoints with query strings keep the identity in the pathname; `getPackageIdent()` reports the real version (drift-tested).

### Added

- `ServerOptions.maxConnections` — hard connection cap rejected at upgrade time (HTTP 503) with a `CONNECTION_LIMIT` security event.
- `ServerOptions.presenceTtlSeconds` — cluster presence TTL / heartbeat basis.
- `CORSOptions.trustProxy` — opt-in `x-forwarded-proto` handling behind a trusted proxy.
- `RedisAdapterOptions.driver` — pass a pre-built driver (e.g. `ClusterDriver`) directly.
- `OCPPClient.hasHandler()`, `OCPPClient.callImmediate()`, `OCPPClient.bufferedAmount`.

### Migration notes

- **`x-forwarded-proto` is now ignored by default.** If you enforce `allowedSchemes` behind a reverse proxy (nginx/Caddy), set `cors: { trustProxy: true }`.
- **Remote `sendToClient` now resolves with the remote response** (previously `undefined` fire-and-forget). Calls to nodes running older versions reject with `TimeoutError`.
- **OCPP 1.6 format errors are reported as `FormationViolation`** per the 1.6J spec (previously `FormatViolation`).
- **`createValidator()` always returns a fresh instance** — custom schema sets are no longer shadowed by a global cache.
- **The heartbeat plugin defers to an existing `Heartbeat` handler** instead of throwing.

## v2.2.4 - Security & Reliability Hardening

### Changes

- **Strict Plugin Initialization**: Added runtime validation to prevent **zero-key PII redaction** (which caused silent failures) and **uninitialized Redis plugins**. The `initialize()` call now throws an informative error if `options.sensitiveKeys` is missing or empty, or if a Redis-backed plugin is initialized without a Redis client.
- **Refined PII Redaction Logic**:
    - **Default Value Removed**: `options.sensitiveKeys` now defaults to `undefined`, forcing the caller to explicitly list keys. This prevents accidental redaction of essential fields like `idToken` in `Authorize` messages.
    - **Breaking Change Documentation**: Updated `src/plugins/pii-redactor.ts` to clearly state in the JSDoc that `sensitiveKeys` is a **required** property and provide explicit usage examples.
- **Graceful Redis Plugin Handling**: Modified `OCPPPluginFactory.initialize` to check for the presence of a `redisClient` when creating Redis-backed plugins. If a plugin requires a Redis client and none is provided, it will now log a warning and skip initialization instead of throwing a hard error, ensuring the rest of the plugin chain remains functional.

## v2.2.3 - Transport Hardening

A focused reliability release that closes gaps in cross-cluster routing, the
restart lifecycle, and best-effort call logging. Fully backward compatible.

### Improvements

- **Version-Aware Unicast Routing**: `sendToClient(identity, version, method, params)`
  now carries the OCPP `version` end-to-end. Locally it dispatches through the
  version-specific `client.call()` overload (enabling version-aware strict
  validation); across a cluster the `version` is included in the unicast payload so
  the receiving node resolves the same overload. Previously the `version` argument
  was parsed and silently discarded, and remote nodes received no version at all.
- **O(1) Targeted Delivery**: `sendToClient` and the internal unicast handler now
  resolve the target via the `identity` index instead of scanning every connected
  client, removing a linear lookup on the hot path for large fleets.
- **Restart-Safe Transport Config**: Centralized `WebSocketServer` creation so the
  configured `maxPayloadBytes` and `perMessageDeflate` compression settings are
  reapplied consistently across the constructor, upgrade re-init, and
  `close()` → `listen()` restart cycles. Previously a restart could silently drop
  compression and the max-payload limit.

### Fixes

- **Accurate `safeCall` Error Logs**: The method name reported when a `safeCall`
  fails is now resolved using the same overload parsing as `call()`, instead of a
  string heuristic that could misreport custom method names.

## v2.2.2 - The "Universal Framework" Release

This massive release transforms `ocpp-ws-io` from a standalone WebSocket engine into a universal, multi-framework toolkit. We have introduced native integrations for **Fastify**, **Hono**, **NestJS**, and fundamentally unlocked **Bun** and **Deno** support.

### Major Features & Integrations

- **Unified Context Architecture (`BaseOcppContext`)**: Completely abstracted the core context logic, allowing any Node.js framework to inject a standard, strongly-typed `ocpp` object directly into its request lifecycle.
- **First-Class Fastify Integration (`ocpp-ws-io/fastify`)**:
    - Shipped a native Fastify plugin that seamlessly handles HTTP upgrades.
    - Hardened with strict memory-leak prevention (automatically deregisters `upgrade` hooks on server close).
    - TypeScript module augmentation injects `req.ocpp` safely across all Fastify routes.
- **First-Class Hono Integration (`ocpp-ws-io/hono`)**:
    - Shipped native middleware (`ocppMiddleware`) compatible with Hono's `ContextVariableMap`.
    - Added `@hono/node-server` adapters to elegantly handle raw Node server upgrades without dropping performance.
- **Bun & Deno Native Support**:
    - By hooking into standard Node.js networking (`ws` and `node:http`), `ocpp-ws-io` now inherently supports Bun and Deno environments perfectly via their compatibility layers. Zero configuration required.
- **Native NestJS Support (`ocpp-ws-io/nestjs`)**:
    - **First-Class Decorators**: Introduced `@OcppGateway()`, `@OcppMessageEvent()`, and `@OcppAuth()` for seamless class-based WebSocket routing.
    - **Parameter Injectors**: Map incoming OCPP properties directly to method parameters via `@Identity()`, `@Params()`, `@Session()`, and `@Context()`.
    - **Dynamic Module Initialization**: Provided `OcppModule.forRoot()` and `OcppModule.forRootAsync()` to natively register the adapter alongside global configurations.
    - **Zero-Config WebSockets**: The `OcppService` now automatically hooks into the underlying `HttpAdapterHost`.
    - **Testing Environment Hardening**: Bypassed ESBuild/Vite decorator stripping behaviors by utilizing NestJS `useFactory` instantiation, guaranteeing 100% test compatibility.

### Internal Refactors

- **Express Optimization**: Refactored the existing `ocpp-ws-io/express` integration to utilize the new `BaseOcppContext` for consistency across the library.
- **Upgrade Request Filtering**: Centralized the path-matching and upgrade-filtering logic into `base/utils.ts` to guarantee uniform behavior across all supported frameworks.

### Documentation

- Restructured the documentation tree into a new Fumadocs `frameworks` layout.
- Added extensive guides, examples, and edge-case documentation for NestJS, Fastify, Hono, Bun, and Deno.

## v2.2.1 - Plugin System Hardening & Type Exports

### Patch Changes

- **Exported Missing Plugin Types**: Exported `SecurityEvent`, `MessageEventPayload`, `MessageDirection`, `MessageEventContext`, `OCPPServerStats`, and `TelemetryConfig` from `index.ts` so external plugin authors can properly type their hooks.
- **Improved Type Safety**: Added missing `backpressure` and `rateLimitExceeded` events to the `ClientEvents` interface to allow fully type-safe event listeners.
- **Fixed Outbound Interception Bypass**: Guarded the `CALLERROR` generated from `_onBadMessage` with `_invokeBeforeSend` to ensure it can be intercepted by plugins.
- **Massive Plugin System Upgrade**: Expanded the `OCPPPlugin` interface from 4 to 26 hooks, adding complete lifecycle observability and control.
    - Added message interception: `onBeforeReceive` and `onBeforeSend` hooks (return `false` to drop/block messages).
    - Added new error event hooks: `onBadMessage`, `onValidationFailure`, `onHandlerError`, `onError`.
    - Added security and lifecycle hooks: `onSecurityEvent`, `onAuthFailed`, `onRateLimitExceeded`, `onEviction`.
    - Added infrastructure hooks: `onBackpressure`, `onPongTimeout`, `onClosing`, `onReconfigure`, `onTLSUpdate`.
- **Telemetry Engine**: Added background telemetry push mechanism via `telemetry.pushIntervalMs` option. Automatically pushes `OCPPServerStats` to plugins implementing `onTelemetry`.
- **Custom Metrics**: Restored `getCustomMetrics` natively to `/metrics` so plugins can contribute custom Prometheus lines.
- **Client & Server Integration**: Built-in support across both `OCPPClient` and `OCPPServerClient` objects. All existing plugins are fully backward compatible.

## v2.2.0 - Message Event Observability (BREAKING CHANGE)

### Major Changes

- **BREAKING**: Unified message event API with direction tracking and enriched context
    - New `message` event emits `{ message, direction, ctx }` payload instead of raw `OCPPMessage`
    - Direction indicator: `"IN"` (from peer) | `"OUT"` (to peer)
    - Enriched context includes: `timestamp`, `latencyMs`, `protocol`, `method`, `type`
    - Applies to both `OCPPClient` and `OCPPServerClient` (server-side connections)
    - See [MIGRATION_v3_MESSAGE_EVENTS.md](./MIGRATION_v3_MESSAGE_EVENTS.md) for detailed migration guide

### Backward Compatibility Notes

- Old `call`, `callResult`, `callError` events still emit (deprecated, for compatibility)
- `badMessage` and other events unchanged
- Middleware context handling unchanged (`MiddlewareContext` still used internally)
- All 703 tests passing — comprehensive test coverage ensures stability

### Related Files

- New types: `MessageDirection`, `MessageEventPayload`, `MessageEventContext` in `src/types.ts`
- Updated: Client event handling in `src/client.ts` with helper methods
- Server-client inherits from client, automatically gets message event support
- Enhanced README with observability section and examples

### Examples

**Before (v2.1.15):**

```typescript
client.on('call', msg => {
	const [, id, method] = msg;
	console.log(`Call: ${method}`);
});
```

**After (v2.2.0):**

```typescript
client.on('message', ({ message, direction, ctx }) => {
	console.log(`${direction} ${ctx.method} [latency: ${ctx.latencyMs}ms]`);
});
```

## 2.1.15

### Patch Changes

- Documentation update not core or breaking changes

## 2.1.14

### Patch Changes

- Bump `voltlog-io` to v1.0.7
- Disable source maps in build output for improved debugging and stack trace readability

## 2.1.13

### Patch Changes

- Bump `voltlog-io` to v1.0.6

    v1.0.5 and earlier shipped `dist/chunk-DAFMRCAN.mjs` which unconditionally
    executed `import { fileURLToPath } from "url"` (a Node.js built-in) as part of
    tsup's ESM shim, crashing every browser bundler (Vite, Next.js/webpack, esbuild)
    with `fileURLToPath is not a function`.

    v1.0.6 removes the shared chunk entirely and ships a clean browser-safe client
    bundle — no Node.js shim, no `path`/`url` imports.

    This unblocks `voltlog-io/client` usage in `ocpp-ws-io/browser` (`browser/init-logger.ts`)
    which was added in the previous patch to replace the root `init-logger.ts` that
    imported from the Node.js-only full `voltlog-io` entry point.

## 2.1.12

### Patch Changes

- Fix browser package pulling in Node.js-only modules
    - `browser/util.ts`: inline `NOOP_LOGGER` definition instead of re-exporting from `../util.js`, which transitively imported `node:crypto` and would break any strict browser bundler (Vite, webpack, esbuild)
    - `browser/init-logger.ts`: new browser-safe logger initialiser that imports from `voltlog-io/client` (the browser-only bundle) instead of the full `voltlog-io` package which includes Node.js transports
    - `browser/client.ts`: update `initLogger` import to `./init-logger.js` (new browser-local file)
    - `browser/index.ts`: replace `export * from "../helpers/index.js"` with explicit named exports of only the two browser-safe helpers (`createLoggingMiddleware`, `defineRpcMiddleware`); server-only exports (`defineMiddleware`, `createPlugin`, `defineAuth`, `combineAuth`) are no longer part of the browser API surface

## 2.1.11

### Patch Changes

- feat: re-enable source maps in build output for improved debugging and stack trace readability
- add: voltlog new version that allows client side imports

## 2.1.10

### Patch Changes

- perf: replace `@paralleldrive/cuid2` with `crypto.randomUUID()` for faster, zero-dependency ID generation
- perf: disable source maps, enable minification and tree shaking — package size reduced from ~9MB to 2.9MB (unpacked)
- chore: remove `@paralleldrive/cuid2` from dependencies

## 2.1.9

### Patch Changes

- fix: resolve CodeQL security vulnerabilities including dynamic method call invocation issues

    fix: update CI/CD pipeline with Netlify build hooks for reliable monorepo deployments

## 2.1.8

### 🔌 Plugin System

- **Built-in Plugin Architecture**: Introduced `server.plugin()` API for composable server extensions. Plugins receive lifecycle hooks (`onInit`, `onConnection`, `onDisconnect`, `onClose`) and can be registered via `import { ... } from "ocpp-ws-io/plugins"`.
- **7 Built-in Plugins**:
    - `heartbeatPlugin()` — Auto-responds to OCPP `Heartbeat` calls with `{ currentTime }`.
    - `metricsPlugin()` — Real-time connection metrics (active, peak, avg duration, uptime) with periodic snapshots.
    - `connectionGuardPlugin()` — Enforces hard limit on concurrent connections (force-close with code `4001`).
    - `anomalyPlugin()` — Detects rapid reconnection storms; emits `securityEvent` with `ANOMALY_RAPID_RECONNECT`.
    - `sessionLogPlugin()` — Logs connect/disconnect events with identity, IP, protocol, and duration.
    - `otelPlugin()` — OpenTelemetry span creation for connection lifecycle. Auto-detects `@opentelemetry/api` peer dependency.
    - `webhookPlugin()` — HTTP POST webhooks on lifecycle events with HMAC-SHA256 signing and retry support.
- **`createPlugin()` helper** — Type-safe factory for building custom plugins.

### ⚡ Performance & Scaling

- **Worker Thread Pool (`workerThreads`)**: Off-loads JSON parsing to a configurable thread pool. Enable with `workerThreads: true` (auto-sizes) or `{ poolSize, maxQueueSize }`. Uses `MessageChannel` for zero-copy handoff.
- **Redis Connection Pooling (`poolSize`)**: Distributes write operations (`xadd`, `publish`, `set`) across N connections via round-robin. Subscriptions remain pinned to the primary driver. Default `poolSize: 1` preserves existing behavior.
- **Redis `driverFactory` option**: Factory function to create additional pool drivers when `poolSize > 1`.
- **Redis Cluster Mode (`ClusterDriver`)**: Native Redis Cluster support via `ioredis`. Handles `MOVED`/`ASK` redirections, hash-tag sharding for presence keys, and pipeline-based batch operations (`xaddBatch`, `setPresenceBatch`). Gracefully falls back to individual `GET` calls when `MGET` spans multiple slots.

### 📦 WebSocket Compression

- **`permessage-deflate` support**: Enable via `compression: true` (sensible defaults) or fine-tune with `{ threshold, level, memLevel, serverNoContextTakeover, clientNoContextTakeover }`. Available on both `OCPPServer` and `OCPPClient`. ~80% bandwidth reduction for JSON payloads.

### 🩹 Fixes

- **Plugin/Middleware separation**: Fixed plugin registration to cleanly separate from RPC middleware pipeline.
- **Export ordering**: Alphabetized type exports in `index.ts` for consistency.
- **Ternary formatting**: Fixed indentation of nested ternary expressions in `client.ts` and `server.ts`.

### 🧪 Testing

- Added `phase-g.test.ts` — 11 tests covering Redis connection pooling (round-robin distribution, subscription pinning, disconnect), compression type contracts, and cluster driver options.
- Added plugin integration tests covering all 7 built-in plugins, lifecycle hooks, and `server.plugin()` registration.
- Full suite: **703 tests / 50 files** — all passing.

### 📚 Documentation

- **New page**: `plugins.mdx` — Full documentation for all 7 built-in plugins with options tables, usage examples, and custom plugin creation guide.
- **Updated**: `clustering.mdx` — Added Connection Pooling and Redis Cluster Mode sections with configuration examples.
- **Updated**: `api-reference.mdx` — Added `compression`, `workerThreads`, `offlineQueue` options to server/client tables. Added `CompressionOptions` reference table.

## 2.1.5

### ⚡ Performance Improvements

- **Zero-Copy Message Parsing**: Incoming WebSocket frames are now parsed via `JSON.parse(buffer)` directly, eliminating a redundant `rawData.toString()` allocation per message. At high throughput (10k+ msg/s), this removes ~2 MB/s of GC pressure.
- **Lazy AJV Schema Compilation**: OCPP JSON schemas are compiled on first use (not at startup). If only OCPP 1.6 is used, OCPP 2.0.1 and 2.1 schemas are never compiled. Validator initialization is 60–80% faster in single-protocol deployments.
- **Validator Singleton Registry**: AJV instances are now shared globally across all routers and servers using the same protocol. In multi-router setups, this eliminates ~90% of redundant AJV object creation.
- **Backpressure Event Identity**: The `backpressure` event now includes `{ identity, bufferedAmount }` for operator-level alerting without requiring cross-reference lookups.

### 🔒 Security Hardening

- **Payload Size Limits (`maxPayloadBytes`)**: The server now rejects WebSocket frames exceeding the configured byte limit (default: 64 KB) at the transport layer — before any JSON parsing. This prevents OOM attacks from malicious oversized payloads.
- **TLS Certificate Hot-Reload (`updateTLS()`)**: New `server.updateTLS(tlsOpts)` method hot-reloads TLS certificates across all active HTTPS servers without dropping existing WebSocket connections. Designed for Let's Encrypt 90-day rotation cycles.
- **Security Event Emission (`securityEvent`)**: The server now emits structured `SecurityEvent` objects for `AUTH_FAILED`, `CONNECTION_RATE_LIMIT`, and `UPGRADE_ABORTED` events. Hook directly into SIEM tools (Datadog, Splunk, PagerDuty) without log parsing.
- **Per-Identity Rate Limiting**: Each `OCPPServerClient` maintains independent token buckets (global + per-method), ensuring a noisy or misbehaving station cannot exhaust the global rate limits for other stations.

### 🧪 Testing

- Added `phase-i.test.ts` — 14 new tests covering all Phase I security features: payload size rejection, security event emissions, `updateTLS()` guard conditions, options persistence, and shallow merge behavior.

## 2.1.4

This release marks a massive architectural modernization of `ocpp-ws-io` focusing on enterprise stability, memory management, clustering observability, and strict RPC compliance. It resolves critical edge-cases encountered in high-load CSMS environments.

### 🔥 Enterprise & Performance Features

- **Idempotency Keys (Single Source of Truth Delivery)**: `client.call()` and `server.sendToClient()` now accept an `idempotencyKey` option. This safely overrides dynamically generated `messageId`s to guarantee exactly-once execution semantics across violently dropping networks and retries.
- **Eager Redis Rehydration**: The `RedisAdapter` now features an automatic eager rehydration pipeline. If the Redis broker connection drops, the adapter instantly re-registers all active local WebSockets upon broker reconnection, completely eliminating out-of-sync presence registries without waiting for the next station `Heartbeat`.
- **Global Memory & Garbage Collection**: Replaced expensive `setInterval` loops per client with a central, highly-optimized `SessionGarbageCollector`. Combined with centralized LRU caches for incoming request deduplication, memory overhead per 10k connections has been slashed by over 60%.
- **Socket-Level DDoS Protection**: Built-in Token Bucket Rate Limiting (global and per-method) has been pushed to the socket layer, safely terminating or ignoring aggressive firmware loops (`MeterValues`) before they spike the Node.js event loop.
- **Prometheus Observability**: The `OCPPServer` now natively exposes HTTP endpoints (`/health` and `/metrics`) out-of-the-box via `healthEndpoint: true`, streaming `ws` buffered bytes, active sessions, and internal V8 heap metrics.
- **NOREPLY Typing**: `typeof NOREPLY` is now officially supported in generic and version-specific `client.handle()` TypeScript overloads, allowing strict compliant suppression of response tracking.

### 🩹 Reliability Fixes

- **Strict Schema Validation Enhancements**: Fixed initialization bugs where `strictMode` failed without explicit `protocols`. Schemas are now lazily loaded and integrated flawlessly with `ajv-formats`.
- **Identity Collision Eviction**: Resolves the "Ghost Connection" bug. If continuous instances of the same `identity` rapidly reconnect, the server now actively traces and explicitly terminates older overlapping sockets to prevent split-brain routing states.
- **Offline Message Queues**: Integrated deep jitter (`backoffMin`/`backoffMax`) and exponential backoff retry flows directly into the internal asynchronous message buffering queue instead of dropping packets on link failure.
- **Unicast Sequence Assurance (`__seq`)**: Prevented Pub/Sub message race conditions by embedding monotonic sequence counters onto the Redis streams, empowering workers to safely detect and discard out-of-order `CALL` deliveries.
- **Graceful Shutdown Orchestration**: `server.close()` now safely flushes all Redis streams, unloads all presence trackers, and waits for pending handlers before terminating the HTTP server and internal listeners, preventing hanging processes during CI/CD rollouts.## 1.0.0
- **Router Enhancements**: Added modular router options with `createRouter` for flexible routing configurations.

### Patch Changes

- d7e7f08: fix: handleupgrade function did not upgrade the http server with socket
- Type mismatch in OCPPServer client event
- c2e1c7f: added packages rules, bumping version with chnages, uploading loading , fixed of potential linting fixes

This patch release encapsulates several major registry layout optimizations and extensive internal runtime bug fixes.

**🪲 Bug Fixes:**

- **Browser Client Logging Integration**: Re-oriented the \`BrowserOCPPClient\` logging instantiation step to utilize the internal isomorphic \`initLogger\` pipeline. This restores native type parity between the UI client and the Node server, enables cross-environment parsing of \`handler\` properties, and fixes a regression TypeScript syntax failure.
- **NOOP Safety**: Corrected anomalous \`undefined\` evaluation crashes when users configured \`logging: false\` by injecting a stable, un-invokable \`NOOP_LOGGER\` interceptor for clients opting out of standard observability protocols.
- **Timeout and Bad Message Catch Verification**: Patched missing catch resolutions across the internal timeout execution limits during server lifecycle monitoring.

**⚡ Feature Iterations & Crawling:**

- **Registry Discoverability**: Overhauled \`package.json\` configurations dynamically across the monorepo root and the core package workspace to dramatically scale the relevant \`keywords\` footprint targeting Next.js, CSMS platforms, charging components, and IoT protocols.
- **LLM Context Router Extractors**: Fully refactored Fumadocs indexing APIs (\`llms.txt\`, \`llms-full.txt\`) on the primary website router to abandon internal text processing in favor of direct, raw \`.mdx\` filesystem extractions. These APIs dynamically resolve all components extending across the \`docs\` and \`blog\` namespaces respectively, generating absolute URL targets ideal for direct scraping by LLM web parsers without UI contamination natively.
- **UI Enhancements**: Implemented the \`LLMCopyButton\` schema universally across the blog architectures matching the documentation structures, and removed \`clerk\` shadow injections from the base documentation layout Table of Contents (\`DocsPage\`).
- **CORS Support**: Implemented router configuration support for Cross-Origin Resource Sharing (CORS).
- **Performance Optimizations**: improved client session management, message handling, and connection statistics.
- **Bundle Size**: Optimized build artifacts to reduce overall bundle size.

### Minor Changes

- a2c0f3f: ### ✨ Features
    - **OCPPRouter Engine**: Introduced an Express-style `OCPPRouter` API to support modular connection routing based on URL patterns (`server.route()`, `server.use()`, `server.auth()`).
    - **Browser Middleware Parity**: Brought the internal `MiddlewareStack` outwards to the `BrowserOCPPClient`, giving `client.use()` full interceptor-like support natively in the browser.
    - **TypeScript Middleware Helpers**: Shipped typed utility functions `defineRpcMiddleware` for strict browser/node interceptors, `defineMiddleware` for node connections, and `defineAuth` / `combineAuth` for highly composable authentication logic.
    - **Structured Logging Configs**: Redesigned `LoggingConfig` interface using a clear `{ prettify, exchangeLog, level }` structure, standardizing real-time stream observability with `[IN]`, `[OUT]`, and `[RES]` log formatting.

        ### 🩹 Fixes & Additions

    - **Handshake API Normalization**: Standardized legacy `endpoint` configurations by officially transitioning them to Node-native `pathname` properties inside `HandshakeInfo` and constructor objects.
    - **Duplicate Handler Collisions**: Protected `client.handle()` RPC registration tables from silently overriding each other by throwing explicit runtime errors when identical handlers are accidentally attached.
    - **Global Server Fallbacks**: Modernized the core `OCPPServer` HTTP routing logic to cleanly enforce wildcard sub-routers, providing built-in unauthenticated catch-alls that terminate hanging connections.
    - **Logging Formatter Duplication**: Resolved manual format injection overhead inside the browser bundles by deferring payload formatting accurately to `createLoggingMiddleware()`.

- # Reliability, Middleware, and Type Safety

    ## 🚀 Features
    - **Redis Streams for Unicast**: Replaced Pub/Sub for node-to-node communication. This ensures **zero message loss** during temporary node restarts or network instability.
    - **Middleware System**: Added `client.use()` and server-side middleware for intercepting and modifying OCPP messages.
    - **Enhanced Logging**:
        - New `initLogger` with configurable options (`prettify`, `exchangeLog`).
        - Built-in logging middleware that traces all incoming/outgoing messages.
    - **Safe Calls**: Added `safeCall()` and `safeSendToClient()` methods for "fire-and-forget" operations that handle errors gracefully.
    - **Connection Upgrades**: Added `handshakeTimeoutMs` and `upgradeAborted` event to `OCPPServer` for better control over the WebSocket handshake pipeline.

        ## 📚 Documentation

    - Comprehensive updates to `README.md` and `apps/docs`.
    - New guides for **Middleware**, **Clustering (Redis Streams)**, **Logging**, and **Connection Upgrades**.
    - Added **Bun** and **Deno** integration examples.
