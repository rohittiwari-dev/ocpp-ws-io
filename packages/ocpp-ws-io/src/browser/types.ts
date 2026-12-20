/// <reference lib="dom" />

import type {
  AllMethodNames as _AllMethodNames,
  OCPPRequestType as _OCPPRequestType,
  OCPPResponseType as _OCPPResponseType,
  OCPPSendRequestType as _OCPPSendRequestType,
  SendMethodNames as _SendMethodNames,
} from "../generated/index.js";
import type {
  CallOptions as _CallOptions,
  CloseOptions as _CloseOptions,
  NoReplyCallOptions as _NoReplyCallOptions,
} from "../types/calls.js";
import type {
  AnyVersionContext as _AnyVersionContext,
  CallHandler as _CallHandler,
  HandlerContext as _HandlerContext,
  HandlerContextOf as _HandlerContextOf,
  HandlerOf as _HandlerOf,
  SendHandlerOf as _SendHandlerOf,
  WildcardHandler as _WildcardHandler,
} from "../types/handlers.js";
import type {
  EmptyObject as _EmptyObject,
  JsonObject as _JsonObject,
} from "../types/json.js";
import type {
  LogEntry as _LogEntry,
  LoggerLike as _LoggerLike,
  LoggerLikeNotOptional as _LoggerLikeNotOptional,
  LoggingConfig as _LoggingConfig,
} from "../types/logger.js";
import type { WireCall as _WireCall } from "../types/middleware.js";
/**
 * Browser-compatible types for ocpp-ws-io/browser.
 *
 * Re-exports shared OCPP types from the main package and defines
 * browser-specific options and event types.
 */
import type {
  AnyOCPPProtocol as _AnyOCPPProtocol,
  ContextProtocol as _ContextProtocol,
  KnownProtocol as _KnownProtocol,
  MessageIdGenerator as _MessageIdGenerator,
  MessageIdValidator as _MessageIdValidator,
  OCPPCall as _OCPPCall,
  OCPPCallError as _OCPPCallError,
  OCPPCallResult as _OCPPCallResult,
  OCPPCallResultError as _OCPPCallResultError,
  OCPPMessage as _OCPPMessage,
  OCPPProtocol as _OCPPProtocol,
  OCPPSend as _OCPPSend,
  RPCErrorCode as _RPCErrorCode,
  UncheckedAction as _UncheckedAction,
  UncheckedHandler as _UncheckedHandler,
} from "../types/protocol.js";

// Re-export shared types
export type OCPPProtocol = _OCPPProtocol;
export type AnyOCPPProtocol = _AnyOCPPProtocol;
export type KnownProtocol<P extends AnyOCPPProtocol> = _KnownProtocol<P>;
/** @internal */
export type ContextProtocol<P extends AnyOCPPProtocol> = _ContextProtocol<P>;
export type OCPPCall<T = unknown> = _OCPPCall<T>;
export type OCPPCallResult<T = unknown> = _OCPPCallResult<T>;
export type OCPPCallError = _OCPPCallError;
export type OCPPCallResultError = _OCPPCallResultError;
export type OCPPSend<T = unknown> = _OCPPSend<T>;
export type OCPPMessage<T = unknown> = _OCPPMessage<T>;
export type HandlerContext<
  T = unknown,
  M extends string = string,
  V extends string | undefined = string | undefined,
> = _HandlerContext<T, M, V>;
export type CallHandler<TParams = unknown, TResult = unknown> = _CallHandler<
  TParams,
  TResult
>;
export type WildcardHandler = _WildcardHandler;
export type JsonObject = _JsonObject;
/** The payload of a message whose schema has no fields. */
export type EmptyObject = _EmptyObject;
/** @internal */
export type AnyVersionContext<
  P extends AnyOCPPProtocol,
  M extends string,
> = _AnyVersionContext<P, M>;
export type HandlerContextOf<
  V extends OCPPProtocol,
  M extends string,
> = _HandlerContextOf<V, M>;
export type HandlerOf<
  V extends OCPPProtocol,
  M extends AllMethodNames<V>,
> = _HandlerOf<V, M>;
export type SendHandlerOf<
  V extends OCPPProtocol,
  M extends SendMethodNames<V>,
> = _SendHandlerOf<V, M>;
export type RPCErrorCode = _RPCErrorCode;
export type UncheckedAction = _UncheckedAction;
export type UncheckedHandler<TContext = HandlerContext<JsonObject>> =
  _UncheckedHandler<TContext>;
export type WireCall = _WireCall;
export type CallOptions = _CallOptions;
export type NoReplyCallOptions = _NoReplyCallOptions;
export type CloseOptions = _CloseOptions;
export type MessageIdGenerator = _MessageIdGenerator;
export type MessageIdValidator = _MessageIdValidator;
export type LoggerLike = _LoggerLike;
export type LoggerLikeNotOptional = _LoggerLikeNotOptional;
export type LogEntry = _LogEntry;
export type LoggingConfig = _LoggingConfig;
export type AllMethodNames<V extends OCPPProtocol> = _AllMethodNames<V>;
export type OCPPRequestType<
  V extends OCPPProtocol,
  M extends AllMethodNames<V>,
> = _OCPPRequestType<V, M>;
export type OCPPResponseType<
  V extends OCPPProtocol,
  M extends AllMethodNames<V>,
> = _OCPPResponseType<V, M>;
// Any protocol name, as in the generated types: a custom protocol without
// SEND messages has none.
export type SendMethodNames<V extends string> = _SendMethodNames<V>;
export type OCPPSendRequestType<
  V extends string,
  M extends string,
