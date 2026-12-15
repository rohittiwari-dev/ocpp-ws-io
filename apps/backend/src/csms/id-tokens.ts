import type { OCPP16, OCPP201 } from "ocpp-ws-io";

/**
 * The demo's idTag list: TAG-* is accepted, BLOCKED is blocked, anything
 * else is invalid. Returned as the library's named enum types.
 * @see https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/type-safety#modular-apps
 */
export function idTagStatus(idTag: string): OCPP16.AuthorizationStatus {
  if (idTag === "BLOCKED") return "Blocked";
  return idTag.startsWith("TAG-") ? "Accepted" : "Invalid";
}

/** The same rule for 2.0.1 and 2.1 id tokens. */
export function idTokenStatus(
  idToken: string,
): OCPP201.AuthorizationStatusEnumType {
  return idTagStatus(idToken);
}
