import { expectTypeOf } from "vitest";
import {
  type ClientListener,
  createRouter,
  createRPCError,
  type HandlerContextOf,
  type HandlerOf,
  OCPPClient,
  type OCPP16,
  type OCPP201,
  OCPPServer,
  type OCPPServerClient,
  type RPCErrorCode,
  type SendHandlerOf,
  type ServerListener,
} from "ocpp-ws-io";

// T17's helpers as a consumer imports them from the built package. This
// fixture uses package exports, never source paths. Run after building.

const onReset: HandlerOf<"ocpp1.6", "Reset"> = ({ params, protocol }) => {
  expectTypeOf(params).toEqualTypeOf<OCPP16.ResetRequest>();
  expectTypeOf(protocol).toEqualTypeOf<"ocpp1.6">();
  return { status: "Accepted" };
};
const idOf = (ctx: HandlerContextOf<"ocpp1.6" | "ocpp2.0.1", "Authorize">) =>
  ctx.protocol === "ocpp1.6" ? ctx.params.idTag : ctx.params.idToken.idToken;
expectTypeOf(idOf).returns.toEqualTypeOf<string>();
const onStream: SendHandlerOf<"ocpp2.1", "NotifyPeriodicEventStream"> = () => {};
expectTypeOf<OCPP201.ChargingProfileType["stackLevel"]>().toEqualTypeOf<number>();
expectTypeOf<"FormationViolation">().toExtend<RPCErrorCode>();
createRPCError("NotSupported");

const routes = createRouter("/ocpp/:identity").config({
  protocols: ["ocpp1.6"],
});
routes.handle("ocpp1.6", "Reset", onReset);
const onClient: ServerListener<"client", "ocpp1.6"> = (client) => {
  expectTypeOf(client).toEqualTypeOf<OCPPServerClient<"ocpp1.6">>();
};
const onClose: ClientListener<"close"> = ({ code }) => {
  expectTypeOf(code).toEqualTypeOf<number>();
};

const server = new OCPPServer({ protocols: ["ocpp1.6"] });
server.attachRouters(routes);
server.on("client", onClient);
const client = new OCPPClient({
  identity: "CP1",
  endpoint: "wss://csms.example.com/ocpp",
  protocols: ["ocpp2.1"],
});
client.handle("ocpp2.1", "NotifyPeriodicEventStream", onStream);
client.on("close", onClose);

expectTypeOf<
  OCPP16.SetChargingProfileRequest["csChargingProfiles"]
>().toEqualTypeOf<OCPP16.ChargingProfile>();

// F5, F6: the result of broadcast/broadcastBatch and the trustProxy option
// are nameable from the root entry.
import type {
  BroadcastBatchResult,
  BroadcastResult,
  OCPPServer as PublishedServer,
  TrustProxy,
} from "ocpp-ws-io";

expectTypeOf<
  Awaited<ReturnType<PublishedServer["broadcastBatch"]>>
>().toEqualTypeOf<BroadcastBatchResult>();
expectTypeOf<
  Awaited<ReturnType<PublishedServer["broadcast"]>>
>().toEqualTypeOf<BroadcastResult>();
expectTypeOf<["10.0.0.0/8"]>().toMatchTypeOf<TrustProxy>();
