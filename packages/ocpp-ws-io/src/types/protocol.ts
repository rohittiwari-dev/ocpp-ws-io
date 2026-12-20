/** OCPP protocols, message frames and the types derived from the method maps. */
import type {
  AllMethodNames,
  OCPPMethodMap,
  OCPPProtocolKey,
  OCPPSendMethodMap,
  SendMethodNames,
} from "../generated/index.js";
import type { HandlerContext } from "./handlers.js";
import type { JsonObject } from "./json.js";

// ─── OCPP Protocol ───────────────────────────────────────────────

export type OCPPProtocol = OCPPProtocolKey;
export type AnyOCPPProtocol = OCPPProtocol | (string & {});
/**
 * The protocols among P that have types: the OCPP versions and any custom
 * protocol declared in `OCPPMethodMap`. A plain `string`, a protocol list only
 * known at runtime, stands for every one of them.
 */
export type KnownProtocol<P extends AnyOCPPProtocol> = string extends P
  ? OCPPProtocol
  : Extract<P, OCPPProtocol>;
/**
 * The protocols among P without types: listed names not in `OCPPMethodMap`,
 * such as `"vendor-x"` before `ocpp generate` adds its types. Their actions
 * are sent and handled by name, as ocpp-rpc takes them:
 * `call("vendor-x", "VendorPing", params)`. A plain `string` has none: it
 * stands for the typed versions.
 */
export type UntypedProtocol<P extends AnyOCPPProtocol> = string extends P
  ? never
  : Exclude<P, OCPPProtocol>;
/**
 * Any action name, with the OCPP actions suggested: an editor lists the names,
 * and a vendor action such as `"VendorPing"` fits too (OP2).
 * @internal
 */
export type HintedActionName = AllMethodNames<OCPPProtocol> | (string & {});
/**
 * The action names a version-named overload for unchecked actions takes on
 * version V of P: any name when V has no types (`call("vendor-x",
 * "VendorPing", params)`), with the OCPP actions suggested, otherwise
 * `unchecked("X")`.
 */
export type VersionActionName<
  P extends AnyOCPPProtocol,
  V extends AnyOCPPProtocol,
> = UncheckedAction | (V extends UntypedProtocol<P> ? HintedActionName : never);
/**
 * The action name the overloads for unchecked actions take without a
 * version. Any name when no protocol of P has types (only names such as
 * `"vendor-x"`, or `protocols: []`, which negotiates none), as in ocpp-rpc,
 * with the OCPP actions suggested. Otherwise `unchecked("X")`, so a misspelt
 * action of a typed version stays a type error.
 */
export type UncheckedName<P extends AnyOCPPProtocol> = [P] extends [never]
  ? HintedActionName
  : string extends P
    ? UncheckedAction
    : [Extract<P, OCPPProtocol>] extends [never]
      ? HintedActionName
      : UncheckedAction;
/**
 * The action names a handler takes by name, with the OCPP actions suggested,
 * where no protocol of P has types; none on a typed client, whose actions not
 * in the types need `unchecked()` (OP2).
 * @internal
 */
export type FreeActionName<P extends AnyOCPPProtocol> =
  UncheckedName<P> extends UncheckedAction ? never : HintedActionName;
/** The OCPP request of action M in every version, or never when M is not one. */
type OCPPRequestNamed<M> =
  M extends AllMethodNames<OCPPProtocol>
    ? AcrossVersions<RequestOf<OCPPProtocol, M>>
    : never;
/**
 * `ctx.params` of a handler registered by name where no protocol has types:
 * the OCPP request when M names an OCPP action, so an editor suggests its
 * fields, or any JSON object (OP2).
 * @internal
 */
export type UntypedRequest<M> = OCPPRequestNamed<M> | JsonObject;
/**
 * The params of a call by name where no protocol has types: the OCPP request
 * when M names an OCPP action, so an editor suggests its fields, or any
 * object, which is still accepted (OP2).
 * @internal
 */
export type UntypedParams<M> = OCPPRequestNamed<M> | object;
/**
 * `ctx.protocol` in a handler registered without a version, on a client or
 * route for P: one of P's protocols, or any string when P is untyped.
 * @internal
 */
export type ContextProtocol<P extends AnyOCPPProtocol> = string extends P
  ? string | undefined
  : P;
/**
 * T where TypeScript does not infer from: a list such as `strictMode` is then
 * checked against the configured protocols instead of adding to them.
 */
export type Configured<T> = NoInfer<T>;
/**
 * An action strict mode can be limited to (`strictModeMethods`): a CALL action
 * or SEND message of P's protocols (by default every declared one), or an
 * `unchecked()` name.
 */
export type StrictModeMethod<P extends AnyOCPPProtocol = AnyOCPPProtocol> =
  | AllMethodNames<KnownProtocol<P>>
  | SendMethodNames<KnownProtocol<P>>
  | UncheckedAction;
