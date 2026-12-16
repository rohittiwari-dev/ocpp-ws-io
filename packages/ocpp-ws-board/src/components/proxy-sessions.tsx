import { IconChevronDown, IconChevronRight } from "@tabler/icons-react";
import { Fragment, useState } from "react";
import { time } from "@/lib/export";
import type { ProxySession, ProxyTransaction } from "@/types";
import { Empty, Status } from "./workspace";

/** Columns of the session row, for the expanded row's span. */
const COLUMNS = 7;

const EVENT_TONE: Record<string, "mint" | "blue" | "neutral"> = {
  Started: "mint",
  Updated: "blue",
  Ended: "neutral",
};

function isOpen(transaction: ProxyTransaction) {
  return transaction.eventType !== "Ended";
}

function SessionDetail({ session }: { session: ProxySession }) {
  return (
    <div className="proxy-session-detail">
      <div>
        <h4>Transactions</h4>
        {session.transactions.length > 0 ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">2.x transaction ID</th>
                  <th scope="col">1.6 transaction ID</th>
                  <th scope="col">Last seqNo</th>
                  <th scope="col">State</th>
                  <th scope="col">Updated</th>
                </tr>
              </thead>
              <tbody>
                {session.transactions.map((transaction) => (
                  <tr key={transaction.transactionId}>
                    <td>
                      <code>{transaction.transactionId}</code>
                    </td>
                    <td>
                      {transaction.legacyId === null ? (
                        <span className="muted">Not paired yet</span>
                      ) : (
                        <code>{transaction.legacyId}</code>
                      )}
                    </td>
                    <td>{transaction.lastSeqNo ?? ""}</td>
                    <td>
                      <Status
                        tone={
                          EVENT_TONE[transaction.eventType ?? ""] ?? "neutral"
                        }
                      >
                        {transaction.eventType ?? "Unknown"}
                      </Status>
                    </td>
                    <td className="nowrap muted">
                      {time(transaction.updatedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">
            No TransactionEvent has passed through the proxy for this charger.
          </p>
        )}
      </div>
      <div>
        <h4>Recent translation errors</h4>
        {session.recentErrors.length > 0 ? (
          <ul className="proxy-session-errors">
            {session.recentErrors.map((item) => (
              <li key={`${item.timestamp}-${item.error}`}>
                <span className="nowrap muted">{time(item.timestamp)}</span>{" "}
                <span>{item.error}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">None among the retained proxy events.</p>
        )}
      </div>
    </div>
  );
}

/** Chargers that talk through the protocol proxy, with their transactions. */
export function ProxySessions({ sessions }: { sessions: ProxySession[] }) {
  const [expanded, setExpanded] = useState<string | null>(null);
  if (sessions.length === 0)
    return (
      <Empty title="No charger has talked through the proxy yet">
        Chargers appear here after their first message passes through
        board.proxyMiddleware.
      </Empty>
    );
  return (
    <div className="table-panel">
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th className="expand-indicator-cell" aria-label="Expand" />
              <th scope="col">Charger</th>
              <th scope="col">Translation</th>
              <th scope="col">Translations</th>
              <th scope="col">Errors</th>
              <th scope="col">Open transactions</th>
              <th scope="col">Last seen</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((session) => {
              const open = expanded === session.identity;
              return (
                <Fragment key={session.identity}>
                  <tr>
                    <td className="expand-indicator-cell">
                      <button
                        type="button"
                        className="expand-toggle-btn"
                        aria-expanded={open}
                        aria-label={`${open ? "Hide" : "Show"} proxy details for ${session.identity}`}
                        onClick={() =>
                          setExpanded(open ? null : session.identity)
                        }
                      >
                        {open ? (
                          <IconChevronDown size={15} />
                        ) : (
                          <IconChevronRight size={15} />
                        )}
                      </button>
                    </td>
                    <td>
                      <strong>{session.identity}</strong>
                    </td>
                    <td className="nowrap">
                      {session.sourceProtocol} to {session.targetProtocol}
                    </td>
                    <td>{session.translations}</td>
                    <td
                      className={session.errors > 0 ? "proxy-errors-count" : ""}
                    >
                      {session.errors}
                    </td>
                    <td>{session.transactions.filter(isOpen).length}</td>
                    <td className="nowrap muted">{time(session.lastSeen)}</td>
                  </tr>
                  {open && (
                    <tr className="expanded-row">
                      <td colSpan={COLUMNS} className="expanded-cell">
                        <SessionDetail session={session} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
