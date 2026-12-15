import type { CsmsProtocol } from "./protocols.js";

/** A charging session the CSMS accepted. A real CSMS keeps these in a database. */
export interface Transaction {
  /** 1.6 numbers transactions; 2.0.1 and 2.1 use the charger's string. */
  id: string;
  identity: string;
  protocol: CsmsProtocol;
  connectorId: number;
  idToken: string;
  startedAt: string;
}

/** In-memory transactions, shared by every version's handlers and the REST API. */
export class TransactionStore {
  private readonly byId = new Map<string, Transaction>();
  private lastOcpp16Id = 0;

  /** OCPP 1.6 transaction IDs are integers the CSMS hands out. */
  nextOcpp16Id(): number {
    this.lastOcpp16Id += 1;
    return this.lastOcpp16Id;
  }

  start(transaction: Transaction): void {
    this.byId.set(transaction.id, transaction);
  }

  end(id: string): Transaction | undefined {
    const transaction = this.byId.get(id);
    this.byId.delete(id);
    return transaction;
  }

  list(): Transaction[] {
    return [...this.byId.values()];
  }
}
