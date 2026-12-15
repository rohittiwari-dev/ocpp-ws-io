# ocpp-ws-io sample CSMS

A small charging station management system (CSMS) built with `ocpp-ws-io`, plus simulated chargers to drive it. Each file shows one feature and links to its docs page. Everything runs in one process, with no database or broker.

## Run it

From the repository root, install and build the packages the backend imports:

```bash
bun install
bun run build --filter=ocpp-ws-io --filter=ocpp-ws-board
```

Then, from `apps/backend`:

| Command             | What starts                                                                            |
| ------------------- | -------------------------------------------------------------------------------------- |
| `bun run demo`      | The CSMS and four simulated chargers (1.6, 2.0.1, 2.1, and one offering 2.0.1 and 1.6) |
| `bun run start`     | The CSMS only. Connect your own chargers                                               |
| `bun run dev`       | The CSMS, restarted on every file change                                               |
| `bun run stations`  | The simulated chargers only, against a CSMS already running                            |
| `bun run typecheck` | `tsc` over the whole backend                                                           |

Everything listens on one port, 3000 by default:

| URL                                                 | What it is                                                                                                                                                                  |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ws://localhost:3000/ocpp/<identity>?tenant=<name>` | OCPP for chargers. Identities must start with `CP-` (others get HTTP 404). Basic Auth (security profile 1) with the identity as username and `CHARGER_PASSWORD` as password |
| `http://localhost:3000/api/...`                     | The REST API below                                                                                                                                                          |
| `http://localhost:3000/board`                       | The ocpp-ws-board monitoring UI. Sign in with `BOARD_TOKEN`                                                                                                                 |
| `http://localhost:3000/health`, `/metrics`          | Health and Prometheus metrics, with `Authorization: Bearer <METRICS_TOKEN>`                                                                                                 |

## Settings

| Variable           | Default              | Effect                                                     |
| ------------------ | -------------------- | ---------------------------------------------------------- |
| `PORT`             | `3000`               | The one port for HTTP and WebSocket                        |
| `CHARGER_PASSWORD` | `demo-password`      | The password every charger must send                       |
| `METRICS_TOKEN`    | `demo-metrics-token` | The bearer token for `/health` and `/metrics`              |
| `BOARD_TOKEN`      | `demo-board-token`   | The token for the board                                    |
| `STATIONS`         | unset                | `1` starts the simulated chargers (`bun run demo` sets it) |

The defaults are for a laptop. Change all three secrets before the backend is reachable from a network.

## Try it by hand

With `bun run demo` running:

```bash
# Who is connected, over which version, for which tenant
curl localhost:3000/api/stations

# Server, metrics and smart charging state
curl localhost:3000/api/stats
curl localhost:3000/api/metrics
curl localhost:3000/api/transactions
curl localhost:3000/api/smart-charging
curl -H "Authorization: Bearer demo-metrics-token" localhost:3000/health

# Commands to one charger. The same command sends each version's own payload.
curl -X POST localhost:3000/api/stations/CP-16/reset -d '{"hard":false}'
curl -X POST localhost:3000/api/stations/CP-201/trigger -d '{"message":"Heartbeat"}'
curl -X POST localhost:3000/api/stations/CP-21/configuration -d '{"key":"HeartbeatInterval"}'
curl -X POST localhost:3000/api/stations/CP-16/availability -d '{"operative":false,"connectorId":1}'
curl -X POST localhost:3000/api/stations/CP-201/unlock -d '{"connectorId":1}'
curl -X POST localhost:3000/api/stations/CP-21/dataTransfer -d '{"data":"hello"}'

# A whole charging session: start, watch smart charging set a limit, stop
curl -X POST localhost:3000/api/stations/CP-201/remoteStart -d '{"idTag":"TAG-1"}'
curl localhost:3000/api/transactions
curl -X POST localhost:3000/api/stations/CP-201/remoteStop -d '{"transactionId":"<id from /api/transactions>"}'

# One TriggerMessage to every charger
curl -X POST localhost:3000/api/broadcast/heartbeat
```

