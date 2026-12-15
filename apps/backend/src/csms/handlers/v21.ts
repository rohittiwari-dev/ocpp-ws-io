import { type HandlerOf, NOREPLY, type SendHandlerOf } from "ocpp-ws-io";
import type { CsmsRoute } from "../deps.js";
import { idTokenStatus } from "../id-tokens.js";

/**
 * OCPP 2.1 handlers, with a SEND message (never answered) and NOREPLY.
 * @see https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/type-safety#handlers
 */

export const bootNotification21: HandlerOf<
  "ocpp2.1",
  "BootNotification"
> = async ({ params, signal }) => {
  // The charger hung up while this ran: answer nothing.
  if (signal.aborted) return NOREPLY;
  return {
    status: params.reason === "PowerUp" ? "Accepted" : "Pending",
    currentTime: new Date().toISOString(),
    interval: 300,
  };
};

export const authorize21: HandlerOf<"ocpp2.1", "Authorize"> = ({ params }) => ({
  idTokenInfo: { status: idTokenStatus(params.idToken.idToken) },
});

export const periodicEventStream21: SendHandlerOf<
  "ocpp2.1",
  "NotifyPeriodicEventStream"
> = ({ params }) => {
  console.log(
    `[2.1] stream ${params.id}: ${params.data.map((point) => point.v).join(", ")}`,
  );
};

export const priorityCharging21: HandlerOf<
  "ocpp2.1",
  "NotifyPriorityCharging"
> = ({ params }) => {
  console.log(
    `[2.1] priority charging ${params.activated ? "on" : "off"} for ${params.transactionId}`,
  );
  return {};
};

export function registerOcpp21(route: CsmsRoute): void {
  route
    .handle("ocpp2.1", "BootNotification", bootNotification21)
    .handle("ocpp2.1", "Authorize", authorize21)
    .handle("ocpp2.1", "NotifyPeriodicEventStream", periodicEventStream21)
    .handle("ocpp2.1", "NotifyPriorityCharging", priorityCharging21);
}
