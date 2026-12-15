import { expectTypeOf } from "vitest";
import type {
  OCPP16,
  RouteHandlerOf,
  RouterHandlerContext,
} from "../../src/index.js";
import type { OCPPRouter } from "../../src/server/router.js";
import type { OCPPServerClient } from "../../src/server/server-client.js";

/**
 * BX1: a route handler that needs the connection, typed by name in a module
 * of its own. Compiled by `typecheck` (tsconfig.test.json); never run.
 */

type Csms = "ocpp1.6" | "ocpp2.0.1" | "ocpp2.1";
declare const csms: OCPPRouter<Csms>;
declare const only16: OCPPRouter<"ocpp1.6">;

// A 1.6 handler on a route for three versions: `client` is the route's.
const start16: RouteHandlerOf<"ocpp1.6", "StartTransaction", Csms> = ({
  params,
  client,
  protocol,
}) => {
  expectTypeOf(params).toEqualTypeOf<OCPP16.StartTransactionRequest>();
  expectTypeOf(client).toEqualTypeOf<OCPPServerClient<Csms>>();
  expectTypeOf(protocol).toEqualTypeOf<"ocpp1.6">();
  return { transactionId: 1, idTagInfo: { status: "Accepted" } };
};
csms.handle("ocpp1.6", "StartTransaction", start16);

// One version, one route: the route's protocols default to the version.
const boot16: RouteHandlerOf<"ocpp1.6", "BootNotification"> = ({ client }) => {
  expectTypeOf(client).toEqualTypeOf<OCPPServerClient<"ocpp1.6">>();
  return { status: "Accepted", currentTime: "", interval: 300 };
};
only16.handle("ocpp1.6", "BootNotification", boot16);
only16.handle("BootNotification", boot16);

// Every version of the route, registered without a version: checking
// `protocol` narrows `params`, as HandlerOf does.
const authorize: RouteHandlerOf<Csms, "Authorize"> = (ctx) => {
  expectTypeOf(ctx.client).toEqualTypeOf<OCPPServerClient<Csms>>();
  if (ctx.protocol === "ocpp1.6") {
    expectTypeOf(ctx.params).toEqualTypeOf<OCPP16.AuthorizeRequest>();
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

export { wrong };
