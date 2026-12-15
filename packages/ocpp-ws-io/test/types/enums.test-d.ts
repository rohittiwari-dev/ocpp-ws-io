import { expectTypeOf } from "vitest";
import { OCPP16Enums, OCPP201Enums, OCPP21Enums } from "../../src/enums/index.js";
import type { OCPP16, OCPP201, OCPP21 } from "../../src/index.js";

/**
 * BX2: each list is typed by its enum, read-only, so it narrows input to
 * the enum. Compiled by `typecheck` (tsconfig.test.json); never run.
 */

expectTypeOf(OCPP16Enums.MessageTrigger).toEqualTypeOf<
  readonly OCPP16.MessageTrigger[]
>();
expectTypeOf(OCPP201Enums.MessageTriggerEnumType).toEqualTypeOf<
  readonly OCPP201.MessageTriggerEnumType[]
>();
expectTypeOf(OCPP21Enums.ChargingStateEnumType).toEqualTypeOf<
  readonly OCPP21.ChargingStateEnumType[]
>();

// @ts-expect-error a list is read-only
OCPP16Enums.MessageTrigger.push("Heartbeat");
// @ts-expect-error and so is the object
OCPP16Enums.MessageTrigger = [];
// @ts-expect-error 2.0.1 has no 1.6 names
OCPP201Enums.MessageTrigger;

/** As the sample backend checks a request body. */
declare function oneOf<const T extends string>(
  allowed: readonly T[],
  value: string,
  fallback: T,
): T;
expectTypeOf(
  oneOf(OCPP16Enums.MessageTrigger, "Heartbeat", "Heartbeat"),
).toEqualTypeOf<OCPP16.MessageTrigger>();
