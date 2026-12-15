import type { HandlerOf, RouteHandlerOf } from "ocpp-ws-io";
import type { CsmsDeps, CsmsRoute } from "../deps.js";
import { idTagStatus } from "../id-tokens.js";
import type { CsmsProtocol } from "../protocols.js";

/**
 * OCPP 1.6 handlers, each in its own constant. A handler that needs nothing
 * but its request is a HandlerOf; one that needs the connection is a
 * RouteHandlerOf, typed for the route's versions. One that needs the CSMS's
 * stores is made by a function that takes them.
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

export const bootNotification16: RouteHandlerOf<
  "ocpp1.6",
  "BootNotification",
  CsmsProtocol
> = ({ params, client }) => {
  console.log(
    `[1.6] ${client.identity}: ${params.chargePointVendor} ${params.chargePointModel}`,
  );
  return {
    status: "Accepted",
    currentTime: new Date().toISOString(),
    interval: 300,
  };
};

export const startTransaction16 =
  ({
    transactions,
    smartCharging,
  }: CsmsDeps): RouteHandlerOf<"ocpp1.6", "StartTransaction", CsmsProtocol> =>
  async ({ params, client }) => {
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
  };

export const stopTransaction16 =
  ({
    transactions,
    smartCharging,
  }: CsmsDeps): RouteHandlerOf<"ocpp1.6", "StopTransaction", CsmsProtocol> =>
  async ({ params }) => {
    transactions.end(String(params.transactionId));
    await smartCharging.stop(params.transactionId);
    return params.idTag
      ? { idTagInfo: { status: idTagStatus(params.idTag) } }
      : {};
  };

export const firmwareStatus16: RouteHandlerOf<
  "ocpp1.6",
  "FirmwareStatusNotification",
  CsmsProtocol
> = ({ params, client }) => {
  console.log(`[1.6] ${client.identity} firmware: ${params.status}`);
  return {};
};

export const diagnosticsStatus16: RouteHandlerOf<
  "ocpp1.6",
  "DiagnosticsStatusNotification",
  CsmsProtocol
> = ({ params, client }) => {
  console.log(`[1.6] ${client.identity} diagnostics: ${params.status}`);
  return {};
};

export function registerOcpp16(route: CsmsRoute, deps: CsmsDeps): void {
  route
    .handle("ocpp1.6", "BootNotification", bootNotification16)
    .handle("ocpp1.6", "Authorize", authorize16)
    .handle("ocpp1.6", "MeterValues", meterValues16)
    .handle("ocpp1.6", "DataTransfer", dataTransfer16)
    .handle("ocpp1.6", "StartTransaction", startTransaction16(deps))
    .handle("ocpp1.6", "StopTransaction", stopTransaction16(deps))
    .handle("ocpp1.6", "FirmwareStatusNotification", firmwareStatus16)
    .handle("ocpp1.6", "DiagnosticsStatusNotification", diagnosticsStatus16);
}
