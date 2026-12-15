import { expectTypeOf } from "vitest";
import type { OCPPClient } from "../../src/client/client.js";
import {
  buildOcpp16Profile,
  buildOcpp21Profile,
  buildOcpp201Profile,
  type Ocpp21ChargingSchedule,
  type Ocpp201ChargingSchedule,
} from "../../src/smart-charge/builders.js";
import type { SessionProfile } from "../../src/smart-charge/types.js";

/**
 * BX5: each builder's profile is what its version's typed SetChargingProfile
 * takes, with no keys stripped. Compiled by `typecheck`; never run.
 */

declare const session: SessionProfile;
declare const v16: OCPPClient<"ocpp1.6">;
declare const v201: OCPPClient<"ocpp2.0.1">;
declare const v21: OCPPClient<"ocpp2.1">;

v16.call("SetChargingProfile", {
  connectorId: 1,
  csChargingProfiles: buildOcpp16Profile(session),
});
v201.call("SetChargingProfile", {
  evseId: 1,
  chargingProfile: buildOcpp201Profile(session),
});
v21.call("SetChargingProfile", {
  evseId: 1,
  chargingProfile: buildOcpp21Profile(session),
});

// powerTolerance is OCPP 2.1's (ChargingScheduleType); 2.0.1 has no such field.
expectTypeOf<Ocpp201ChargingSchedule>().not.toHaveProperty("powerTolerance");
expectTypeOf<Ocpp21ChargingSchedule["powerTolerance"]>().toEqualTypeOf<
  number | undefined
>();
