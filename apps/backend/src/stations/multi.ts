import { OCPPClient } from "ocpp-ws-io";
import { stationOptions } from "./options.js";

/**
 * A charger that offers 2.0.1 and 1.6. The CSMS picks the first of its own
 * versions the charger offers, here 2.0.1. Handlers are registered per
 * version; forProtocol() narrows the client to the version it got.
 * @see https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/type-safety#servers-connections-and-routes
 */
export function createMultiStation(identity = "CP-MULTI") {
  const cp = new OCPPClient({
    ...stationOptions(identity),
    protocols: ["ocpp2.0.1", "ocpp1.6"],
  });

  cp.handle("ocpp1.6", "Reset", () => ({ status: "Accepted" }));
  cp.handle("ocpp2.0.1", "Reset", () => ({ status: "Scheduled" }));
  // Without a version: one handler for both. Checking ctx.protocol narrows
  // params to that version, where the log upload trigger has its own name.
  cp.handle("TriggerMessage", (ctx) => {
    const logs =
      ctx.protocol === "ocpp1.6"
        ? ctx.params.requestedMessage === "DiagnosticsStatusNotification"
        : ctx.params.requestedMessage === "LogStatusNotification";
    return {
      status:
        logs || ctx.params.requestedMessage === "Heartbeat"
          ? "Accepted"
          : "NotImplemented",
    };
  });

  async function boot(): Promise<void> {
    await cp.connect();
    const v201 = cp.forProtocol("ocpp2.0.1");
    if (v201) {
      const res = await v201.call("BootNotification", {
        reason: "PowerUp",
        chargingStation: { vendorName: "Demo", model: "Sim-Multi" },
      });
      console.log(`[${identity}] 2.0.1 boot ${res.status}`);
      return;
    }
    const res = await cp.call("ocpp1.6", "BootNotification", {
      chargePointVendor: "Demo",
      chargePointModel: "Sim-Multi",
    });
    console.log(`[${identity}] 1.6 boot ${res.status}`);
  }

  return { client: cp, boot };
}
