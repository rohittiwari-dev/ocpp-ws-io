import { IconArrowsDiff, IconX } from "@tabler/icons-react";
import { useMemo } from "react";
import { time } from "@/lib/export";
import { diffJson } from "@/lib/json-diff";
import type { JsonDiffEntry, JsonValue, StoredMessage } from "@/types";
import { Status } from "./workspace";

const KIND: Record<
  JsonDiffEntry["kind"],
  { label: string; tone: "mint" | "rose" | "yellow" }
> = {
  added: { label: "Added", tone: "mint" },
  removed: { label: "Removed", tone: "rose" },
  changed: { label: "Changed", tone: "yellow" },
};

const body = (message: StoredMessage) => message.params ?? message.payload;
const show = (value: JsonValue) => JSON.stringify(value);

/** Up to two frames picked on the Messages page, and the differences between their payloads. */
export function MessageCompare({
  messages,
  onRemove,
  onClear,
}: {
  messages: readonly StoredMessage[];
  onRemove: (id: string) => void;
  onClear: () => void;
}) {
  const [first, second] = messages;
  const entries = useMemo(
    () => (first && second ? diffJson(body(first), body(second)) : []),
    [first, second],
  );
  if (!first) return null;
  return (
    <section className="message-compare" aria-label="Frame comparison">
      <header className="message-compare-header">
        <div>
          <IconArrowsDiff size={16} />
          <strong>
            {second ? "Comparing two frames" : "Pick one more frame to compare"}
          </strong>
        </div>
        <button type="button" className="button secondary sm" onClick={onClear}>
          <IconX size={13} /> Clear
        </button>
      </header>
      <div className="message-compare-frames">
        {[first, second].map((message, index) =>
          message ? (
            <div className="message-compare-frame" key={message.id}>
              <span className="message-compare-tag">
                {index === 0 ? "A" : "B"}
              </span>
              <div>
                <strong>{message.method}</strong>
                <span className="muted">
                  {message.type} {message.direction === "IN" ? "from" : "to"}{" "}
                  {message.identity}
                </span>
                <small className="muted">
                  {time(message.timestamp)}, #{message.messageId}
                </small>
              </div>
              <button
                type="button"
                className="action-btn"
                aria-label={`Remove frame ${index === 0 ? "A" : "B"} from the comparison`}
                onClick={() => onRemove(message.id)}
              >
                <IconX size={14} />
              </button>
            </div>
          ) : (
            <div className="message-compare-frame is-empty" key="empty">
              Use the compare button on another row.
            </div>
          ),
        )}
      </div>
      {second &&
        (entries.length === 0 ? (
          <p className="muted">The two payloads are identical.</p>
        ) : (
          <div className="table-scroll">
            <table className="message-compare-table">
              <thead>
                <tr>
                  <th>Path</th>
                  <th>Change</th>
                  <th>A</th>
                  <th>B</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.path} data-kind={entry.kind}>
                    <td>
                      <code>{entry.path || "(whole payload)"}</code>
                    </td>
                    <td>
                      <Status tone={KIND[entry.kind].tone}>
                        {KIND[entry.kind].label}
                      </Status>
                    </td>
                    <td>
                      <code>
                        {entry.kind === "added" ? "" : show(entry.before)}
                      </code>
                    </td>
                    <td>
                      <code>
                        {entry.kind === "removed" ? "" : show(entry.after)}
                      </code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
    </section>
  );
}