> = _OCPPSendRequestType<V, M>;

// Re-export value types from the main package (these are browser-safe constants)
export { ConnectionState, MessageType, NOREPLY } from "../types/protocol.js";

// ─── Browser Client Options ─────────────────────────────────────

/**
 * Browser client options. P is the protocols the client may negotiate,
 * inferred from `protocols`; the bare type takes any protocol name.
 */
export interface BrowserClientOptions<
  P extends AnyOCPPProtocol = AnyOCPPProtocol,
> {
  /** Unique identity for this client (charging station ID) */
  identity: string;
  /** WebSocket endpoint URL (ws:// or wss://) */
  endpoint: string;
  /** OCPP subprotocols to negotiate */
  protocols?: readonly P[] | undefined;
  /**
   * Query parameters for the connection URL, as an object or a query string
   * (`"a=1&b=2"`, a leading `?` is optional). Added after any query the
   * endpoint already has; the identity stays the last path segment.
   */
  query?: Record<string, string> | string | undefined;
  /** Enable automatic reconnection (default: true) */
  reconnect?: boolean | undefined;
  /** Maximum reconnection attempts (default: Infinity) */
  maxReconnects?: number | undefined;
  /**
   * Reconnect back-off before the first attempt, in ms (default: 1000). It
   * doubles after every failed attempt, up to `backoffMax`, and every wait
   * gets a new random addition of up to 25%, so it never drops below this.
   */
  backoffMin?: number | undefined;
  /**
   * Where the doubling back-off stops growing, in ms (default: 30000). The
   * random addition of up to 25% still applies on top of it.
   */
  backoffMax?: number | undefined;
  /**
   * How long (ms) a connection must stay up before a later drop starts a new
   * reconnect count (default: 10000). A connection the CSMS closes sooner,
   * such as an eviction, counts toward `maxReconnects` and keeps the
   * back-off growing.
   */
  stableConnectionMs?: number | undefined;
  /** Call timeout in ms (default: 30000) */
  callTimeoutMs?: number | undefined;
  /**
   * How long (ms) a handler may take to answer an incoming call. Past it, the
   * call is answered `InternalError` with the code's standard text, the
   * handler's `signal` aborts with a `TimeoutError`, and the error is logged.
   * What the handler returns later is dropped. `0` turns it off. (default: 0)
   */
  handlerTimeoutMs?: number | undefined;
  /**
   * Outbound calls in flight at once (default: 1). Calls still waiting
   * their turn are rejected when the connection drops or closes.
   */
  callConcurrency?: number | undefined;
  /**
   * Hold calls made while the connection is not open (before `connect()`,
   * or while reconnecting) and send them, in order, once it opens. `close()`
   * and giving up on reconnecting reject what is still held. (default: false)
   */
  offlineQueue?: boolean | undefined;
  /**
   * The most calls `offlineQueue` holds. Past it, the oldest is dropped and
   * its promise rejected. (default: 100)
   */
  offlineQueueMaxSize?: number | undefined;
  /**
   * Creates the message ID of each outgoing CALL and SEND. A per-call
   * `idempotencyKey` still wins; without this, a random UUID is used.
   */
  idGenerator?: MessageIdGenerator | undefined;
  /**
   * Checks the message ID of each incoming CALL and SEND. The browser client
   * has no strict mode, so without this any string is accepted.
   */
  idValidator?: MessageIdValidator | undefined;
  /**
   * Bad messages in a row before closing with code 4002 (default: 50). A
   * valid message resets the count.
   * @see Node `ClientOptions.maxBadMessages` for full documentation.
   */
  maxBadMessages?: number | undefined;
  /**
   * Counting window in ms for a run of bad messages (default: undefined = no time limit).
   * @see Node `ClientOptions.badMessageWindowMs` for full documentation.
   */
  badMessageWindowMs?: number | undefined;
  /** Include error details in responses (default: false) */
  respondWithDetailedErrors?: boolean | undefined;
  /**
   * Logging configuration.
   * - `undefined` / not set → uses `console` as default logger
   * - `false` → logging disabled entirely
   * - `LoggingConfig` → custom configuration (use `handler` for custom logger)
   */
  logging?: LoggingConfig | false | undefined;
}

// ─── Browser Client Events ──────────────────────────────────────

/** The events `BrowserOCPPClient` emits. Any other event name is a type error. */
export interface BrowserClientEvents {
  open: [Event];
  close: [{ code: number; reason: string }];
  /**
   * `close()` has started, before it waits for pending calls: no reconnect
   * follows, and `close` fires once the socket has closed. A close the peer
   * starts gives `disconnect` instead.
   */
  closing: [];
  disconnect: [{ code: number; reason: string }];
  error: [Event | Error];
  connecting: [{ url: string }];
  reconnect: [{ attempt: number; delay: number }];
  message: [OCPPMessage];
  call: [OCPPCall];
  callResult: [OCPPCallResult];
  callError: [OCPPCallError];
  /** OCPP 2.1: the peer could not process a CALLRESULT this side sent. */
  callResultError: [OCPPCallResultError];
  badMessage: [{ message: string; error: Error }];
}

/**
 * A listener for browser client event E, written apart from its `on()` call:
 * `const onClose: BrowserClientListener<"close"> = ({ code }) => ...`. `open`
 * and `error` carry the browser's plain `Event`, which holds no failure
 * details (WHATWG WebSockets).
 */
export type BrowserClientListener<E extends keyof BrowserClientEvents> = (
  ...args: BrowserClientEvents[E]
) => void;
