import type {
  MiddlewarePhase,
  OCPPMessage,
  ProxyPayload,
  ProxyValue,
} from "ocpp-ws-io/proxy";
import type { ProxyEvent, ProxySession, ProxyTransaction } from "./types.js";

/** Calls in flight whose answer has not come back yet. */
const MAX_EXCHANGES = 2000;
const MAX_CHARGERS = 1000;
const TRANSACTIONS_PER_CHARGER = 20;
const ERRORS_PER_CHARGER = 5;
/** The 1.6 calls that carry a transaction; 2.x sends each as a TransactionEvent. */
const LEGACY_ACTIONS = new Set([
  "StartTransaction",
  "MeterValues",
  "StopTransaction",
]);

interface CallSide {
  action: string;
  payload: ProxyPayload;
}

/** A charger's call: as the charger sent it, then as the proxy sent it on. */
interface Exchange {
  original: CallSide;
  translated?: CallSide;
}

interface Charger {
  sourceProtocol: string;
  targetProtocol: string;
  lastSeen: string;
  transactions: Map<string, ProxyTransaction>;
}

interface Connection {
  identity: string;
  sourceProtocol: string;
  targetProtocol: string;
}

function obj(value: ProxyValue): ProxyPayload | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value
    : null;
}

function int(value: ProxyValue): number | null {
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

function str(value: ProxyValue): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

function sideOf(message: OCPPMessage): CallSide | null {
  return "action" in message
    ? { action: message.action, payload: message.payload }
    : null;
}

function sides(exchange: Exchange): CallSide[] {
  return exchange.translated
    ? [exchange.original, exchange.translated]
    : [exchange.original];
}

function transactionEvent(exchange: Exchange): CallSide | undefined {
  return sides(exchange).find((side) => side.action === "TransactionEvent");
}

function transactionIdOf(event: CallSide | undefined): string | null {
  const info = event ? obj(event.payload.transactionInfo) : null;
  return info ? str(info.transactionId) : null;
}

/** Puts `key` last, and drops the oldest entry past `limit`. */
function touch<K, V>(map: Map<K, V>, key: K, value: V, limit: number) {
  map.delete(key);
  map.set(key, value);
  if (map.size <= limit) return;
  const oldest = map.keys().next();
  if (!oldest.done) map.delete(oldest.value);
}

function higher(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  return b === null ? a : Math.max(a, b);
}

function newer(a: string, b: string): string {
  return Date.parse(b) > Date.parse(a) ? b : a;
}

/**
 * Follows a charger's calls through the proxy to pair each 1.6 transaction id
 * with its 2.x id. Middlewares see a call before and after translation, then
 * its answer before and after, all under the call's message id. The 1.6 id of
 * a new transaction comes only in the answer to StartTransaction.
 */
export function createProxySessions() {
  const exchanges = new Map<string, Exchange>();
  const chargers = new Map<string, Charger>();
  const keyOf = (identity: string, messageId: string) =>
    `${identity}\n${messageId}`;

  function record(
    connection: Connection,
    transactionId: string,
    change: Pick<ProxyTransaction, "legacyId" | "lastSeqNo" | "eventType">,
  ) {
    const now = new Date().toISOString();
    const charger = chargers.get(connection.identity) ?? {
      sourceProtocol: connection.sourceProtocol,
      targetProtocol: connection.targetProtocol,
      lastSeen: now,
      transactions: new Map<string, ProxyTransaction>(),
    };
    const previous = charger.transactions.get(transactionId);
    touch(
      charger.transactions,
      transactionId,
      {
        transactionId,
        legacyId: change.legacyId ?? previous?.legacyId ?? null,
        lastSeqNo: higher(previous?.lastSeqNo ?? null, change.lastSeqNo),
        eventType: change.eventType ?? previous?.eventType ?? null,
        updatedAt: now,
      },
      TRANSACTIONS_PER_CHARGER,
    );
    touch(
      chargers,
      connection.identity,
      {
        ...charger,
        sourceProtocol: connection.sourceProtocol,
        targetProtocol: connection.targetProtocol,
        lastSeen: now,
      },
      MAX_CHARGERS,
    );
  }

  /** A charger's call, before (`pre`) or after (`post`) translation. */
  function observeCall(
    connection: Connection,
    message: OCPPMessage,
    phase: MiddlewarePhase,
  ) {
    const side = sideOf(message);
    if (!side) return;
    const key = keyOf(connection.identity, message.messageId);
    if (phase === "pre") {
      touch(exchanges, key, { original: side }, MAX_EXCHANGES);
      return;
    }
    const exchange = exchanges.get(key);
    if (!exchange) return;
    exchange.translated = side;
    const event = transactionEvent(exchange);
    const transactionId = transactionIdOf(event);
    if (!event || !transactionId) return;
    const legacy = sides(exchange).find((item) =>
      LEGACY_ACTIONS.has(item.action),
    );
    record(connection, transactionId, {
      legacyId: legacy ? int(legacy.payload.transactionId) : null,
      lastSeqNo: int(event.payload.seqNo),
      eventType: str(event.payload.eventType),
    });
  }

  /**
   * The answer to a charger's call. A StartTransaction answer on the 1.6 side
   * carries the 1.6 id. An answer to a CSMS's call that happens to reuse a
   * message id has no such pair, so it changes nothing.
   */
  function observeAnswer(
    connection: Connection,
    message: OCPPMessage,
    phase: MiddlewarePhase,
  ) {
    const key = keyOf(connection.identity, message.messageId);
    const exchange = exchanges.get(key);
    if (!exchange) return;
    if (phase === "post") exchanges.delete(key);
    if (!("payload" in message) || "action" in message) return;
    const starts = sides(exchange).some(
      (side) => side.action === "StartTransaction",
    );
    const transactionId = transactionIdOf(transactionEvent(exchange));
    const legacyId = int(message.payload.transactionId);
    if (starts && transactionId && legacyId !== null)
      record(connection, transactionId, {
        legacyId,
        lastSeqNo: null,
        eventType: null,
      });
  }

  /** The call ended in an error: its answer will not come. */
  function forget(identity: string, messageId: string) {
    exchanges.delete(keyOf(identity, messageId));
  }

  /** One entry per charger, from the retained proxy events and the transactions seen. */
  function sessions(events: ProxyEvent[]): ProxySession[] {
    const byIdentity = events.reduce((groups, event) => {
      const list = groups.get(event.identity);
      if (list) list.push(event);
      else groups.set(event.identity, [event]);
      return groups;
    }, new Map<string, ProxyEvent[]>());
    const identities = new Set([...byIdentity.keys(), ...chargers.keys()]);
    return [...identities]
      .map((identity): ProxySession => {
        const own = [...(byIdentity.get(identity) ?? [])].sort(
          (a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp),
        );
        const charger = chargers.get(identity);
        const latest = own[0];
        const failures = own.filter((event) => event.error);
        return {
          identity,
          sourceProtocol:
            latest?.sourceProtocol ?? charger?.sourceProtocol ?? "",
          targetProtocol:
            latest?.targetProtocol ?? charger?.targetProtocol ?? "",
          translations: own.length,
          errors: failures.length,
          lastSeen: newer(
            latest?.timestamp ?? charger?.lastSeen ?? "",
            charger?.lastSeen ?? latest?.timestamp ?? "",
          ),
          transactions: [...(charger?.transactions.values() ?? [])].reverse(),
          recentErrors: failures.slice(0, ERRORS_PER_CHARGER).map((event) => ({
            error: event.error ?? "",
            timestamp: event.timestamp,
          })),
        };
      })
      .sort((a, b) => Date.parse(b.lastSeen) - Date.parse(a.lastSeen));
  }

  return {
    observeCall,
    observeAnswer,
    forget,
    sessions,
    clear() {
      exchanges.clear();
      chargers.clear();
    },
  };
}
