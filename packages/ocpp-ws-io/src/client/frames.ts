import { type RPCError, RPCGenericError } from "../core/errors.js";
import { createRPCError, getErrorPlainObject } from "../core/util.js";
import type { ClientOptions } from "../types/client.js";
import type { OCPPCallError } from "../types/protocol.js";

/**
 * A thrown error's code as the protocol names it. OCPP-J 1.6 §4.2.3 names the
 * format violation FormationViolation, and the 1.6-J errata (§5.2) keep that
 * name on the wire: "Do not fix, this is a message level change, might break
 * implementations". 2.0.1 and 2.1 name it FormatViolation. Any other code is
 * sent as thrown, 1.6's OccurenceConstraintViolation too (errata §5.1).
 */
export function errorCodeForProtocol(
  protocol: string | undefined,
  code: string,
): string {
  if (protocol === "ocpp1.6") {
    return code === "FormatViolation" ? "FormationViolation" : code;
  }
  return code === "FormationViolation" ? "FormatViolation" : code;
}

/** The code, description and details of a CALLERROR. */
export interface CallErrorParts {
  code: string;
  description: string;
  details: OCPPCallError[4];
}

/**
 * The CALLERROR that answers a thrown error. A thrown RPC error says what the
 * peer reads: its code, its own message (else its code's standard text) and
 * the details it carries. Any other error is an InternalError described by
 * that code's text, so its message stays on this side. Details the error does
 * not carry are its plain-object form with respondWithDetailedErrors, else
 * none.
 */
export function callErrorFor(err: Error, detailed: boolean): CallErrorParts {
  // getErrorPlainObject keeps only values JSON.stringify accepts, and the
  // frame is sent with JSON.stringify.
  const fallbackDetails: OCPPCallError[4] = detailed
    ? (getErrorPlainObject(err, false) as OCPPCallError[4])
    : {};
  if (
    err instanceof RPCGenericError ||
    (err as Partial<RPCError>).rpcErrorCode
  ) {
    const rpcErr = err as RPCError;
    return {
      code: rpcErr.rpcErrorCode,
      description: rpcErr.message || rpcErr.rpcErrorMessage || "",
      details:
        rpcErr.details && Object.keys(rpcErr.details).length > 0
          ? rpcErr.details
          : fallbackDetails,
    };
  }
  const internal = createRPCError("InternalError");
  return {
    code: internal.rpcErrorCode,
    description: internal.rpcErrorMessage,
    details: fallbackDetails,
  };
}

/** OCPP-J §4.1.4: "maximum of 36 characters, to allow for UUIDs/GUIDs". */
const MAX_MESSAGE_ID_LENGTH = 36;

/** Which schema of a message is being validated. */
export type SchemaKind = "req" | "conf" | "send";

/** What decides whether an incoming request's message ID is accepted. */
export interface MessageIdRules {
  readonly protocol: string | undefined;
  readonly idValidator: ClientOptions["idValidator"];
  readonly strictMode: ClientOptions["strictMode"];
  /** The protocols strict mode covers; null for every one. */
  readonly strictProtocols: readonly string[] | null;
}

/**
 * Why an incoming request's message ID is rejected, if it is. idValidator
 * decides when set, in any mode; otherwise strict mode applies the spec's
 * limit of 36 characters (1.6J Table 3, 2.0.1 / 2.1 Table 4). 1.6 has no
 * RpcFrameworkError (Table 7), so GenericError answers there.
 */
export function messageIdError(
  rules: MessageIdRules,
  messageId: string,
): RPCError | undefined {
  const code =
    rules.protocol === "ocpp1.6" ? "GenericError" : "RpcFrameworkError";
  const validate = rules.idValidator;
  if (validate) {
    let valid: boolean;
    try {
      valid = validate(messageId);
    } catch (err) {
      return createRPCError(
        code,
        `idValidator failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    return valid ? undefined : createRPCError(code, "Message ID rejected");
  }
  const length = Array.from(messageId).length;
  if (strictCovers(rules) && length > MAX_MESSAGE_ID_LENGTH) {
    return createRPCError(
      code,
      `Message ID is ${length} characters; the maximum is ${MAX_MESSAGE_ID_LENGTH}`,
    );
  }
  return undefined;
}

/** Whether strict mode covers the negotiated protocol. */
function strictCovers(rules: MessageIdRules): boolean {
  return Boolean(
    rules.strictMode &&
      (!rules.strictProtocols ||
        rules.strictProtocols.includes(rules.protocol ?? "")),
  );
}

/**
 * Why an outgoing CALL or SEND may not use this message ID, if it may not.
 * Strict mode holds the IDs we send to the limit it holds a peer's to
 * (SM-5b): an `idGenerator` or `idempotencyKey` longer than 36 characters
 * went out, and a strict peer refuses it.
 */
export function outgoingMessageIdError(
  rules: MessageIdRules,
  messageId: string,
): string | undefined {
  const length = Array.from(messageId).length;
  if (!strictCovers(rules) || length <= MAX_MESSAGE_ID_LENGTH) return undefined;
  return `Message ID "${messageId}" is ${length} characters; strict mode allows at most ${MAX_MESSAGE_ID_LENGTH} (OCPP-J 4.1.4)`;
}

/** ErrorDescription is string[255] on 2.0.1 and 2.1 (Table 7); 1.6 sets no limit. */
export function fitErrorDescription(
  protocol: string | undefined,
  description: string,
): string {
  if (protocol !== "ocpp2.0.1" && protocol !== "ocpp2.1") {
    return description;
  }
  const chars = Array.from(description);
  return chars.length > 255 ? chars.slice(0, 255).join("") : description;
}
