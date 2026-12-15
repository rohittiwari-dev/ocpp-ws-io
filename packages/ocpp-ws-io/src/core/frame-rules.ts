import type { JsonObject, JsonValue } from "../types/json.js";
import { MessageType } from "../types/protocol.js";
import { supportsSend } from "./protocol-list.js";

// The rules an incoming frame is checked against, by OCPP-J version. Shared
// by OCPPClient and BrowserOCPPClient, so this module imports no Node
// built-ins.

/**
 * Position of the payload (or error details) object per message type, the
 * last element a frame must have (Part 4 §4.2).
 */
export const PAYLOAD_INDEX: Readonly<Record<MessageType, number>> = {
  [MessageType.CALL]: 3,
  [MessageType.CALLRESULT]: 2,
  [MessageType.CALLERROR]: 4,
  [MessageType.CALLRESULTERROR]: 4,
  [MessageType.SEND]: 3,
};

/** Where a CALL or SEND names its action: `[type, id, action, payload]`. */
const ACTION_INDEX = 2;

/** Where a CALLERROR or CALLRESULTERROR carries its error details. */
const ERROR_DETAILS_INDEX = 4;

function isJsonObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Fills in, in place, what a peer may leave out of a frame, before its shape
 * is checked. Every OCPP-J version allows an absent payload to be sent as
 * null (1.6J §4.2.1, 2.0.1/2.1 §4.1.5); it means the same as {}. An error
 * frame's details must be an object (2.0.1 §4.2.3), but a peer that sends
 * null, "" or nothing there has still named the call and the error. Its
 * details become {}, so the call ends with that error instead of waiting out
 * its timeout (report S3).
 */
export function normalizeFrame(
  message: JsonValue[],
  messageType: MessageType,
): void {
  if (
    messageType === MessageType.CALLERROR ||
    messageType === MessageType.CALLRESULTERROR
  ) {
    if (
      message.length >= ERROR_DETAILS_INDEX &&
      !isJsonObject(message[ERROR_DETAILS_INDEX])
    ) {
      message[ERROR_DETAILS_INDEX] = {};
    }
    return;
  }
  const payloadIndex = PAYLOAD_INDEX[messageType];
  if (message[payloadIndex] === null) message[payloadIndex] = {};
}

/** Which error frame answers a bad message, and under which message ID. */
export interface BadMessageReply {
  frame: typeof MessageType.CALLERROR | typeof MessageType.CALLRESULTERROR;
  messageId: string;
}

/** A frame whose message ID could not be read is answered under ID "-1". */
export const UNREADABLE_ID_REPLY: BadMessageReply = {
  frame: MessageType.CALLERROR,
  messageId: "-1",
};

/**
 * The code for a frame the RPC layer cannot read. 1.6J Table 7 has no
 * RpcFrameworkError; GenericError covers "any other error not covered by the
 * previous ones" there.
 */
export function frameworkErrorCode(
  protocol: string | undefined,
): "GenericError" | "RpcFrameworkError" {
  return protocol === "ocpp1.6" ? "GenericError" : "RpcFrameworkError";
}

/**
 * CALLRESULTERROR exists only in OCPP 2.1; SEND in OCPP 2.1 and custom
 * protocols ({@link supportsSend}).
 */
export function isKnownMessageType(
  protocol: string | undefined,
  type: number,
): type is MessageType {
  if (
    type === MessageType.CALL ||
    type === MessageType.CALLRESULT ||
    type === MessageType.CALLERROR
  ) {
    return true;
  }
  if (type === MessageType.SEND) return supportsSend(protocol);
  return protocol === "ocpp2.1" && type === MessageType.CALLRESULTERROR;
}

/**
 * The answer to a frame of a type the protocol does not define. OCPP-J 1.6
 * §4.1.3: the receiver "SHALL ignore the message payload", and 1.6 has no
 * error code for it, so nothing is sent. 2.0.1 and 2.1 answer
 * MessageTypeNotSupported (§4.4) under ID "-1": the frame's own ID is not read.
 */
export function unknownTypeReply(
  protocol: string | undefined,
): BadMessageReply | undefined {
  return protocol === "ocpp1.6" ? undefined : UNREADABLE_ID_REPLY;
}

/**
 * A malformed CALL gets a CALLERROR (Part 4 §4.2.3, "the call is received"),
 * and on OCPP 2.1 a malformed CALLRESULT gets a CALLRESULTERROR (2.1 Part 2
 * FR.06). Nothing else is answered — a CALLERROR in particular, since two
 * peers replying to each other's errors would loop.
 */
export function replyTo(
  protocol: string | undefined,
  messageType: number,
  messageId: string,
): BadMessageReply | undefined {
  if (messageType === MessageType.CALL) {
    return { frame: MessageType.CALLERROR, messageId };
  }
  if (messageType === MessageType.CALLRESULT && protocol === "ocpp2.1") {
    return { frame: MessageType.CALLRESULTERROR, messageId };
  }
  return undefined;
}

/** JSON's name for a value's type: "array" and "null" rather than "object". */
export function jsonKind(value: JsonValue | undefined): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

/**
 * Why a frame whose type and message ID were read is malformed, as the
 * description of its FormatViolation; undefined when its shape is right.
 */
export function frameFormatError(
  message: readonly JsonValue[],
  messageType: MessageType,
): string | undefined {
  const payloadIndex = PAYLOAD_INDEX[messageType];
  if (message.length <= payloadIndex) {
    return `Missing payload elements for message type ${messageType}`;
  }
  // OCPP-J §4.2.1: the action is a case-sensitive string naming the message.
  const action = message[ACTION_INDEX];
  if (
    (messageType === MessageType.CALL || messageType === MessageType.SEND) &&
    (typeof action !== "string" || action === "")
  ) {
    return "Action must be a non-empty string";
  }
  const payload = message[payloadIndex];
  if (!isJsonObject(payload)) {
    return `Payload must be a JSON object, got ${jsonKind(payload)}`;
  }
  return undefined;
}

/** A handler's result as a CALLRESULT payload, or the JSON kind it had instead. */
export type ResultPayload = { payload: JsonObject } | { wrongKind: string };

/**
 * A handler's result as the payload of its CALLRESULT, which OCPP-J requires
 * to be a JSON object (§4.2.2). No result, undefined or null, is sent as {}:
 * the spec allows null but recommends {}. The result comes from application
 * code, so its type is only known once checked here.
 */
export function resultPayload(result: unknown): ResultPayload {
  if (result === undefined || result === null) return { payload: {} };
  if (typeof result === "object" && !Array.isArray(result)) {
    return { payload: result as JsonObject };
  }
  return { wrongKind: Array.isArray(result) ? "array" : typeof result };
}
