import { expectTypeOf } from "vitest";
import type {
  OCPP16,
  RouteHandlerOf,
  RouterHandlerContext,
} from "../../src/index.js";
import type { OCPPRouter } from "../../src/server/router.js";
import type {
  AnyOCPPServerClient,
  OCPPServerClient,
} from "../../src/server/server-client.js";

/**
 * BX1, BX12: a route handler that needs the connection, typed by name in a
 * module of its own. Compiled by `typecheck` (tsconfig.test.json); never run.
 *
 * OCPP-J negotiates one subprotocol per connection, and a handler registered
 * with a version runs only on connections of that version, so its `client`
 * is typed for that version, whatever the route's protocols.
 */

type Csms = "ocpp1.6" | "ocpp2.0.1" | "ocpp2.1";
declare const csms: OCPPRouter<Csms>;
declare const only16: OCPPRouter<"ocpp1.6">;
declare const untyped: OCPPRouter;
const HEARTBEAT_INTERVAL_S = 300;

// A 1.6 handler on a route for three versions: two type arguments.
const start16: RouteHandlerOf<"ocpp1.6", "StartTransaction"> = ({
  params,
  client,
  protocol,
}) => {
  expectTypeOf(params).toEqualTypeOf<OCPP16.StartTransactionRequest>();
  expectTypeOf(client).toEqualTypeOf<OCPPServerClient<"ocpp1.6">>();
  expectTypeOf(protocol).toEqualTypeOf<"ocpp1.6">();
  return { transactionId: 1, idTagInfo: { status: "Accepted" } };
};
csms.handle("ocpp1.6", "StartTransaction", start16);
untyped.handle("ocpp1.6", "StartTransaction", start16);

// @ts-expect-error the route's protocols are no longer a type argument
type WithRouteProtocols = RouteHandlerOf<"ocpp1.6", "BootNotification", Csms>;

// One version, one route.
const boot16: RouteHandlerOf<"ocpp1.6", "BootNotification"> = ({ client }) => {
  expectTypeOf(client).toEqualTypeOf<OCPPServerClient<"ocpp1.6">>();
  return { status: "Accepted", currentTime: "", interval: HEARTBEAT_INTERVAL_S };
};
only16.handle("ocpp1.6", "BootNotification", boot16);
only16.handle("BootNotification", boot16);
csms.handle("ocpp1.6", "BootNotification", boot16);

// Inline, registered with a version: the connection speaks that version.
csms.handle("ocpp1.6", "Heartbeat", ({ client }) => {
  expectTypeOf(client).toEqualTypeOf<OCPPServerClient<"ocpp1.6">>();
  // @ts-expect-error a 1.6 connection takes no 2.1 call
  void client.call("ocpp2.1", "Reset", { type: "Immediate" });
  void client.call("ocpp1.6", "Reset", { type: "Soft" });
  // Kept with the route's other connections.
  const asRoute: OCPPServerClient<Csms> = client;
  const asAny: OCPPServerClient = client;
  const asAnyServer: AnyOCPPServerClient = client;
  void asRoute;
  void asAny;
  void asAnyServer;
  return { currentTime: "" };
});
csms.handle("ocpp2.1", "NotifyPeriodicEventStream", ({ client }) => {
  expectTypeOf(client).toEqualTypeOf<OCPPServerClient<"ocpp2.1">>();
});

// A handler typed with the route's protocols still fits.
csms.handle(
  "ocpp1.6",
  "StopTransaction",
  (ctx: RouterHandlerContext<OCPP16.StopTransactionRequest, Csms>) => {
    void ctx.client.identity;
    return {};
  },
);

// Every version of the route, registered without a version: checking
// `protocol` narrows `params`, as HandlerOf does. The connection may speak
// any of them, so `client` is typed for all of them.
const authorize: RouteHandlerOf<Csms, "Authorize"> = (ctx) => {
  expectTypeOf(ctx.client).toEqualTypeOf<OCPPServerClient<Csms>>();
  if (ctx.protocol === "ocpp1.6") {
    expectTypeOf(ctx.params).toExtend<OCPP16.AuthorizeRequest>();
    expectTypeOf<OCPP16.AuthorizeRequest>().toExtend<typeof ctx.params>();
    return { idTagInfo: { status: "Accepted" } };
  }
  expectTypeOf(ctx.protocol).toEqualTypeOf<"ocpp2.0.1" | "ocpp2.1">();
  expectTypeOf(ctx.params.idToken.idToken).toEqualTypeOf<string>();
  return { idTokenInfo: { status: "Accepted" } };
};
csms.handle("Authorize", authorize);

// The answer is checked against the version's response.
// @ts-expect-error 1.6 StartTransaction answers with idTagInfo and transactionId
const wrong: RouteHandlerOf<"ocpp1.6", "StartTransaction"> = () => ({ status: "Accepted" });

// The context by name, for a function the handler calls.
const identityOf = (
  ctx: RouterHandlerContext<OCPP16.StopTransactionRequest, Csms>,
) => ctx.client.identity;
expectTypeOf(identityOf).returns.toEqualTypeOf<string>();

export type { WithRouteProtocols };
export { wrong };
