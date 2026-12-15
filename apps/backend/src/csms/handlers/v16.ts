import type { HandlerOf } from "ocpp-ws-io";
import type { CsmsDeps, CsmsRoute } from "../deps.js";
import { idTagStatus } from "../id-tokens.js";

/**
 * OCPP 1.6 handlers. A handler that needs nothing but its request is a
 * standalone HandlerOf; one that needs the connection is written inline.
 * @see https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/type-safety#modular-apps
 */

export const authorize16: HandlerOf<"ocpp1.6", "Authorize"> = ({ params }) => ({
  idTagInfo: { status: idTagStatus(params.idTag) },
});

export const meterValues16: HandlerOf<"ocpp1.6", "MeterValues"> = ({
  params,
}) => {
  const readings = params.meterValue.flatMap((value) => value.sampledValue);
  console.log(
    `[1.6] connector ${params.connectorId}: ${readings.length} readings`,
  );
  return {};
};

export const dataTransfer16: HandlerOf<"ocpp1.6", "DataTransfer"> = ({
  params,
}) => ({
  status: params.vendorId === "demo" ? "Accepted" : "UnknownVendorId",
});

export function registerOcpp16(
  route: CsmsRoute,
  { transactions, smartCharging }: CsmsDeps,
): void {
  route
    .handle("ocpp1.6", "BootNotification", ({ params, client }) => {
      console.log(
        `[1.6] ${client.identity}: ${params.chargePointVendor} ${params.chargePointModel}`,
      );
      return {
        status: "Accepted",
        currentTime: new Date().toISOString(),
        interval: 300,
      };
    })
    .handle("ocpp1.6", "Authorize", authorize16)
    .handle("ocpp1.6", "MeterValues", meterValues16)
    .handle("ocpp1.6", "DataTransfer", dataTransfer16)
    // BX1: these need ctx.client, which no exported handler type carries, so they stay inline.
    .handle("ocpp1.6", "StartTransaction", async ({ params, client }) => {
      const status = idTagStatus(params.idTag);
      const transactionId = transactions.nextOcpp16Id();
      if (status === "Accepted") {
        transactions.start({
          id: String(transactionId),
          identity: client.identity,
          protocol: "ocpp1.6",
          connectorId: params.connectorId,
          idToken: params.idTag,
          startedAt: params.timestamp,
        });
        await smartCharging.start(
          client.identity,
          params.connectorId,
          transactionId,
        );
      }
      return { transactionId, idTagInfo: { status } };
    })
    .handle("ocpp1.6", "StopTransaction", async ({ params }) => {
      transactions.end(String(params.transactionId));
      await smartCharging.stop(params.transactionId);
      return params.idTag
        ? { idTagInfo: { status: idTagStatus(params.idTag) } }
        : {};
    })
    .handle("ocpp1.6", "FirmwareStatusNotification", ({ params, client }) => {
      console.log(`[1.6] ${client.identity} firmware: ${params.status}`);
      return {};
    })
    .handle(
      "ocpp1.6",
      "DiagnosticsStatusNotification",
      ({ params, client }) => {
        console.log(`[1.6] ${client.identity} diagnostics: ${params.status}`);
        return {};
      },
    );
}
