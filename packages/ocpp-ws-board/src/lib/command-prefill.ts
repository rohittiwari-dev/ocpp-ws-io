import type { JsonObject, JsonValue, StoredMessage } from "@/types";
import type { CommandPrefill } from "@/types/operations";

function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The composer prefill for a CALL the server sent, or `null` for any other
 * frame: a charger's own CALLs (BootNotification, MeterValues) are not
 * actions the server can send.
 */
export function prefillFromMessage(
  message: StoredMessage,
): CommandPrefill | null {
  if (message.direction !== "OUT" || message.type !== "CALL") return null;
  if (!isObject(message.params)) return null;
  return {
    identity: message.identity,
    method: message.method,
    params: message.params,
    sentAt: message.timestamp,
  };
}

/** Router state for the composer, checked: browser history keeps state across reloads and versions. */
export interface CommandCenterState {
  prefill?: CommandPrefill;
}

export function readPrefill(
  state: CommandCenterState | null | undefined,
): CommandPrefill | null {
  const prefill = state?.prefill;
  if (
    !prefill ||
    typeof prefill.identity !== "string" ||
    typeof prefill.method !== "string" ||
    typeof prefill.sentAt !== "string" ||
    !isObject(prefill.params)
  )
    return null;
  return prefill;
}
