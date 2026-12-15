import type { OCPPRouter } from "ocpp-ws-io";
import type { CsmsProtocol } from "./protocols.js";
import type { SmartCharging } from "./smart-charging.js";
import type { TransactionStore } from "./transactions.js";

/** What the handler modules share. */
export interface CsmsDeps {
  transactions: TransactionStore;
  smartCharging: SmartCharging;
}

/** The route chargers connect to, typed for the CSMS's versions. */
export type CsmsRoute = OCPPRouter<CsmsProtocol>;