/**
 * The `strictModeMethods` a constructor or a route's `config()` takes: the
 * configured protocols' actions. Checked there rather than in the options
 * types a client or server keeps: TypeScript cannot tell that a protocol's
 * action names grow with the protocols, so options typed that way would stop
 * a typed client fitting a plain `OCPPClient`. `reconfigure()` takes any
 * declared action.
 */
export type StrictModeMethodsFor<P extends AnyOCPPProtocol> = {
  strictModeMethods?: readonly Configured<StrictModeMethod<P>>[] | undefined;
};
// ─── Connection State ────────────────────────────────────────────

export const ConnectionState = {
  CONNECTING: 0,
  OPEN: 1,
  CLOSING: 2,
  CLOSED: 3,
} as const;
export type ConnectionState =
  (typeof ConnectionState)[keyof typeof ConnectionState];
// ─── Security Profiles (OCPP Spec) ──────────────────────────────

export enum SecurityProfile {
  /** No security — plain WS, no auth (dev/testing only) */
  NONE = 0,
  /** Profile 1: Basic Auth over unsecured WS (ws://) — password-based */
  BASIC_AUTH = 1,
  /** Profile 2: TLS + Basic Auth (wss://) — server cert + password */
  TLS_BASIC_AUTH = 2,
  /** Profile 3: Mutual TLS (wss://) — client + server certificates */
  TLS_CLIENT_CERT = 3,
}
// ─── Message Types ───────────────────────────────────────────────

/**
 * RPC message type numbers. CALLRESULTERROR and SEND exist only in OCPP 2.1;
 * on older protocols they are unknown message types and are ignored.
 */
export const MessageType = {
  CALL: 2,
  CALLRESULT: 3,
  CALLERROR: 4,
  CALLRESULTERROR: 5,
  SEND: 6,
} as const;
export type MessageType = (typeof MessageType)[keyof typeof MessageType];
// ─── OCPP Message Tuples ─────────────────────────────────────────

export type OCPPCall<T = unknown> = [2, string, string, T];
export type OCPPCallResult<T = unknown> = [3, string, T];
export type OCPPCallError = [4, string, string, string, JsonObject];
/** OCPP 2.1: sent back when a received CALLRESULT could not be processed. */
export type OCPPCallResultError = [5, string, string, string, JsonObject];
/** OCPP 2.1: an unconfirmed message that is never answered. */
export type OCPPSend<T = unknown> = [6, string, string, T];
export type OCPPMessage<T = unknown> =
  | OCPPCall<T>
  | OCPPCallResult<T>
  | OCPPCallError
  | OCPPCallResultError
  | OCPPSend<T>;
// ─── Message IDs ─────────────────────────────────────────────────

/**
 * Creates the message ID of an outgoing CALL or SEND. The ID must differ from
 * every ID this side has used for the same charging station, across
 * reconnects too (OCPP-J §4.1.4, 2.0.1 errata 2023-12), and should be at most
 * 36 characters. A call rejects when it returns an empty or non-string value,
 * or an ID that a pending call already uses.
 */
export type MessageIdGenerator = () => string;
/**
 * Decides whether the message ID of an incoming CALL or SEND is acceptable.
 * Return `false` (or throw) to reject it: a CALL is then answered under
 * message ID `"-1"` with `RpcFrameworkError` (`GenericError` on OCPP 1.6),
 * a SEND is not answered, and both count as bad messages.
 */
export type MessageIdValidator = (messageId: string) => boolean;
// ─── Symbols ─────────────────────────────────────────────────────

export const NOREPLY: unique symbol = Symbol("NOREPLY");
// ─── Unchecked actions ───────────────────────────────────────────

declare const uncheckedAction: unique symbol;
/**
 * An action name the types do not check, from {@link unchecked}. Typed methods
 * take only the actions their protocols define; this is the explicit way to
 * use one they do not, such as an undeclared vendor action or a name passed
 * through from the wire.
 */
export type UncheckedAction = string & { readonly [uncheckedAction]: true };
// ─── Unique protocols ────────────────────────────────────────────

/** The type a protocol listed twice gets in its position: the error says why. */
type ListedTwice<H> = { readonly "Error: protocol listed more than once": H };
/**
 * A `protocols` list, checked for a protocol listed twice: the repeat gets
 * {@link ListedTwice}, so the error is on it. Constructors take
 * `L & UniqueProtocols<L>`, with L the list as a tuple. A list known only at
 * runtime (`string[]`) is not a tuple and passes; the constructor throws for
 * it instead.
 */
export type UniqueProtocols<
  L extends readonly unknown[],
  Seen = never,
