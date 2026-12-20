// ─── Core ────────────────────────────────────────────────────────

export * from "../core/middleware.js";
export { unchecked } from "../core/unchecked.js";
export type {
  Validator,
  ValidatorSchema,
} from "../core/validation/validator.js";
// The named payload and enum types of each version, one namespace each.
export type { OCPP16 } from "../generated/ocpp16.js";
export type { OCPP21 } from "../generated/ocpp21.js";
export type { OCPP201 } from "../generated/ocpp201.js";
// Only export browser-safe helpers (server-only: defineMiddleware, createPlugin, defineAuth, combineAuth)
export {
  createLoggingMiddleware,
  defineRpcMiddleware,
} from "../helpers/middleware.js";
// Re-exported as themselves, not as aliases, so a consumer's declarations can
// name the type of a middleware it exports.
export type {
  MiddlewareContext,
  RpcMiddleware,
} from "../types/middleware.js";
export { type AnyBrowserOCPPClient, BrowserOCPPClient } from "./client.js";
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
} from "./errors.js";
// ─── Types ───────────────────────────────────────────────────────
export {
  type AllMethodNames,
  type AnyOCPPProtocol,
  type BrowserClientEvents,
  type BrowserClientListener,
  type BrowserClientOptions,
  type CallHandler,
  type CallOptions,
  type CloseOptions,
  ConnectionState,
  type EmptyObject,
  type HandlerContext,
  type HandlerContextOf,
  type HandlerOf,
  type JsonObject,
  type KnownProtocol,
  type LogEntry,
  type LoggerLike,
  type LoggingConfig,
  type MessageIdGenerator,
  type MessageIdValidator,
  MessageType,
  NOREPLY,
  type NoReplyCallOptions,
  type OCPPCall,
  type OCPPCallError,
  type OCPPCallResult,
  type OCPPCallResultError,
  type OCPPMessage,
  type OCPPProtocol,
  type OCPPRequestType,
  type OCPPResponseType,
  type OCPPSend,
  type OCPPSendRequestType,
  type RPCErrorCode,
  type SendHandlerOf,
  type SendMethodNames,
  type UncheckedAction,
  type UncheckedHandler,
  type WildcardHandler,
  type WireCall,
} from "./types.js";
// ─── Utilities ───────────────────────────────────────────────────
export { createRPCError, getErrorPlainObject } from "./util.js";
