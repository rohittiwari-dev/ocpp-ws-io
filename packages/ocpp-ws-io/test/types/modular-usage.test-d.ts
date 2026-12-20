import { expectTypeOf } from "vitest";
import { BrowserOCPPClient } from "../../src/browser/client.js";
import type {
  BrowserClientListener,
  HandlerOf as BrowserHandlerOf,
  OCPP16 as BrowserOCPP16,
} from "../../src/browser/index.js";
import { OCPPClient } from "../../src/client/client.js";
import { createRPCError } from "../../src/core/util.js";
import type {
  ClientListener,
  HandlerContextOf,
  HandlerOf,
  OCPP16,
  OCPP21,
  OCPP201,
  OCPPRequestType,
  RPCErrorCode,
  SendHandlerOf,
  ServerListener,
} from "../../src/index.js";
import {
  createPlugin,
  defineMiddleware,
  defineRpcMiddleware,
  NOREPLY,
} from "../../src/index.js";
import { createRouter, type OCPPRouter } from "../../src/server/router.js";
import { OCPPServer } from "../../src/server/server.js";
import type { OCPPServerClient } from "../../src/server/server-client.js";

/**
 * T17: code split into modules is typed by what the library exports, with no
 * casts and no types rebuilt by the user. Each block below is what a module
 * of its own holds (handlers/reset.ts, routes/charging.ts, ...); the last
 * block registers them, as an app's entry file does. Compiled by
 * `typecheck` (tsconfig.test.json); never run.
 */

// ── handlers/reset.ts: a handler for one version (TY1) ──────────────────────

const onReset: HandlerOf<"ocpp1.6", "Reset"> = ({ params, method, protocol }) => {
  expectTypeOf(params).toEqualTypeOf<OCPP16.ResetRequest>();
  expectTypeOf(method).toEqualTypeOf<"Reset">();
  expectTypeOf(protocol).toEqualTypeOf<"ocpp1.6">();
  return { status: "Accepted" };
};

// An async handler, and one that answers later with NOREPLY.
const onHeartbeat: HandlerOf<"ocpp1.6", "Heartbeat"> = async () => ({
  currentTime: new Date().toISOString(),
});
const onDataTransfer: HandlerOf<"ocpp1.6", "DataTransfer"> = () => NOREPLY;

// @ts-expect-error The response breaks the schema: "Maybe" is no status.
const badReset: HandlerOf<"ocpp1.6", "Reset"> = () => ({ status: "Maybe" });

// @ts-expect-error TransactionEvent is not a 1.6 action.
type NotA16Action = HandlerOf<"ocpp1.6", "TransactionEvent">;

// ── handlers/authorize.ts: logic shared by two versions (TY2) ───────────────

// The shared part takes the context of either version; `protocol` narrows it.
function idOf(ctx: HandlerContextOf<"ocpp1.6" | "ocpp2.0.1", "Authorize">) {
  if (ctx.protocol === "ocpp1.6") {
    expectTypeOf(ctx.params).toExtend<OCPP16.AuthorizeRequest>();
    expectTypeOf<OCPP16.AuthorizeRequest>().toExtend<typeof ctx.params>();
    return ctx.params.idTag;
  }
  expectTypeOf(ctx.params).toExtend<OCPP201.AuthorizeRequest>();
  expectTypeOf<OCPP201.AuthorizeRequest>().toExtend<typeof ctx.params>();
  return ctx.params.idToken.idToken;
}
expectTypeOf(idOf).returns.toEqualTypeOf<string>();

// Each version answers in its own shape, so each has its own handler.
const onAuthorize16: HandlerOf<"ocpp1.6", "Authorize"> = (ctx) => ({
  idTagInfo: { status: idOf(ctx) ? "Accepted" : "Invalid" },
});
const onAuthorize201: HandlerOf<"ocpp2.0.1", "Authorize"> = (ctx) => ({
  idTokenInfo: { status: idOf(ctx) ? "Accepted" : "Invalid" },
});

