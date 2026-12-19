/** Handlers and the argument forms of handle() and sendToClient(). */
import type { AllMethodNames, SendMethodNames } from "../generated/index.js";
import type { CallOptions } from "./calls.js";
import type { HandlerResult } from "./exact-keys.js";
import type { JsonObject } from "./json.js";
import type {
  AcrossVersions,
  AnyOCPPProtocol,
  KnownProtocol,
  OCPPProtocol,
  RequestOf,
  ResponseOf,
  SendRequestOf,
  WithKeysOf,
} from "./protocol.js";

// ─── Handler Types ───────────────────────────────────────────────

/**
 * What a handler gets. M and V are the action and the version when they are
 * known: a typed `handle()` call and {@link HandlerOf} set them, so `method`
 * and `protocol` are literals there.
 */
export interface HandlerContext<
  T = unknown,
  M extends string = string,
  V extends string | undefined = string | undefined,
> {
  /** Unique message ID */
  messageId: string;
  /** OCPP method name (e.g. "BootNotification") */
  method: M;
  /** Active OCPP protocol version (e.g. "ocpp1.6") */
  protocol: V;
  /** Request parameters */
  params: T;
  /**
   * Aborts when the answer can no longer be delivered: the connection closed
   * before the handler settled (reason: an `Error`, `Connection closed
   * (code: reason)`), or the handler ran past `handlerTimeoutMs` (reason: a
   * `TimeoutError`). Pass it on to `fetch()` or a database driver, or check
   * `signal.aborted` before a side effect. It does not stop the handler.
   */
  signal: AbortSignal;
  /**
   * True for an OCPP 2.1 SEND message. Nothing is sent back for it: the
   * handler's return value is ignored and a thrown error is only logged.
   */
  unconfirmed?: boolean;
}
export type CallHandler<TParams = unknown, TResult = unknown> = (
  context: HandlerContext<TParams>,
) => TResult | Promise<TResult>;
/**
 * The context of the handler for action M on version V. For several versions
 * it is one context per version that defines M, so checking `protocol`
 * narrows `params`.
 */
export type HandlerContextOf<
  V extends OCPPProtocol,
  M extends string,
> = HandlerContextIn<V, M, RequestOf<V, M>>;
type HandlerContextIn<V, M extends string, All> = V extends OCPPProtocol
  ? M extends AllMethodNames<V>
    ? HandlerContext<WithKeysOf<RequestOf<V, M>, All>, M, V>
    : never
  : never;
/**
 * The context of a handler registered without a version on a client or route
 * for P: one context per version of P that defines M, so checking
 * `protocol` narrows `params`. A protocol of P that has no types keeps the
 * requests of all of P's versions; a protocol list known only at runtime gives
 * one context with `protocol: string | undefined`. Each `params` also has
 * the fields only the other versions have, as optional `never`, so an
 * editor suggests them all (UX1).
 * @internal
 */
export type AnyVersionContext<
  P extends AnyOCPPProtocol,
  M extends string,
> = string extends P
  ? HandlerContext<
      AcrossVersions<RequestOf<KnownProtocol<P>, M>>,
      M,
      string | undefined
    >
  :
      | PerVersionContext<KnownProtocol<P>, M, RequestOf<KnownProtocol<P>, M>>
      | UntypedProtocolContext<Exclude<P, OCPPProtocol>, P, M>;
type UntypedProtocolContext<
  U,
  P extends AnyOCPPProtocol,
  M extends string,
> = U extends string
  ? HandlerContext<AcrossVersions<RequestOf<KnownProtocol<P>, M>>, M, U>
  : never;
type PerVersionContext<V, M extends string, All> = V extends OCPPProtocol
  ? `${M}` extends AllMethodNames<V>
    ? HandlerContext<WithKeysOf<RequestOf<V, M>, All>, M, V>
    : never
  : never;
/**
 * A handler for action M on version V, written apart from its `handle()`
 * call: `const onReset: HandlerOf<"ocpp1.6", "Reset"> = ({ params }) => ...`.
 * Its answer is checked against V's response, and it may return NOREPLY.
 * Register it with `handle(method, handler)` on a client or route for V
 * alone, or with `handle(V, method, handler)` where several versions are
 * served.
 */
export type HandlerOf<V extends OCPPProtocol, M extends AllMethodNames<V>> = (
  context: HandlerContextOf<V, M>,
) => HandlerResult<ResponseOf<V, M>>;
/**
 * A handler for SEND message M on version V, such as OCPP 2.1's
 * `NotifyPeriodicEventStream`. Nothing is sent back.
 */
export type SendHandlerOf<
  V extends OCPPProtocol,
  M extends SendMethodNames<V>,
> = (
  context: HandlerContext<SendRequestOf<V, M>, M, V>,
) => void | Promise<void>;
/**
 * A handler for every action without one of its own. It gets the payload as
 * a JSON object and answers with an object, sent as JSON. `undefined` or
 * `null` is sent as `{}`; `NOREPLY` sends nothing. `context.protocol` is
 * one of the connection's protocols P.
 */
export type WildcardHandler<P extends AnyOCPPProtocol = AnyOCPPProtocol> = {
  // A method, so a handler for the client's protocols P can be kept where a
  // handler for any protocol is (strictFunctionTypes leaves methods
  // bivariant). One for protocols the client does not use is still refused.
  handler(
    context: HandlerContext<JsonObject, string, P | undefined>,
    // biome-ignore lint/suspicious/noConfusingVoidType: a declared handler that returns nothing is typed void
  ): HandlerResult<object | null | undefined | void>;
}["handler"];
/**
 * `handle()`'s arguments as its implementation reads them, whichever overload
 * was called: a wildcard handler, an action and its handler, or a version, an
 * action and its handler. The handler types are a client's by default, or a
 * route's. An action's handler is typed for that action's params, so here
 * it takes `never`: any of them fits, and none can be called with params
 * TypeScript has not checked. Its whole context is `never`: a typed
 * overload's context depends on its action and version, which no other type
 * can be checked against before they are known.
 * @internal
 */
export type HandleArgs<
  TWildcard = WildcardHandler,
  THandler = (context: never) => unknown,
> =
  | [handler: TWildcard]
  | [method: string, handler: THandler]
  | [version: string, method: string, handler: THandler];
/**
 * A client's `handle()` by its implementation's arguments, for code that
 * passes `handle()` arguments on: a route, to each of its connections.
 * @internal
 */
export interface HandlesByArgs {
  handle(...args: HandleArgs): void;
}
/** `sendToClient()`'s arguments naming an action. @internal */
export type PlainSendArgs = [
  identity: string,
  method: string,
  params?: object | undefined,
  options?: CallOptions | undefined,
];
/** `sendToClient()`'s arguments naming a version and then an action. @internal */
export type VersionNamedSendArgs = [
  identity: string,
  version: string,
  method: string,
  params?: object | undefined,
  options?: CallOptions | undefined,
];
/**
 * `sendToClient()`'s arguments as its implementation reads them, whichever
 * overload was called.
 * @internal
 */
export type SendToClientArgs = PlainSendArgs | VersionNamedSendArgs;
/**
 * A server's `sendToClient()` and `safeSendToClient()` by their
 * implementation's arguments, for a framework binding that passes its own on.
 * @internal
 */
export interface SendsToClientByArgs {
  sendToClient(...args: SendToClientArgs): Promise<unknown>;
  safeSendToClient(...args: SendToClientArgs): Promise<unknown>;
}