The commands are `reset`, `trigger`, `remoteStart`, `remoteStop`, `unlock`, `availability`, `configuration` and `dataTransfer`. An unknown command answers 404 with the list. A charger's error stays in the server log; the reply says only that the command failed.

ID tags that start with `TAG-` are accepted, `BLOCKED` is blocked, and anything else is invalid.

## What each file shows

| Feature                                                                                                   | File                                                                           | Docs                                                                                                         |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Server options: protocols, strict mode, timeouts, rate limit, duplicate connections, health endpoint      | [src/csms/server.ts](src/csms/server.ts)                                       | [API reference](https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/api-reference#ocppserver)                  |
| One port for HTTP and OCPP (`listen` on an existing server)                                               | [src/index.ts](src/index.ts)                                                   | [Bun and Deno](https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/frameworks/bun-deno)                        |
| Basic Auth checked in constant time, with `defineAuth`; unknown identities refused with `isKnownIdentity` | [src/csms/auth.ts](src/csms/auth.ts), [src/csms/server.ts](src/csms/server.ts) | [Security](https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/security)                                       |
| Typed sessions through module augmentation                                                                | [src/csms/session.ts](src/csms/session.ts)                                     | [Sessions](https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/type-safety#sessions)                           |
| Connection and RPC middleware, the logging middleware                                                     | [src/csms/middleware.ts](src/csms/middleware.ts)                               | [Middleware](https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/middleware)                                   |
| Eight built-in plugins and one of your own (`createPlugin`)                                               | [src/csms/plugins.ts](src/csms/plugins.ts)                                     | [Plugins](https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/plugins#recommended-registration-order)          |
| A route with handlers per version (`HandlerOf`, `SendHandlerOf`, named enums)                             | [src/csms/handlers/](src/csms/handlers/)                                       | [Handlers](https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/type-safety#handlers)                           |
| One handler for every version, narrowed by `ctx.protocol`                                                 | [src/csms/handlers/shared.ts](src/csms/handlers/shared.ts)                     | [Type safety](https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/type-safety#types-follow-your-protocols)     |
| Typed calls to a charger, one payload per negotiated version                                              | [src/api/commands.ts](src/api/commands.ts)                                     | [call()](https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/api-reference#callprotocol-method-params-options) |
| Smart charging: engine, equal share, profile builders per version                                         | [src/csms/smart-charging.ts](src/csms/smart-charging.ts)                       | [Smart charge engine](https://ocpp-ws-io.rohittiwari.me/docs/smart-charge-engine)                            |
| The monitoring board in an existing HTTP server                                                           | [src/csms/board.ts](src/csms/board.ts)                                         | [Board integration](https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-board/integration)                        |
| Chargers: Basic Auth, offline queue, handlers for server calls, `forProtocol`                             | [src/stations/](src/stations/)                                                 | [Client options](https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/api-reference#clientoptions)              |

## Examples you can run alone

| Command                          | File                                                           | What it shows                                                                                                      |
| -------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `bun run example:single`         | [src/examples/single-usage.ts](src/examples/single-usage.ts)   | Every typed pattern in one file: handlers and calls for 1.6, 2.0.1 and 2.1, `NOREPLY`, SEND, duplicate connections |
| `bun run example:modular`        | [src/examples/modular-usage.ts](src/examples/modular-usage.ts) | The same patterns split the way a real codebase is: one module per version, typed standalone handlers              |
| `bun run example:routing <name>` | [src/examples/routing.ts](src/examples/routing.ts)             | Six routing patterns. Run it without a name for the list                                                           |
| `bun run example:clustering`     | [src/examples/clustering.ts](src/examples/clustering.ts)       | Two nodes sharing an adapter; node B calls a charger connected to node A                                           |
| `bun run example:proxy`          | [src/examples/proxy.ts](src/examples/proxy.ts)                 | A 1.6 charger talking to a 2.1-only CSMS through the protocol proxy                                                |

The examples listen on ports 4000 to 5000, so they run next to the demo.

## Not shown here

Features that need outside services are left out: the Redis adapter and the Kafka, MQTT, AMQP, webhook and OpenTelemetry plugins. The [clustering](https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/clustering) and [plugins](https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/plugins) pages cover them.
