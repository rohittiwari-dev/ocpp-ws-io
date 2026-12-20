import { randomUUID } from "node:crypto";
import type {
  LoggerLikeNotOptional,
  RPCErrorCode,
  SessionData,
} from "../types/index.js";
import type { JsonObject } from "../types/json.js";
import type { RPCError } from "./errors.js";
import * as errors from "./errors.js";

// ─── ID Generation ──────────────────────────────────────────────

/**
 * Generate a unique ID using `crypto.randomUUID()`.
 * Replaces `@paralleldrive/cuid2` for faster, dependency-free ID generation.
 */
export function createId(): string {
  return randomUUID();
}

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
    // The 1.6 spelling. Without this case it fell through to GenericError,
    // which would replace one wrong code with another.
    case "OccurenceConstraintViolation":
      return new errors.RPCOccurenceConstraintViolationError(message, details);
    case "TypeConstraintViolation":
      return new errors.RPCTypeConstraintViolationError(message, details);
    default:
      return new errors.RPCGenericError(message, details);
  }
}

// ─── Error Serialization ────────────────────────────────────────

/**
 * Known error properties to extract, in a defined order.
 * This covers standard Error fields plus common OCPP RPC fields.
 */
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
 * Convert an Error (or subclass) into a plain, JSON-safe object.
 *
 * Extracts well-known properties explicitly rather than relying on
 * Object.getOwnPropertyNames to avoid exposing internal fields and
 * to guarantee a stable output shape.
 *
 * If a property holds a non-serializable value (functions, symbols,
 * circular references), it is silently skipped.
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
      // Skip functions and symbols — they aren't JSON-serializable
      if (typeof value === "function" || typeof value === "symbol") continue;

      // Test serializability for complex values
      if (typeof value === "object" && value !== null) {
        try {
          JSON.stringify(value);
          result[prop] = value;
        } catch {
          // Skip non-serializable properties (circular refs, etc.)
        }
      } else {
        result[prop] = value;
      }
    }
  }

  // Ensure we always have at least name and message
  if (!result.name) result.name = err.name;
  if (!result.message) result.message = err.message;

  return result;
}

// ─── Package Identity ───────────────────────────────────────────

const PKG_NAME = "ocpp-ws-io";
// Keep in sync with package.json — guarded by test/util.test.ts so a
// version bump without updating this constant fails CI.
const PKG_VERSION = "3.2.1";

/**
 * Get the package identifier string used in HTTP headers and logging.
 * Format: `ocpp-ws-io/1.0.0`
 */
export function getPackageIdent(): string {
  return `${PKG_NAME}/${PKG_VERSION}`;
}

/* 
  No-op logger for when logging is disabled.
  
*/
export const NOOP_LOGGER: LoggerLikeNotOptional = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
  child: () => NOOP_LOGGER,
};

/**
 * decodeURIComponent that returns the raw input instead of throwing on
 * malformed percent-encoding (e.g. "/ocpp/CP%E0%A4%A"). Prevents handshake
 * crashes from hostile or buggy URLs (report M14).
 */
export function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * A handshake's endpoint: the requested path without the identity's segment,
 * "/ocpp" for "/ocpp/CP001" and "/api/v16" for "/api/CP001/v16" (a route
 * taking the identity mid-path), "/" when the identity is the whole path. The
 * last segment that decodes to the identity is the one dropped.
 */
export function endpointOf(pathname: string, identity: string): string {
  const segments = pathname.split("/").filter(Boolean);
  for (let i = segments.length - 1; i >= 0; i--) {
    if (safeDecodeURIComponent(segments[i]!) === identity) {
      segments.splice(i, 1);
      break;
    }
  }
  return `/${segments.join("/")}`;
}

/**
 * Typed access to a connection's session without declaring `OCPPSession`.
 * `to` is for where a session is written (`ctx.next()`,
 * `ctx.accept({ session })`) and checks the keys and their types; `from`
 * reads a session (`client.session`, `ctx.state`) back as T. Both return
 * what they are given: T is not checked, at compile time or at runtime.
 * Declare a key optional (`?`) when a session may not have it; a value JSON
 * cannot hold (a `Date`) comes back from the cluster adapter's store as JSON.
 *
 * ```ts
 * const chargerSession = sessionOf<{ tenantId: string; role: "admin" | "charger" }>();
 * ctx.accept({ session: chargerSession.to({ role: "charger" }) });
 * const { tenantId } = chargerSession.from(client.session); // string
 * ```
 */
export function sessionOf<T extends object>() {
  return {
    /** Where a session is written: checks the keys and their types. */
    to: (data: Partial<T>): SessionData => data as SessionData,
    /** Where a session is read: as T. */
    from: (session: SessionData): T => session as T,
  };
}
