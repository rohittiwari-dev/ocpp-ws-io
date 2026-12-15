/**
 * `ocpp-ws-io/enums`: the values of each named OCPP enum at runtime, per
 * version. The types (`OCPP16.MessageTrigger`, `OCPP201.MessageTriggerEnumType`)
 * hold no values, so checking input against one needs its list:
 *
 * ```ts
 * import { OCPP201Enums } from "ocpp-ws-io/enums";
 * const trigger = OCPP201Enums.MessageTriggerEnumType.find((t) => t === input);
 * ```
 *
 * Generated from the same OCA schemas as the types, frozen, and typed by
 * their enums. A subpath of its own, so the main and browser entries do not
 * grow; it has no Node.js imports, so a front end can load it.
 */
export type { OCPP16 } from "../generated/ocpp16.js";
export { OCPP16Enums } from "../generated/ocpp16-enums.js";
export type { OCPP21 } from "../generated/ocpp21.js";
export { OCPP21Enums } from "../generated/ocpp21-enums.js";
export type { OCPP201 } from "../generated/ocpp201.js";
export { OCPP201Enums } from "../generated/ocpp201-enums.js";