> = L extends readonly [infer H, ...infer Rest]
  ? readonly [
      [H] extends [Seen] ? ListedTwice<H> : H,
      ...UniqueProtocols<Rest, Seen | H>,
    ]
  : L;
/**
 * Options whose `protocols` is also inferred as the tuple L, so a protocol
 * listed twice can be reported.
 */
export type WithUniqueProtocols<O, P extends AnyOCPPProtocol, L> = O & {
  protocols?:
    | (L &
        readonly P[] &
        (L extends readonly unknown[] ? UniqueProtocols<L> : unknown))
    | undefined;
};
// Payload types by indexed access. While TypeScript infers a call, the action
// is still open, and resolving the conditional OCPPRequestType and
// OCPPResponseType for an open action distributes over every action of every
// version: for three versions that exceeds the compiler's instantiation limit
// (TS2589) and loses literal types such as `status: "Accepted"`. An indexed
// access resolves without distributing. For a given action they are the same
// types. The action is looked up by its string value, so a string enum member
// (`Action.Reset`) finds the same entry as "Reset".

type MethodEntry<V extends keyof OCPPMethodMap, M> = OCPPMethodMap[V][`${M &
  string}` &
  keyof OCPPMethodMap[V]];
/** Response of action M in each of the versions V that defines it. */
export type ResponseOf<
  V extends keyof OCPPMethodMap,
  M,
> = V extends keyof OCPPMethodMap
  ? MethodEntry<V, M>["response" & keyof MethodEntry<V, M>]
  : never;
/** Request of action M in each of the versions V that defines it. */
export type RequestOf<
  V extends keyof OCPPMethodMap,
  M,
> = V extends keyof OCPPMethodMap
  ? MethodEntry<V, M>["request" & keyof MethodEntry<V, M>]
  : never;
/** Every named key of every member of U; index signatures add none. */
type KeysOfAll<U> = U extends object
  ? keyof U extends infer K
    ? K extends string
      ? string extends K
        ? never
        : K
      : never
    : never
  : never;
/**
 * T with the keys only other members of All have, as optional `never`. A
 * member that already has every key is returned unchanged.
 * @internal
 */
export type WithKeysOf<T, All> = T extends object
  ? [Exclude<KeysOfAll<All>, keyof T>] extends [never]
    ? T
    : T & NotInThisVersion<Exclude<KeysOfAll<All>, keyof T>>
  : T;
/**
 * Fields other OCPP versions define for this payload and this version never
 * has: optional `never`, so they read as `undefined`. Named so that an
 * editor's hover shows this name instead of every key (UX1a).
 * @internal
 */
export type NotInThisVersion<K extends string> = { [P in K]?: never };
/**
 * A payload that can be any of several versions' (UX1). An editor suggests
 * only the fields every member of a union has, and versions often share none
 * (BootNotification in 1.6 and 2.0.1), so `ctx.params.` listed nothing. Each
 * member here also has the others' fields as optional `never`: every field is
 * suggested, one from another version reads as `undefined`, and checking
 * `protocol` still narrows to the version's own type. One version's payload
 * is returned unchanged.
 * @internal
 */
export type AcrossVersions<U> = WithKeysOf<U, U>;
type SendEntry<
  V extends keyof OCPPSendMethodMap,
  M,
> = OCPPSendMethodMap[V][`${M & string}` & keyof OCPPSendMethodMap[V]];
/** Payload of SEND message M in each of the versions V that defines it. */
export type SendRequestOf<V, M> = V extends keyof OCPPSendMethodMap
  ? SendEntry<V, M>["request" & keyof SendEntry<V, M>]
  : never;
/**
 * Handler for an action the types do not check. A CALL is answered with the
 * object it returns, or not at all with `NOREPLY`.
 */
/**
 * The error codes of a CALLERROR (OCPP-J Table 7 in 1.6, §4.3 in 2.0.1 and
 * 2.1), with both spellings the specs use: 1.6's `FormationViolation` and
 * `OccurenceConstraintViolation`, 2.0.1 and 2.1's `FormatViolation` and
 * `OccurrenceConstraintViolation`. `RpcFrameworkError` and
 * `MessageTypeNotSupported` are 2.0.1 and 2.1 codes.
 */
export type RPCErrorCode =
  | "FormatViolation"
  | "FormationViolation"
  | "GenericError"
  | "InternalError"
  | "MessageTypeNotSupported"
  | "NotImplemented"
  | "NotSupported"
  | "OccurenceConstraintViolation"
  | "OccurrenceConstraintViolation"
  | "PropertyConstraintViolation"
  | "ProtocolError"
  | "RpcFrameworkError"
  | "SecurityError"
  | "TypeConstraintViolation";
export type UncheckedHandler<TContext = HandlerContext<JsonObject>> = (
  context: TContext,
) => object | typeof NOREPLY | Promise<object | typeof NOREPLY>;