// ── handlers/stream.ts: an OCPP 2.1 SEND message ────────────────────────────

const onStream: SendHandlerOf<"ocpp2.1", "NotifyPeriodicEventStream"> = ({
  params,
  unconfirmed,
}) => {
  expectTypeOf(params).toEqualTypeOf<OCPP21.NotifyPeriodicEventStream>();
  expectTypeOf(unconfirmed).toEqualTypeOf<boolean | undefined>();
};

// ── types/charging.ts: the named types of each version (TY3) ────────────────

type Profile201 = OCPP201.ChargingProfileType;
expectTypeOf<Profile201["chargingProfileKind"]>().toEqualTypeOf<
  OCPP201.ChargingProfileKindEnumType
>();
// 1.6's nested objects carry the names OCPP 1.6 §7 gives them (TY10).
type Profile16 = OCPP16.ChargingProfile;
expectTypeOf<Profile16["stackLevel"]>().toEqualTypeOf<number>();
expectTypeOf<
  OCPP16.SetChargingProfileRequest["csChargingProfiles"]
>().toEqualTypeOf<Profile16>();
expectTypeOf<
  OCPP16.RemoteStartTransactionRequest["chargingProfile"]
>().toEqualTypeOf<Profile16 | undefined>();
expectTypeOf<
  Profile16["chargingSchedule"]
>().toEqualTypeOf<OCPP16.ChargingSchedule>();
expectTypeOf<
  OCPP16.ChargingSchedule["chargingSchedulePeriod"]
>().toEqualTypeOf<OCPP16.ChargingSchedulePeriod[]>();
expectTypeOf<
  OCPP16.AuthorizeResponse["idTagInfo"]
>().toEqualTypeOf<OCPP16.IdTagInfo>();
expectTypeOf<OCPP16.MeterValuesRequest["meterValue"]>().toEqualTypeOf<
  OCPP16.MeterValue[]
>();
expectTypeOf<
  OCPP16.StopTransactionRequest["transactionData"]
>().toEqualTypeOf<OCPP16.MeterValue[] | undefined>();
expectTypeOf<OCPP16.MeterValue["sampledValue"]>().toEqualTypeOf<
  OCPP16.SampledValue[]
>();
expectTypeOf<
  OCPP16.GetConfigurationResponse["configurationKey"]
>().toEqualTypeOf<OCPP16.KeyValue[] | undefined>();
expectTypeOf<
  OCPP16.SendLocalListRequest["localAuthorizationList"]
>().toEqualTypeOf<OCPP16.AuthorizationData[] | undefined>();
expectTypeOf<OCPP16.ResetRequest>().toEqualTypeOf<
  OCPPRequestType<"ocpp1.6", "Reset">
>();
// @ts-expect-error ChargingProfileType is a 2.0.1 / 2.1 name, not a 1.6 one.
type Not16 = OCPP16.ChargingProfileType;

// ── errors.ts: RPC error codes (TY4) ────────────────────────────────────────

expectTypeOf<"FormatViolation">().toExtend<RPCErrorCode>();
expectTypeOf<"FormationViolation">().toExtend<RPCErrorCode>();
expectTypeOf<"OccurenceConstraintViolation">().toExtend<RPCErrorCode>();
expectTypeOf<"OccurrenceConstraintViolation">().toExtend<RPCErrorCode>();
expectTypeOf<"FormatViolaton">().not.toExtend<RPCErrorCode>();
createRPCError("NotSupported", "Not on this charger");
// A code read from the wire is still accepted.
declare const wireCode: string;
createRPCError(wireCode);

// ── routes/charging.ts: a route typed for its protocols (TY5, TY8) ──────────
// A connection speaks the one version picked at the handshake from those the
// route accepts (RFC 6455 §4.2.2). config({ protocols }) sets that list and
// the types together, so a route is typed for exactly what it can negotiate.

