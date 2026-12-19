/**
 * The library's public types, one file per subject. This file re-exports
 * exactly the names that are public; a helper shared between two of the
 * files stays internal.
 */

export type { MiddlewareFunction, MiddlewareNext } from "../core/middleware.js";
export type {
  AllMethodNames,
  OCPPMethodMap,
  OCPPProtocolKey,
  OCPPRequestType,
  OCPPResponseType,
  OCPPSendMethodMap,
  OCPPSendRequestType,
  SendMethodNames,
} from "../generated/index.js";
export type { EventAdapterInterface } from "./adapter.js";
export type {
  AuthAccept,
  AuthCallback,
  AuthContext,
  AuthRoute,
  BaseConnectionContext,
  ConnectionContext,
  ConnectionMiddleware,
  RoutePattern,
} from "./auth.js";
export type {
  CallOptions,
  CloseOptions,
  DisconnectClientOptions,
  NoReplyCallOptions,
} from "./calls.js";
export type { ClientOptions } from "./client.js";
export type { ConnectionOf } from "./connection.js";
export type {
  BroadcastBatchResult,
  BroadcastResult,
  ClientEvents,
  ClientListener,
  MessageDirection,
  MessageEventContext,
  MessageEventPayload,
  SecurityEvent,
  ServerEvents,
  ServerListener,
  StrictValidationFailure,
  TypedEventEmitter,
} from "./events.js";
export type {
  BatchCall,
  BatchExactKeys,
  BatchResult,
  BatchResults,
  CheckedAction,
  CheckedHandler,
  ExactKeys,
  HandlerResult,
  HandlerReturn,
} from "./exact-keys.js";
export type {
  AnyVersionContext,
  CallHandler,
  HandleArgs,
  HandlerContext,
  HandlerContextOf,
  HandlerOf,
  HandlesByArgs,
  PlainSendArgs,
  SendHandlerOf,
  SendsToClientByArgs,
  SendToClientArgs,
  VersionNamedSendArgs,
  WildcardHandler,
} from "./handlers.js";
export type {
  DuplicateConnectionPolicy,
  HandshakeInfo,
  IdentityLookup,
} from "./handshake.js";
export type { EmptyObject, JsonObject, JsonValue } from "./json.js";
export type {
  LogDetail,
  LogEntry,
  LoggerLike,
  LoggerLikeNotOptional,
  LoggingConfig,
  PluginLogger,
} from "./logger.js";
export type {
  MiddlewareContext,
  RpcMiddleware,
  WireCall,
} from "./middleware.js";
export type {
  OCPPPlugin,
  PluginHookResult,
  UnroutableCall,
} from "./plugins.js";
export type {
  AnyOCPPProtocol,
  ContextProtocol,
  KnownProtocol,
  MessageIdGenerator,
  MessageIdValidator,
  OCPPCall,
  OCPPCallError,
  OCPPCallResult,
  OCPPCallResultError,
  OCPPMessage,
  OCPPProtocol,
  OCPPSend,
  RequestOf,
  ResponseOf,
  RPCErrorCode,
  SendRequestOf,
  StrictModeMethod,
  StrictModeMethodsFor,
  UncheckedAction,
  UncheckedHandler,
  UncheckedName,
  UniqueProtocols,
  UntypedProtocol,
  VersionActionName,
  WithUniqueProtocols,
} from "./protocol.js";
export {
  ConnectionState,
  MessageType,
  NOREPLY,
  SecurityProfile,
} from "./protocol.js";
export type {
  RouteHandleArgs,
  RouteHandlerOf,
  RouterAnyVersionContext,
  RouterHandlerContext,
  RouterWildcardHandler,
  RoutesByArgs,
} from "./route-handlers.js";
export type {
  CORSOptions,
  HealthEndpointAuth,
  HealthEndpointBasicAuth,
  HealthEndpointBearerAuth,
  HealthEndpointOptions,
  ListenOptions,
  OCPPServerStats,
  RateLimitOptions,
  RelaxedServerOptions,
  RouterConfig,
  ServerOptions,
  StrictServerOptions,
  TelemetryConfig,
  TrustProxy,
} from "./server.js";
export type {
  OCPPSession,
  PersistedSession,
  SessionData,
  SessionValue,
} from "./session.js";
export type {
  CompressionOptions,
  ManagedWsClientOption,
  ManagedWsServerOption,
  TLSOptions,
  WsClientOptions,
  WsServerOptions,
} from "./transport.js";
export type { ValidationIssue } from "./validation.js";
