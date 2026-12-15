import type { OCPPServer } from "ocpp-ws-io";
import { SmartChargingEngine, Strategies } from "ocpp-ws-io/smart-charge";
import {
  buildOcpp16Profile,
  buildOcpp21Profile,
  buildOcpp201Profile,
} from "ocpp-ws-io/smart-charge/builders";
import type { CsmsProtocol } from "./protocols.js";

/**
 * Shares a 100 kW site between the active sessions, and sends each charger a
 * profile in its own version's shape, picked from the negotiated protocol.
 * @see https://ocpp-ws-io.rohittiwari.me/docs/smart-charge-engine
 */
export function createSmartCharging(server: OCPPServer<CsmsProtocol>) {
  const engine = new SmartChargingEngine({
    siteId: "DEMO-SITE",
    maxGridPowerKw: 100,
    safetyMarginPct: 5,
    algorithm: Strategies.EQUAL_SHARE,
    autoClearOnRemove: true,

    dispatcher: async ({ clientId, connectorId, sessionProfile }) => {
      const client = server.getLocalClient(clientId);
      if (!client) return;
      switch (client.protocol) {
        case "ocpp1.6":
          await client.call("ocpp1.6", "SetChargingProfile", {
            connectorId,
            csChargingProfiles: buildOcpp16Profile(sessionProfile),
          });
          break;
        case "ocpp2.0.1":
          await client.call("ocpp2.0.1", "SetChargingProfile", {
            evseId: connectorId,
            chargingProfile: buildOcpp201Profile(sessionProfile),
          });
          break;
        case "ocpp2.1":
          await client.call("ocpp2.1", "SetChargingProfile", {
            evseId: connectorId,
            chargingProfile: buildOcpp21Profile(sessionProfile),
          });
          break;
      }
    },

    clearDispatcher: async ({ clientId, connectorId }) => {
      const v16 = server.getLocalClient(clientId)?.forProtocol("ocpp1.6");
      await v16?.call("ClearChargingProfile", {
        connectorId,
        chargingProfilePurpose: "TxProfile",
      });
    },
  });

  return {
    engine,
    /** A session started: add it and share the power again. */
    async start(
      identity: string,
      connectorId: number,
      transactionId: string | number,
    ) {
      engine.addSession({
        transactionId,
        clientId: identity,
        connectorId,
        maxHardwarePowerKw: 22,
        minChargeRateKw: 1.4,
      });
      await engine.dispatch();
    },
    /** A session ended: remove it, which clears its profile, and share again. */
    async stop(transactionId: string | number) {
      engine.safeRemoveSession(transactionId);
      await engine.dispatch();
    },
  };
}

export type SmartCharging = ReturnType<typeof createSmartCharging>;
