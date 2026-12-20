// ─── Core ────────────────────────────────────────────────────────

// ─── Adapters ────────────────────────────────────────────────────
export { defineAdapter, InMemoryAdapter } from "./adapters/adapter.js";
export {
  ClusterDriver,
  type ClusterDriverOptions,
  type ClusterNode,
} from "./adapters/redis/cluster-driver.js";
export type { StreamEntry } from "./adapters/redis/helpers.js";
export { RedisAdapter } from "./adapters/redis/index.js";
export { type AnyOCPPClient, OCPPClient } from "./client/client.js";
// ─── Errors ──────────────────────────────────────────────────────
export {
  type RPCError,
  RPCFormationViolationError,
  RPCFormatViolationError,
  RPCFrameworkError,
  RPCGenericError,
  RPCInternalError,
  RPCMessageTypeNotSupportedError,
  RPCNotImplementedError,
  RPCNotSupportedError,
  RPCOccurenceConstraintViolationError,
  RPCOccurrenceConstraintViolationError,
  RPCPropertyConstraintViolationError,
  RPCProtocolError,
  RPCSecurityError,
  RPCTypeConstraintViolationError,
  TimeoutError,
  UnexpectedHttpResponse,
  WebsocketUpgradeError,
} from "./core/errors.js";
export { LRUMap } from "./core/lru-map.js";
export * from "./core/middleware.js";
// ─── Utilities ───────────────────────────────────────────────────
export { unchecked } from "./core/unchecked.js";
export {
  createRPCError,
  getErrorPlainObject,
  getPackageIdent,
  sessionOf,
} from "./core/util.js";
export {
  getStandardProtocols,
  getStandardValidator,
  getStandardValidators,
} from "./core/validation/standard-validators.js";
// ─── Validation ──────────────────────────────────────────────────
export { createValidator, Validator } from "./core/validation/validator.js";
// ─── Generated OCPP Protocol Types ──────────────────────────────
export type {
  AllMethodNames,
  OCPPMethodMap,
  OCPPProtocolKey,
  OCPPRequestType,
  OCPPResponseType,
  OCPPSendMethodMap,
  OCPPSendRequestType,
  SendMethodNames,
} from "./generated/index.js";
// The named payload and enum types of each version. Names repeat across
// versions with different members, so each version is its own namespace.
export type {
  OCPP16,
  OCPP16Methods,
  OCPP16SendMethods,
} from "./generated/ocpp16.js";
export type {
  OCPP21,
  OCPP21Methods,
  OCPP21SendMethods,
} from "./generated/ocpp21.js";
export type {
  OCPP201,
  OCPP201Methods,
  OCPP201SendMethods,
} from "./generated/ocpp201.js";
export {
  combineAuth,
  createLoggingMiddleware,
  createPlugin,
  defineAuth,
  defineMiddleware,
  defineRpcMiddleware,
} from "./helpers/index.js";
export type {
  AdaptedEvent,
  AdaptiveLimiterOptions,
} from "./server/adaptive-limiter.js";
// ─── Adaptive Rate Limiting ──────────────────────────────────────
export { AdaptiveLimiter } from "./server/adaptive-limiter.js";
export {
  type AnyOCPPRouter,
  createRouter,
  OCPPRouter,
} from "./server/router.js";
export { OCPPServer } from "./server/server.js";
export {
  type AnyOCPPServerClient,
  OCPPServerClient,
} from "./server/server-client.js";
// ─── Types ───────────────────────────────────────────────────────
export {
  type AnyOCPPProtocol,
  type AuthAccept,
  type AuthCallback,
  type AuthContext,
  type BatchCall,
  type BatchResult,
  type BatchResults,
  type BroadcastBatchResult,
  type BroadcastResult,
  type CallHandler,
  type CallOptions,
  type ClientEvents,
  type ClientListener,
  type ClientOptions,
  type CloseOptions,
  type CORSOptions,
  type CompressionOptions,
  type ConnectionContext,
  type ConnectionMiddleware,
  type ConnectionOf,
  ConnectionState,
  type DisconnectClientOptions,
  type DuplicateConnectionPolicy,
  type EmptyObject,
  type EventAdapterInterface,
  type HandlerContext,
  type HandlerContextOf,
  type HandlerOf,
  type HandshakeInfo,
  type HealthEndpointAuth,
  type HealthEndpointBasicAuth,
  type HealthEndpointBearerAuth,
  type HealthEndpointOptions,
  type IdentityLookup,
  type JsonObject,
  type JsonValue,
  type KnownProtocol,
  type ListenOptions,
  type LogDetail,
  type LogEntry,
  type LoggerLike,
  type LoggerLikeNotOptional,
  type LoggingConfig,
  type ManagedWsClientOption,
  type ManagedWsServerOption,
  type MessageDirection,
  type MessageEventContext,
  type MessageEventPayload,
  type MessageIdGenerator,
  type MessageIdValidator,
  MessageType,
  type MiddlewareContext,
  NOREPLY,
  type NoReplyCallOptions,
  type OCPPCall,
  type OCPPCallError,
  type OCPPCallResult,
  type OCPPCallResultError,
  type OCPPMessage,
  type OCPPPlugin,
  type OCPPProtocol,
  type OCPPSend,
  type OCPPServerStats,
  type OCPPSession,
  type PersistedSession,
  type PluginLogger,
  type RateLimitOptions,
  type RelaxedServerOptions,
  type RequestOf,
  type ResponseOf,
  type RouteHandlerOf,
  type RouterConfig,
  type RouterHandlerContext,
  type RPCErrorCode,
  type RpcMiddleware,
  type SecurityEvent,
  SecurityProfile,
  type SendHandlerOf,
  type SendRequestOf,
  type ServerEvents,
  type ServerListener,
  type ServerOptions,
  type SessionData,
  type SessionValue,
  type StrictModeMethod,
  type StrictServerOptions,
  type StrictValidationFailure,
  type TelemetryConfig,
  type TLSOptions,
  type TrustProxy,
  type TypedEventEmitter,
  type UncheckedAction,
  type UncheckedHandler,
  type UncheckedName,
  type UnroutableCall,
  type UntypedProtocol,
  type ValidationIssue,
  type VersionActionName,
  type WildcardHandler,
  type WireCall,
  type WsClientOptions,
  type WsServerOptions,
} from "./types/index.js";
