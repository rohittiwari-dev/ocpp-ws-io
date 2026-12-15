import { OCPPClient } from "ocpp-ws-io";
import { METER_INTERVAL_MS, stationOptions } from "./options.js";

/**
 * An OCPP 2.0.1 or 2.1 charger. Both versions share these actions, so one
 * client typed for either version registers each handler once. The 2.1
 * charger also streams its power as a SEND message, which is never answered.
 * @see https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/type-safety#handlers
 */
export function createStation2x(
  identity: string,
  version: "ocpp2.0.1" | "ocpp2.1",
) {
  const cp = new OCPPClient({
    ...stationOptions(identity),
    protocols: [version],
  });
  let transactionId: string | undefined;
  let seqNo = 0;
  let meterWh = 0;
  let meterTimer: NodeJS.Timeout | undefined;

  async function transactionEvent(
    eventType: "Started" | "Updated" | "Ended",
    idToken?: string,
  ): Promise<void> {
    if (transactionId === undefined) return;
    await cp.call("TransactionEvent", {
      eventType,
      timestamp: new Date().toISOString(),
      triggerReason:
        eventType === "Updated" ? "MeterValuePeriodic" : "RemoteStart",
      seqNo: seqNo++,
      transactionInfo: { transactionId },
      evse: { id: 1, connectorId: 1 },
      ...(idToken ? { idToken: { idToken, type: "ISO14443" as const } } : {}),
      meterValue: [
        {
          timestamp: new Date().toISOString(),
          sampledValue: [
            { value: meterWh, measurand: "Energy.Active.Import.Register" },
          ],
        },
      ],
    });
  }

  async function start(idToken: string): Promise<void> {
    transactionId = `${identity}-${Date.now()}`;
    seqNo = 0;
    await transactionEvent("Started", idToken);
    await cp.call("StatusNotification", {
      timestamp: new Date().toISOString(),
      connectorStatus: "Occupied",
      evseId: 1,
      connectorId: 1,
    });
    meterTimer = setInterval(() => {
      meterWh += 1_500;
      void transactionEvent("Updated").catch(() => {});
      void cp
        .forProtocol("ocpp2.1")
        ?.send("NotifyPeriodicEventStream", {
          id: 1,
          pending: 0,
          basetime: new Date().toISOString(),
          data: [{ t: 0, v: String(meterWh) }],
        })
        .catch(() => {});
    }, METER_INTERVAL_MS);
    meterTimer.unref();
  }

  async function stop(): Promise<void> {
    clearInterval(meterTimer);
    await transactionEvent("Ended");
    transactionId = undefined;
    await cp.call("StatusNotification", {
      timestamp: new Date().toISOString(),
      connectorStatus: "Available",
      evseId: 1,
      connectorId: 1,
    });
  }

  cp.handle("Reset", ({ params }) => ({
    status: params.type === "OnIdle" ? "Scheduled" : "Accepted",
  }));
  cp.handle("TriggerMessage", ({ params }) => {
    if (params.requestedMessage !== "Heartbeat")
      return { status: "NotImplemented" };
    setTimeout(() => void cp.call("Heartbeat", {}).catch(() => {}), 10);
    return { status: "Accepted" };
  });
  cp.handle("RequestStartTransaction", ({ params }) => {
    if (transactionId !== undefined) return { status: "Rejected" };
    setTimeout(() => void start(params.idToken.idToken).catch(() => {}), 10);
    return { status: "Accepted" };
  });
  cp.handle("RequestStopTransaction", ({ params }) => {
    if (params.transactionId !== transactionId) return { status: "Rejected" };
    setTimeout(() => void stop().catch(() => {}), 10);
    return { status: "Accepted" };
  });
  cp.handle("UnlockConnector", () => ({
    status:
      transactionId === undefined ? "Unlocked" : "OngoingAuthorizedTransaction",
  }));
  cp.handle("ChangeAvailability", () => ({
    status: transactionId === undefined ? "Accepted" : "Scheduled",
  }));
  cp.handle("GetVariables", ({ params }) => ({
    getVariableResult: params.getVariableData.map((data) => ({
      attributeStatus: "Accepted" as const,
      attributeValue: "300",
      component: data.component,
      variable: data.variable,
    })),
  }));
  cp.handle("SetChargingProfile", ({ params }) => {
    const schedule = params.chargingProfile.chargingSchedule[0];
    console.log(
      `[${identity}] charging profile: ${schedule?.chargingSchedulePeriod[0]?.limit} ${schedule?.chargingRateUnit}`,
    );
    return { status: "Accepted" };
  });
  cp.handle("DataTransfer", ({ params }) => ({
    status: "Accepted",
    data: params.data ?? "",
  }));

  cp.on("close", () => clearInterval(meterTimer));

  async function boot(): Promise<void> {
    await cp.connect();
    const res = await cp.call("BootNotification", {
      reason: "PowerUp",
      chargingStation: {
        vendorName: "Demo",
        model: version === "ocpp2.1" ? "Sim-21" : "Sim-201",
      },
    });
    console.log(`[${identity}] boot ${res.status}`);
    await cp.call("StatusNotification", {
      timestamp: new Date().toISOString(),
      connectorStatus: "Available",
      evseId: 1,
      connectorId: 1,
    });
  }

  return { client: cp, boot };
}