const chargingRoutes = createRouter("/ocpp/:identity").config({
  protocols: ["ocpp1.6"],
});
chargingRoutes.handle("Reset", ({ params, client }) => {
  expectTypeOf(params).toEqualTypeOf<OCPP16.ResetRequest>();
  expectTypeOf(client).toEqualTypeOf<OCPPServerClient<"ocpp1.6">>();
  return { status: "Accepted" };
});
chargingRoutes.handle("ocpp1.6", "Heartbeat", onHeartbeat);
// @ts-expect-error TransactionEvent is not an action of a 1.6 route.
chargingRoutes.handle("TransactionEvent", () => ({}));
// An untyped router keeps every version, as before.
expectTypeOf(createRouter("/x")).toEqualTypeOf<OCPPRouter>();
// @ts-expect-error A type argument alone would type the handlers for 1.6 while the route still negotiates every version the server serves (TY8).
createRouter<"ocpp1.6">("/ocpp/:identity");

// A route for two versions, as the docs show it: each version's handler, chained.
const bothVersions = createRouter("/ocpp/:identity")
  .config({ protocols: ["ocpp1.6", "ocpp2.0.1"] })
  .handle("ocpp1.6", "Authorize", onAuthorize16)
  .handle("ocpp2.0.1", "Authorize", onAuthorize201);
const dualServer = new OCPPServer({ protocols: ["ocpp1.6", "ocpp2.0.1"] });
dualServer.attachRouters(bothVersions);
// A route for one version on a server for two: it negotiates only 1.6.
dualServer.attachRouters(
  createRouter("/v16/:identity").config({ protocols: ["ocpp1.6"] }),
);
dualServer.on("client", (c) => {
  expectTypeOf(c).toEqualTypeOf<OCPPServerClient<"ocpp1.6" | "ocpp2.0.1">>();
});

// ── listeners.ts: event listeners in their own module (TY6) ─────────────────

const onClient: ServerListener<"client", "ocpp1.6"> = (client) => {
  expectTypeOf(client).toEqualTypeOf<OCPPServerClient<"ocpp1.6">>();
};
const onClose: ClientListener<"close"> = ({ code, reason }) => {
  expectTypeOf(code).toEqualTypeOf<number>();
  expectTypeOf(reason).toEqualTypeOf<string>();
};

// ── index.ts: the entry file registers what the modules export ──────────────

const server = new OCPPServer({ protocols: ["ocpp1.6"] });
server.on("client", onClient);
server.attachRouters(chargingRoutes);

const client = new OCPPClient({
  identity: "CP1",
  endpoint: "wss://csms.example.com/ocpp",
  protocols: ["ocpp1.6", "ocpp2.0.1"],
});
client.handle("ocpp1.6", "Reset", onReset);
client.handle("ocpp1.6", "DataTransfer", onDataTransfer);
client.handle("ocpp1.6", "Authorize", onAuthorize16);
client.handle("ocpp2.0.1", "Authorize", onAuthorize201);
client.on("close", onClose);
// @ts-expect-error A 1.6 Reset handler does not answer 2.0.1's Reset.
client.handle("ocpp2.0.1", "Reset", onReset);

// Inline, a version-specific handler has the literal version and action. A
// handler registered without a version has the literal action, and its
// protocol is one of the client's protocols. It is not narrowed per version:
// a context per version there would make a typed server no longer assignable
// to a plain `OCPPServer`.
client.handle("ocpp2.0.1", "Authorize", ({ protocol, method, params }) => {
  expectTypeOf(protocol).toEqualTypeOf<"ocpp2.0.1">();
  expectTypeOf(method).toEqualTypeOf<"Authorize">();
  expectTypeOf(params).toEqualTypeOf<OCPP201.AuthorizeRequest>();
  return { idTokenInfo: { status: "Accepted" } };
});
client.handle("Heartbeat", ({ protocol, method }) => {
  expectTypeOf(protocol).toEqualTypeOf<"ocpp1.6" | "ocpp2.0.1">();
  expectTypeOf(method).toEqualTypeOf<"Heartbeat">();
  return { currentTime: new Date().toISOString() };
});
// @ts-expect-error This client may get a 2.0.1 Reset, which onReset cannot take.
client.handle("Reset", onReset);

