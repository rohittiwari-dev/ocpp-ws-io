import { OCPP201Enums } from "ocpp-ws-io/enums";

// BX2: the enum lists load in a front end, without Node.js types, and a
// consumer that emits declarations can export them.

export const triggers = OCPP201Enums.MessageTriggerEnumType;
export const isTrigger = (value: string): boolean =>
  triggers.some((trigger) => trigger === value);
