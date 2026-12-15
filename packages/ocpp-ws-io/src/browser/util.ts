import type { RPCError } from "./errors.js";
import * as errors from "./errors.js";
import type {
  JsonObject,
  LoggerLikeNotOptional,
  RPCErrorCode,
} from "./types.js";

/**
 * No-op logger for when logging is disabled.
 * Defined locally to avoid importing ../util.js which pulls in node:crypto.
 */
export const NOOP_LOGGER: LoggerLikeNotOptional = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
  child: () => NOOP_LOGGER,
};

// ─── RPC Error Factory ──────────────────────────────────────────

/**
 * The RPCError subclass for an error code. Editors suggest the known codes
 * ({@link RPCErrorCode}); any other string, such as a code read from the
 * wire, gives an `RPCGenericError`.
 */
export function createRPCError(
  code: RPCErrorCode | (string & {}),
  message?: string,
  details: JsonObject = {},
): RPCError {
  switch (code) {
    case "GenericError":
      return new errors.RPCGenericError(message, details);
    case "RpcFrameworkError":
      return new errors.RPCFrameworkError(message, details);
    case "MessageTypeNotSupported":
      return new errors.RPCMessageTypeNotSupportedError(message, details);
    case "NotImplemented":
      return new errors.RPCNotImplementedError(message, details);
    case "NotSupported":
      return new errors.RPCNotSupportedError(message, details);
    case "InternalError":
      return new errors.RPCInternalError(message, details);
    case "ProtocolError":
      return new errors.RPCProtocolError(message, details);
    case "SecurityError":
      return new errors.RPCSecurityError(message, details);
    case "FormatViolation":
      return new errors.RPCFormatViolationError(message, details);
    case "FormationViolation":
      return new errors.RPCFormationViolationError(message, details);
    case "PropertyConstraintViolation":
      return new errors.RPCPropertyConstraintViolationError(message, details);
    case "OccurrenceConstraintViolation":
      return new errors.RPCOccurrenceConstraintViolationError(message, details);
    case "OccurenceConstraintViolation":
      return new errors.RPCOccurenceConstraintViolationError(message, details);
    case "TypeConstraintViolation":
      return new errors.RPCTypeConstraintViolationError(message, details);
    default:
      return new errors.RPCGenericError(message, details);
  }
}

// ─── Error Serialization ────────────────────────────────────────

const ERROR_PROPERTIES = [
  "name",
  "message",
  "stack",
  "code",
  "rpcErrorCode",
  "rpcErrorMessage",
  "details",
] as const;

/** An error as getErrorPlainObject reads it: any Error fits. */
type ErrorFields = Error &
  Partial<Record<(typeof ERROR_PROPERTIES)[number], unknown>>;

/**
 * Convert an Error into a plain, JSON-safe object.
 */
export function getErrorPlainObject(
  err: Error,
  includeStack = true,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const prop of ERROR_PROPERTIES) {
    if (prop === "stack" && !includeStack) continue;
    const value = (err as ErrorFields)[prop];
    if (value !== undefined) {
      if (typeof value === "function" || typeof value === "symbol") continue;

      if (typeof value === "object" && value !== null) {
        try {
          JSON.stringify(value);
          result[prop] = value;
        } catch {
          // Skip non-serializable
        }
      } else {
        result[prop] = value;
      }
    }
  }

  if (!result.name) result.name = err.name;
  if (!result.message) result.message = err.message;

  return result;
}
