import type {
  IoRedisClient,
  NodeRedisCommands,
  RedisLikeClient,
  RedisPubSubDriver,
} from "ocpp-ws-io/adapters/redis";
import { RedisAdapter } from "ocpp-ws-io/adapters/redis";
import {
  type AnyOCPPRouter,
  type BatchCall,
  type BatchResult,
  createRouter,
  type EmptyObject,
  type LoggerLikeNotOptional,
  type OCPPClient,
  OCPPServer,
  type RelaxedServerOptions,
  type RequestOf,
  type ResponseOf,
  type SendRequestOf,
  type StreamEntry,
  type StrictModeMethod,
  type StrictServerOptions,
  type UncheckedName,
  type UntypedProtocol,
  type VersionActionName,
} from "ocpp-ws-io";
import type { SmartChargingEngine as Engine } from "ocpp-ws-io/smart-charge";
import type {
  HeapUsageOptions,
  IpMiddlewareOptions,
} from "ocpp-ws-io/logger";
import {
  type AmqpEvent,
  circuitBreakerPlugin,
  type KafkaEvent,
  type MqttEvent,
  messageDedupPlugin,
  type PluginLogger,
  type RedisPubSubEvent,
  sessionLogPlugin,
  type WebhookEvent,
} from "ocpp-ws-io/plugins";

// M3: every type a public signature uses can be imported by name.
export type Named = [
  AnyOCPPRouter,
  BatchCall<"ocpp1.6">,
  BatchResult<"ocpp1.6", BatchCall<"ocpp1.6">>,
  StrictModeMethod<"ocpp1.6">,
  LoggerLikeNotOptional,
  RequestOf<"ocpp1.6", "Heartbeat">,
  ResponseOf<"ocpp1.6", "Heartbeat">,
  SendRequestOf<"ocpp2.1", "NotifyPeriodicEventStream">,
  StrictServerOptions<"ocpp1.6">,
  RelaxedServerOptions<"ocpp1.6">,
  StreamEntry,
  RedisLikeClient,
  RedisPubSubDriver,
  AmqpEvent,
  KafkaEvent,
  MqttEvent,
  WebhookEvent,
  RedisPubSubEvent,
];

const server = new OCPPServer({ protocols: ["ocpp1.6"] });

// M4: plugins take the server's own logger, a pino-style logger and console.
interface PinoStyle {
  info(obj: object, msg?: string): void;
  info(msg: string): void;
  warn(obj: object, msg?: string): void;
  warn(msg: string): void;
  error(obj: object, msg?: string): void;
  error(msg: string): void;
}
declare const pino: PinoStyle;
declare const dedup: Parameters<typeof messageDedupPlugin>[0];
server.plugin(circuitBreakerPlugin({ logger: server.log }));
server.plugin(circuitBreakerPlugin({ logger: pino }));
server.plugin(messageDedupPlugin({ ...dedup, logger: console }));
server.plugin(sessionLogPlugin({ logger: server.log }));
export const pluginLogger: PluginLogger = server.log;
// @ts-expect-error the session log always calls info and warn
sessionLogPlugin({ logger: { error: () => {} } });

// M5: reconfigure checks strictModeMethods against the server's versions.
// @ts-expect-error TransactionEvent is not an OCPP 1.6 action
server.reconfigure({ strictModeMethods: ["TransactionEvent"] });
server.reconfigure({ strictModeMethods: ["BootNotification"] });

// M6: a library exports what these return, with no annotation.
export const serverLog = server.log;
export const route = createRouter("/ocpp/:identity").config({
  protocols: ["ocpp1.6"],
  strictModeMethods: ["BootNotification"],
});
export const batch = () =>
  server.sendBatch("CP1", [{ method: "Heartbeat", params: {} }]);
export function forward(...routers: AnyOCPPRouter[]) {
  return server.attachRouters(...routers);
}

