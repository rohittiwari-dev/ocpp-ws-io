import type { HandlerOf } from "ocpp-ws-io";
import type { CsmsDeps, CsmsRoute } from "../deps.js";
import { idTokenStatus } from "../id-tokens.js";
import type { CsmsProtocol } from "../protocols.js";

/** A legacy enum of action names, as many codebases have: members work as actions. */
export enum Action {
  StatusNotification = "StatusNotification",
  TransactionEvent = "TransactionEvent",
}

/**
 * Registered once, without a version: one handler answers every version that
 * defines the action. Checking ctx.protocol narrows ctx.params.
 * @see https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/type-safety#handlers
 */
export const statusNotification: HandlerOf<
  CsmsProtocol,
  "StatusNotification"
> = (ctx) => {
  if (ctx.protocol === "ocpp1.6") {
    console.log(
      `[1.6] connector ${ctx.params.connectorId}: ${ctx.params.status} (${ctx.params.errorCode})`,
    );
  } else {
    console.log(
      `[${ctx.protocol}] evse ${ctx.params.evseId}/${ctx.params.connectorId}: ${ctx.params.connectorStatus}`,
    );
  }
  return {};
};

export function registerShared(
  route: CsmsRoute,
  { transactions, smartCharging }: CsmsDeps,
): void {
  route
    .handle(Action.StatusNotification, statusNotification)
    // 2.0.1 and 2.1 share TransactionEvent; 1.6 has no such action, so ctx is
    // one of those two versions.
    .handle(Action.TransactionEvent, async ({ params, protocol, client }) => {
      const { transactionId } = params.transactionInfo;
      const evseId = params.evse?.id ?? 1;
      if (params.eventType === "Started") {
        transactions.start({
          id: transactionId,
          identity: client.identity,
          protocol,
          connectorId: evseId,
          idToken: params.idToken?.idToken ?? "",
          startedAt: params.timestamp,
        });
        await smartCharging.start(client.identity, evseId, transactionId);
      } else if (params.eventType === "Ended") {
        transactions.end(transactionId);
        await smartCharging.stop(transactionId);
      }
      return params.idToken
        ? { idTokenInfo: { status: idTokenStatus(params.idToken.idToken) } }
        : {};
    });
}
