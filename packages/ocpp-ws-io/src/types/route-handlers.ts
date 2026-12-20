/**
 * A route's handler types: their context has the connection. Apart from
 * `handlers.ts` because the connection is the server's class, which names
 * Node's types, and the browser entry's declarations use `handlers.ts`.
 */
import type { AllMethodNames } from "../generated/index.js";
import type { HandlerResult } from "./exact-keys.js";
import type { HandleArgs, HandlerContext } from "./handlers.js";
import type { JsonObject } from "./json.js";
import type {
  AcrossVersions,
  AnyOCPPProtocol,
  KnownProtocol,
  OCPPProtocol,
  RequestOf,
  ResponseOf,
  WithKeysOf,
} from "./protocol.js";

export interface RouterHandlerContext<
  T = unknown,
  P extends AnyOCPPProtocol = AnyOCPPProtocol,
  M extends string = string,
  V extends string | undefined = string | undefined,
> extends HandlerContext<T, M, V> {
  /** The specific server client that issued the message. */
  client: import("../server/server-client.js").OCPPServerClient<P>;
}
/**
 * The context of a route handler registered without a version. It is
 * AnyVersionContext with the connection.
 * @internal
 */
export type RouterAnyVersionContext<
  P extends AnyOCPPProtocol,
  M extends string,
> = string extends P
  ? RouterHandlerContext<
      AcrossVersions<RequestOf<KnownProtocol<P>, M>>,
      P,
      M,
      string | undefined
    >
  :
      | PerVersionRouterContext<
          KnownProtocol<P>,
          P,
          M,
          RequestOf<KnownProtocol<P>, M>
        >
      | UntypedProtocolRouterContext<Exclude<P, OCPPProtocol>, P, M>;
type UntypedProtocolRouterContext<
  U,
  P extends AnyOCPPProtocol,
  M extends string,
> = U extends string
  ? RouterHandlerContext<
      AcrossVersions<RequestOf<KnownProtocol<P>, M>>,
      P,
      M,
      U
    >
  : never;
type PerVersionRouterContext<
  V,
  P extends AnyOCPPProtocol,
  M extends string,
  All,
> = V extends OCPPProtocol
  ? `${M}` extends AllMethodNames<V>
    ? RouterHandlerContext<WithKeysOf<RequestOf<V, M>, All>, P, M, V>
    : never
  : never;
/**
 * A route handler for action M on version V: HandlerOf with the connection.
 * `client` is typed for V. OCPP-J negotiates one subprotocol per connection,
 * and a handler registered with a version runs only on connections of that
 * version, so it fits a route for any protocols that include V:
 * `route.handle("ocpp1.6", "StartTransaction", handler)`. With several
 * versions as V, it registers without a version on a route for those
 * versions; checking `protocol` narrows `params`, and `client` is typed
 * for all of them.
 */
export type RouteHandlerOf<
  V extends OCPPProtocol,
  M extends AllMethodNames<V>,
> = (
  context: PerVersionRouterContext<V, V, M, RequestOf<V, M>>,
) => HandlerResult<ResponseOf<V, M>>;
/**
 * A route's wildcard handler: its context has the connection, typed for P.
 * It answers as a client's wildcard handler does (`WildcardHandler`).
 */
export type RouterWildcardHandler<P extends AnyOCPPProtocol = AnyOCPPProtocol> =
  (
    context: RouterHandlerContext<JsonObject, P>,
    // biome-ignore lint/suspicious/noConfusingVoidType: a declared handler that returns nothing is typed void
  ) => HandlerResult<object | null | undefined | void>;
/**
 * A route's `handle()` arguments: its handlers' contexts have the connection.
 * An action's handler takes `never` params, as in HandleArgs.
 * @internal
 */
export type RouteHandleArgs<P extends AnyOCPPProtocol> = HandleArgs<
  RouterWildcardHandler<P>,
  (context: never) => unknown
>;
/**
 * A route's `handle()` by its implementation's arguments, for code that
 * registers handlers named only at runtime: the NestJS explorer, from its
 * decorators' metadata.
 * @internal
 */
export interface RoutesByArgs {
  handle(...args: RouteHandleArgs<AnyOCPPProtocol>): unknown;
}