// B4: a fieldless payload takes the user's own empty interface, nothing else.
interface MyStatusResponse {}
declare const cp: OCPPClient<"ocpp1.6">;
cp.handle("StatusNotification", async (): Promise<MyStatusResponse> => ({}));
cp.handle("MeterValues", (): Record<string, never> => ({}));
export const empty: EmptyObject = {};
// @ts-expect-error a number is not an empty object
export const notEmpty: EmptyObject = 5;
// @ts-expect-error a key the schema does not define
export const extraKey: EmptyObject = { status: "Accepted" };

// B6: each batch result is typed by its own call, empty params included.
export async function perCall() {
  const [config, reset] = await server.sendBatch("CP1", [
    { method: "GetConfiguration", params: {} },
    { method: "Reset", params: { type: "Hard" } },
  ]);
  const keys = config?.configurationKey;
  const status: "Accepted" | "Rejected" | undefined = reset?.status;
  // @ts-expect-error Reset's result has no configurationKey
  void reset?.configurationKey;
  return [keys, status] as const;
}

// voltlog-io 1.0.11: ocpp-ws-io/logger re-exports every middleware's options.
export const heap: HeapUsageOptions = { fieldName: "memory" };
export const ip: IpMiddlewareOptions = { headerKeys: undefined };

// WS-7: a wildcard handler's context.protocol is one of the client's protocols.
declare const only16: OCPPClient<"ocpp1.6">;
only16.handle((ctx) => {
  const version: "ocpp1.6" | undefined = ctx.protocol;
  void version;
  return {};
});
// @ts-expect-error a handler written for 2.0.1 connections
only16.handle((ctx: { protocol: "ocpp2.0.1" | undefined }) => ({ version: ctx.protocol }));

// SC-EV: every listener method of the engine takes only its events.
declare const sc: Engine;
// @ts-expect-error an event the engine never emits
sc.addListener("no-such-event", () => {});
// @ts-expect-error an event the engine never emits
sc.removeListener("no-such-event", () => {});

// OP1 (WS-2): a protocol without types takes its actions by name, as in
// ocpp-rpc. Typed versions keep their checks.
const openServer = new OCPPServer({ protocols: ["ocpp1.6", "vendor-x"] });
openServer.on("client", (c) => {
  void c.call("vendor-x", "VendorPing", { a: 1 });
  c.handle("vendor-x", "VendorPing", () => ({}));
  // @ts-expect-error "ocpp1.6" has types: a vendor action there needs unchecked()
  void c.call("ocpp1.6", "VendorPing", {});
  // @ts-expect-error a 1.6 action keeps exact params
  void c.call("BootNotification", { bogus: 1 });
});
const anyServer = new OCPPServer({ protocols: [] });
anyServer.on("client", (c) => {
  void c.call("VendorPing", {});
});
const untyped: UntypedProtocol<"ocpp1.6" | "vendor-x"> = "vendor-x";
// @ts-expect-error "ocpp1.6" has types
const typedVersion: UntypedProtocol<"ocpp1.6" | "vendor-x"> = "ocpp1.6";
const anyName: UncheckedName<"vendor-x"> = "VendorPing";
const vendorName: VersionActionName<"ocpp1.6" | "vendor-x", "vendor-x"> = "VendorPing";
void untyped;
void typedVersion;
void anyName;
void vendorName;

// RD1: RedisAdapter takes a client with the commands it sends.
declare const ioClient: IoRedisClient;
declare const nodeClient: NodeRedisCommands;
new RedisAdapter({ pubClient: ioClient, subClient: ioClient });
new RedisAdapter({ pubClient: nodeClient, subClient: nodeClient });
declare const pubSubOnly: Pick<RedisLikeClient, "publish" | "subscribe" | "unsubscribe">;
// @ts-expect-error the adapter also sends get, set, del, xadd and pipelines
new RedisAdapter({ pubClient: pubSubOnly, subClient: pubSubOnly });
