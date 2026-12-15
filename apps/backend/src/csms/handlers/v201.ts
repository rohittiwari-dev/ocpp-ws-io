import type { HandlerOf } from "ocpp-ws-io";
import type { CsmsRoute } from "../deps.js";
import { idTokenStatus } from "../id-tokens.js";

/**
 * OCPP 2.0.1 handlers.
 * @see https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/type-safety#modular-apps
 */

export const authorize201: HandlerOf<"ocpp2.0.1", "Authorize"> = ({
  params,
}) => ({
  idTokenInfo: { status: idTokenStatus(params.idToken.idToken) },
});

export const notifyEvent201: HandlerOf<"ocpp2.0.1", "NotifyEvent"> = ({
  params,
}) => {
  for (const event of params.eventData) {
    console.log(
      `[2.0.1] event ${event.component.name}.${event.variable.name} = ${event.actualValue}`,
    );
  }
  return {};
};

export function registerOcpp201(route: CsmsRoute): void {
  route
    .handle("ocpp2.0.1", "BootNotification", ({ params, client }) => {
      console.log(
        `[2.0.1] ${client.identity}: ${params.chargingStation.vendorName}, ${params.reason}`,
      );
      return {
        status: params.reason === "Watchdog" ? "Pending" : "Accepted",
        currentTime: new Date().toISOString(),
        interval: 300,
      };
    })
    .handle("ocpp2.0.1", "Authorize", authorize201)
    .handle("ocpp2.0.1", "NotifyEvent", notifyEvent201);
}
