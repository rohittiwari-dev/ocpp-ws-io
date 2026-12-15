import { OCPPClient } from "ocpp-ws-io";
import { METER_INTERVAL_MS, stationOptions } from "./options.js";

/**
 * An OCPP 1.6 charger: answers every command the REST API sends, and runs a
 * transaction when started remotely.
 * @see https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/quick-start
 */
export function createStation16(identity = "CP-16") {
  const cp = new OCPPClient({
    ...stationOptions(identity),
    protocols: ["ocpp1.6"],
  });
  let transactionId: number | undefined;
  let meterWh = 0;
  let meterTimer: NodeJS.Timeout | undefined;

  async function startTransaction(
    idTag: string,
    connectorId: number,
  ): Promise<void> {
    const res = await cp.call("StartTransaction", {
      connectorId,
      idTag,
      meterStart: meterWh,
      timestamp: new Date().toISOString(),
    });
    if (res.idTagInfo.status !== "Accepted") return;
    transactionId = res.transactionId;
    await cp.call("StatusNotification", {
      connectorId,
      status: "Charging",
      errorCode: "NoError",
    });
    meterTimer = setInterval(() => {
      meterWh += 1_500;
      void cp
        .call("MeterValues", {
          connectorId,
          transactionId,
          meterValue: [
            {
              timestamp: new Date().toISOString(),
              sampledValue: [
                {
                  value: String(meterWh),
                  measurand: "Energy.Active.Import.Register",
                  unit: "Wh",
                },
              ],
            },
          ],
        })
        .catch(() => {});
    }, METER_INTERVAL_MS);
    meterTimer.unref();
  }

  async function stopTransaction(): Promise<void> {
    if (transactionId === undefined) return;
    clearInterval(meterTimer);
    await cp.call("StopTransaction", {
      transactionId,
      meterStop: meterWh,
      timestamp: new Date().toISOString(),
      reason: "Remote",
    });
    transactionId = undefined;
    await cp.call("StatusNotification", {
      connectorId: 1,
      status: "Available",
      errorCode: "NoError",
    });
  }

  cp.handle("Reset", ({ params }) => ({
    status: params.type === "Soft" ? "Accepted" : "Rejected",
  }));
  cp.handle("TriggerMessage", ({ params }) => {
    if (params.requestedMessage === "Heartbeat")
      setTimeout(() => void cp.call("Heartbeat", {}).catch(() => {}), 10);
    return {
      status:
        params.requestedMessage === "Heartbeat" ? "Accepted" : "NotImplemented",
    };
  });
  cp.handle("RemoteStartTransaction", ({ params }) => {
    if (transactionId !== undefined) return { status: "Rejected" };
    setTimeout(
      () =>
        void startTransaction(params.idTag, params.connectorId ?? 1).catch(
          () => {},
        ),
      10,
    );
    return { status: "Accepted" };
  });
  cp.handle("RemoteStopTransaction", ({ params }) => {
    if (params.transactionId !== transactionId) return { status: "Rejected" };
    setTimeout(() => void stopTransaction().catch(() => {}), 10);
    return { status: "Accepted" };
  });
  cp.handle("UnlockConnector", () => ({
    status: transactionId === undefined ? "Unlocked" : "UnlockFailed",
  }));
  cp.handle("ChangeAvailability", () => ({
    status: transactionId === undefined ? "Accepted" : "Scheduled",
  }));
  cp.handle("GetConfiguration", ({ params }) => ({
    configurationKey: (params.key ?? ["HeartbeatInterval"]).map((key) => ({
      key,
      readonly: true,
      value: "300",
    })),
  }));
  cp.handle("SetChargingProfile", ({ params }) => {
    const limit =
      params.csChargingProfiles.chargingSchedule.chargingSchedulePeriod[0]
        ?.limit;
    console.log(
      `[${identity}] charging profile: ${limit} ${params.csChargingProfiles.chargingSchedule.chargingRateUnit}`,
    );
    return { status: "Accepted" };
  });
  cp.handle("ClearChargingProfile", () => ({ status: "Accepted" }));
  cp.handle("DataTransfer", ({ params }) => ({
    status: "Accepted",
    data: params.data ?? "",
  }));

  cp.on("close", () => clearInterval(meterTimer));

  async function boot(): Promise<void> {
    await cp.connect();
    const res = await cp.call("BootNotification", {
      chargePointVendor: "Demo",
      chargePointModel: "Sim-16",
    });
    console.log(`[${identity}] boot ${res.status}`);
    await cp.call("StatusNotification", {
      connectorId: 1,
      status: "Available",
      errorCode: "NoError",
    });
  }

  return { client: cp, boot };
}