// On a client or route for one version, a HandlerOf needs no version argument.
const client16 = new OCPPClient({
  identity: "CP16",
  endpoint: "wss://csms.example.com/ocpp",
  protocols: ["ocpp1.6"],
});
client16.handle("Reset", onReset);
client16.handle("Authorize", onAuthorize16);
createRouter("/cp16/:identity")
  .config({ protocols: ["ocpp1.6"] })
  .handle("Reset", onReset);

const client21 = new OCPPClient({
  identity: "CP2",
  endpoint: "wss://csms.example.com/ocpp",
  protocols: ["ocpp2.1"],
});
client21.handle("ocpp2.1", "NotifyPeriodicEventStream", onStream);

// A client whose protocols are only known at runtime cannot narrow by protocol.
declare const runtimeProtocols: string[];
const loose = new OCPPClient({
  identity: "CP3",
  endpoint: "wss://csms.example.com/ocpp",
  protocols: runtimeProtocols,
});
loose.handle("Heartbeat", (ctx) => {
  expectTypeOf(ctx.protocol).toEqualTypeOf<string | undefined>();
  return { currentTime: new Date().toISOString() };
});

// ── browser: the same helpers from the browser entry ────────────────────────

const onBrowserReset: BrowserHandlerOf<"ocpp1.6", "Reset"> = ({ params }) => {
  expectTypeOf(params).toEqualTypeOf<BrowserOCPP16.ResetRequest>();
  return { status: "Accepted" };
};
const browser = new BrowserOCPPClient({
  identity: "B1",
  endpoint: "wss://csms.example.com/ocpp",
  protocols: ["ocpp1.6"],
});
browser.handle("ocpp1.6", "Reset", onBrowserReset);

// Browser listeners (TY9). `open` and `error` carry the browser's plain
// Event, which holds no failure details (WHATWG WebSockets), so the Node
// client's listener types would promise what a browser never gives.
const onBrowserClose: BrowserClientListener<"close"> = ({ code, reason }) => {
  expectTypeOf(code).toEqualTypeOf<number>();
  expectTypeOf(reason).toEqualTypeOf<string>();
};
const onBrowserError: BrowserClientListener<"error"> = (err) => {
  expectTypeOf(err).toEqualTypeOf<Event | Error>();
  // @ts-expect-error A browser's error Event has no message.
  void err.message;
};
const onBrowserOpen: BrowserClientListener<"open"> = (event) => {
  expectTypeOf(event).toEqualTypeOf<Event>();
};
browser.on("close", onBrowserClose).on("error", onBrowserError);
browser.once("open", onBrowserOpen);
// @ts-expect-error The Node client's open listener expects an HTTP response.
browser.on("open", ((_: { response: unknown }) => {}) satisfies ClientListener<"open">);

// ── middleware.ts and plugins.ts: helpers that already existed ──────────────
// Sessions, the framework bindings and smart charge have their own type tests
// (sessions, framework-bindings, types-published/smart-charge).

const requireToken = defineMiddleware(async (ctx) => {
  expectTypeOf(ctx.handshake.identity).toEqualTypeOf<string>();
  await ctx.next();
});
const logCalls = defineRpcMiddleware(async (ctx, next) => {
  if (ctx.type === "incoming_call") void ctx.method;
  return next();
});
const audit = createPlugin<"ocpp1.6">({
  name: "audit",
  onConnection(client) {
    expectTypeOf(client).toEqualTypeOf<OCPPServerClient<"ocpp1.6">>();
  },
});
server.use(requireToken);
server.plugin(audit);
client.use(logCalls);

export { badReset, idOf };
export type { NotA16Action, Not16, Profile16 };
