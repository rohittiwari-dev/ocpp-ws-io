/**
 * A route's handler types: their context has the connection. Apart from
 * `handlers.ts` because the connection is the server's class, which names
 * Node's types, and the browser entry's declarations use `handlers.ts`.
 */
import type { AllMethodNames } from "../generated/index.js";
import type { HandleArgs, HandlerContext } from "./handlers.js";
import type {
  AnyOCPPProtocol,
  KnownProtocol,
  OCPPProtocol,
  RequestOf,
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
      RequestOf<KnownProtocol<P>, M>,
      P,
      M,
      string | undefined
    >
  :
      | PerVersionRouterContext<KnownProtocol<P>, P, M>
      | UntypedProtocolRouterContext<Exclude<P, OCPPProtocol>, P, M>;
type UntypedProtocolRouterContext<
  U,
  P extends AnyOCPPProtocol,
  M extends string,
> = U extends string
  ? RouterHandlerContext<RequestOf<KnownProtocol<P>, M>, P, M, U>
  : never;
type PerVersionRouterContext<
  V,
  P extends AnyOCPPProtocol,
  M extends string,
> = V extends OCPPProtocol
  ? `${M}` extends AllMethodNames<V>
    ? RouterHandlerContext<RequestOf<V, M>, P, M, V>
    : never
  : never;
/** A route's wildcard handler: its context has the connection, typed for P. */
export type RouterWildcardHandler<P extends AnyOCPPProtocol = AnyOCPPProtocol> =
  (context: RouterHandlerContext<unknown, P>) => unknown | Promise<unknown>;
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
