import {
  IconAlertCircle,
  IconBroadcast,
  IconChevronDown,
  IconChevronRight,
  IconLoader2,
  IconPlayerStop,
  IconSend,
  IconSpeakerphone,
} from "@tabler/icons-react";
import { Fragment, useState } from "react";
import { Empty, JsonView, Search, Status } from "@/components/workspace";
import { useResource } from "@/hooks/use-resource";
import { api } from "@/lib/api";
import { time } from "@/lib/export";
import { cn } from "@/lib/utils";
import type { ConnectionRecord, JsonValue } from "@/types";
import type {
  BatchTarget,
  CommandBatch,
  CommandPreset,
} from "@/types/operations";
import { BATCH_PRESETS } from "@/types/presets";

const POLL_MS = 3000;
const SHORT_TIMEOUT_MS = 10_000;
const MIDDLE_TIMEOUT_MS = 30_000;
const LONG_TIMEOUT_MS = 60_000;
const MAX_TIMEOUT_MS = 120_000;
const TIMEOUTS = [
  SHORT_TIMEOUT_MS,
  MIDDLE_TIMEOUT_MS,
  LONG_TIMEOUT_MS,
  MAX_TIMEOUT_MS,
];
const MS_PER_SECOND = 1000;
const KNOWN_PROTOCOLS = ["ocpp1.6", "ocpp2.0.1", "ocpp2.1"];
const JSON_INDENT = 2;

const TARGET_TONES: Record<
  BatchTarget["status"],
  Parameters<typeof Status>[0]["tone"]
> = {
  queued: "neutral",
  pending: "blue",
  succeeded: "mint",
  failed: "rose",
  skipped: "neutral",
  stopped: "neutral",
};

const count = (batch: CommandBatch, ...statuses: BatchTarget["status"][]) =>
  batch.targets.filter((target) => statuses.includes(target.status)).length;

function batchTone(batch: CommandBatch) {
  if (batch.status === "running") return "blue";
  if (count(batch, "failed") > 0) return "yellow";
  return batch.status === "done" ? "mint" : "neutral";
}

function summary(batch: CommandBatch) {
  const sent = batch.targets.length - count(batch, "skipped");
  const answered = count(batch, "succeeded", "failed");
  const parts = [`${answered} of ${sent} answered`];
  const failed = count(batch, "failed");
  const skipped = count(batch, "skipped");
  const stopped = count(batch, "stopped");
  if (failed) parts.push(`${failed} failed`);
  if (stopped) parts.push(`${stopped} not sent`);
  if (skipped) parts.push(`${skipped} skipped`);
  return parts.join(", ");
}

function readParams(text: string): JsonValue | null {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function BatchComposer({
  chargers,
  running,
  defaultTimeoutMs,
  onSent,
}: {
  chargers: ConnectionRecord[];
  running: boolean;
  defaultTimeoutMs: number;
  onSent: () => void;
}) {
  const present = [
    ...new Set([...KNOWN_PROTOCOLS, ...chargers.map((item) => item.protocol)]),
  ];
  const [method, setMethod] = useState("TriggerMessage");
  const [payload, setPayload] = useState(
    JSON.stringify({ requestedMessage: "Heartbeat" }, null, JSON_INDENT),
  );
  const [description, setDescription] = useState("");
  const [protocols, setProtocols] = useState<Set<string>>(
    () => new Set(KNOWN_PROTOCOLS),
  );
  // Unticked chargers: a charger that comes online before Send is included.
  const [excluded, setExcluded] = useState<Set<string>>(() => new Set());
  const [search, setSearch] = useState("");
  const [chosenTimeout, setTimeoutMs] = useState<number | null>(null);
  const timeoutMs = chosenTimeout ?? defaultTimeoutMs;
  const timeouts = TIMEOUTS.includes(timeoutMs)
    ? TIMEOUTS
    : [...TIMEOUTS, timeoutMs].sort((a, b) => a - b);
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const eligible = chargers.filter((item) => protocols.has(item.protocol));
  const term = search.trim().toLowerCase();
  const shown = eligible.filter(
    (item) => !term || item.identity.toLowerCase().includes(term),
  );
  const targets = eligible.filter((item) => !excluded.has(item.identity));

  const choose = (preset: CommandPreset) => {
    setMethod(preset.method);
    setPayload(JSON.stringify(preset.params, null, JSON_INDENT));
    setDescription(preset.description);
    setProtocols(new Set(preset.protocols));
    setExcluded(new Set());
    setAcknowledged(false);
    setError("");
  };

  const toggleProtocol = (protocol: string) => {
    const next = new Set(protocols);
    if (next.has(protocol)) next.delete(protocol);
    else next.add(protocol);
    setProtocols(next);
    setAcknowledged(false);
  };

  const toggleCharger = (identity: string) => {
    const next = new Set(excluded);
    if (next.has(identity)) next.delete(identity);
    else next.add(identity);
    setExcluded(next);
    setAcknowledged(false);
  };

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = readParams(payload);
    if (!params || typeof params !== "object" || Array.isArray(params)) {
      setError("The payload must be a JSON object.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api.post<CommandBatch>("/commands/batch", {
        identities: targets.map((item) => item.identity),
        method,
        params,
        protocols: [...protocols],
        timeoutMs,
      });
      onSent();
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "The batch did not start.",
      );
    } finally {
      setBusy(false);
      setAcknowledged(false);
    }
  }

  return (
    <form className="command-panel batch-composer" onSubmit={send}>
      <div className="command-panel-body">
        <div className="preset-chips-strip">
          {BATCH_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              className={cn(
                "preset-chip-btn",
                preset.method === "SetDisplayMessage" && "batch-emergency",
              )}
              onClick={() => choose(preset)}
            >
              {preset.method === "SetDisplayMessage" ? (
                <IconSpeakerphone size={13} />
              ) : (
                <IconBroadcast size={13} />
              )}
              <span>{preset.name}</span>
            </button>
          ))}
        </div>
        {description && (
          <p className="muted batch-description">{description}</p>
        )}

        <fieldset className="batch-protocols">
          <legend className="field-label">Protocols the payload fits</legend>
          {present.length === 0 && (
            <span className="muted">No online chargers.</span>
          )}
          {present.map((protocol) => (
            <label key={protocol} className="batch-check">
              <input
                type="checkbox"
                checked={protocols.has(protocol)}
                onChange={() => toggleProtocol(protocol)}
              />
              <span>
                {protocol} (
                {chargers.filter((item) => item.protocol === protocol).length})
              </span>
            </label>
          ))}
        </fieldset>

        <div className="batch-targets">
          <div className="batch-targets-bar">
            <Search
              value={search}
              onChange={setSearch}
              placeholder="Filter chargers..."
            />
            <button
              type="button"
              className="button"
              onClick={() => {
                const ticked = new Set(shown.map((item) => item.identity));
                setExcluded(
                  new Set([...excluded].filter((id) => !ticked.has(id))),
                );
                setAcknowledged(false);
              }}
            >
              Tick shown ({shown.length})
            </button>
            <button
              type="button"
              className="button"
              onClick={() => {
                setExcluded(
                  new Set([...excluded, ...shown.map((item) => item.identity)]),
                );
                setAcknowledged(false);
              }}
            >
              Untick shown
            </button>
          </div>
          <ul className="batch-charger-list" aria-label="Chargers to send to">
            {shown.map((item) => (
              <li key={item.identity}>
                <label className="batch-check">
                  <input
                    type="checkbox"
                    checked={!excluded.has(item.identity)}
                    onChange={() => toggleCharger(item.identity)}
                  />
                  <span>{item.identity}</span>
                  <span className="muted">
                    {item.protocol}
                    {item.remote && item.node ? `, node ${item.node}` : ""}
                  </span>
                </label>
              </li>
            ))}
            {shown.length === 0 && (
              <li className="muted">No online chargers on these protocols.</li>
            )}
          </ul>
        </div>

        <div className="form-subgrid-2">
          <label className="field">
            <span>Action</span>
            <input
              className="text-input"
              pattern="[A-Za-z][A-Za-z0-9_.:-]{0,127}"
              value={method}
              onChange={(event) => {
                setMethod(event.target.value);
                setAcknowledged(false);
              }}
              aria-label="Batch action"
              spellCheck={false}
              required
            />
          </label>
          <label className="field">
            <span>Timeout per charger</span>
            <select
              className="text-input"
              value={timeoutMs}
              onChange={(event) => setTimeoutMs(Number(event.target.value))}
              aria-label="Batch timeout"
            >
              {timeouts.map((value) => (
                <option key={value} value={value}>
                  {value / MS_PER_SECOND} s
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          <span>Payload</span>
          <div className="code-editor-card">
            <textarea
              className="code-editor-textarea"
              aria-label="Batch payload"
              spellCheck={false}
              required
              value={payload}
              onChange={(event) => {
                setPayload(event.target.value);
                setAcknowledged(false);
              }}
            />
          </div>
        </label>

        <label className="safety-review-banner">
          <input
            type="checkbox"
            required
            checked={acknowledged}
            onChange={(event) => setAcknowledged(event.target.checked)}
          />
          <div>
            <strong>Safety Confirmation</strong>
            <p className="muted batch-safety">
              I reviewed the action and the {targets.length} chargers. Each one
              gets it now, through its own node.
            </p>
          </div>
        </label>
        {error && (
          <div className="message-error-callout" role="alert">
            <IconAlertCircle size={18} />
            <div>
              <strong>Batch Error</strong>
              <p>{error}</p>
            </div>
          </div>
        )}
        {running && (
          <p className="muted">
            A batch is running. Stop it or wait for it before sending another.
          </p>
        )}
        <div>
          <button
            type="submit"
            className="button primary"
            disabled={
              busy ||
              running ||
              !acknowledged ||
              targets.length === 0 ||
              !method.trim()
            }
          >
            {busy ? (
              <IconLoader2 size={17} className="animate-spin" />
            ) : (
              <IconSend size={17} />
            )}
            <span>Send to {targets.length} chargers</span>
          </button>
        </div>
      </div>
    </form>
  );
}

function BatchTargets({ batch }: { batch: CommandBatch }) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Charger</th>
            <th>Node</th>
            <th>Outcome</th>
            <th>Duration</th>
            <th>Answer</th>
          </tr>
        </thead>
        <tbody>
          {batch.targets.map((target) => (
            <tr key={target.identity}>
              <td>{target.identity}</td>
              <td>{target.node ?? "This node"}</td>
              <td>
                <Status tone={TARGET_TONES[target.status]}>
                  {target.status}
                </Status>
              </td>
              <td>
                {target.durationMs === undefined
                  ? ""
                  : `${target.durationMs} ms`}
              </td>
              <td>
                {target.result === undefined ? (
                  target.error
                ) : (
                  <JsonView value={target.result} />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BatchList({
  batches,
  canOperate,
  onChange,
}: {
  batches: CommandBatch[];
  canOperate: boolean;
  onChange: () => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function stop(id: string) {
    try {
      await api.post<CommandBatch>(`/commands/batches/${id}/stop`, {});
      setError("");
      onChange();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Stop failed.");
    }
  }

  if (batches.length === 0)
    return (
      <Empty title="No batches yet">
        A batch sends one command to many chargers, such as an emergency message
        on every display.
      </Empty>
    );
  return (
    <div className="table-panel">
      {error && (
        <p className="message-error-callout" role="alert">
          {error}
        </p>
      )}
      <ul className="batch-list" aria-label="Batches">
        {batches.map((batch) => {
          const expanded = open === batch.id;
          const sent = batch.targets.length - count(batch, "skipped");
          return (
            <Fragment key={batch.id}>
              <li className="batch-row">
                <button
                  type="button"
                  className="batch-toggle"
                  aria-expanded={expanded}
                  onClick={() => setOpen(expanded ? null : batch.id)}
                >
                  {expanded ? (
                    <IconChevronDown size={16} />
                  ) : (
                    <IconChevronRight size={16} />
                  )}
                  <strong>{batch.method}</strong>
                  <Status tone={batchTone(batch)}>{batch.status}</Status>
                  <span>{summary(batch)}</span>
                  <span className="muted">
                    {time(batch.timestamp)}, {batch.operator}
                  </span>
                </button>
                <progress
                  value={count(batch, "succeeded", "failed")}
                  max={Math.max(sent, 1)}
                  aria-label={`${batch.method} progress`}
                />
                {canOperate && batch.status === "running" && (
                  <button
                    type="button"
                    className="button"
                    onClick={() => void stop(batch.id)}
                  >
                    <IconPlayerStop size={15} />
                    <span>Stop</span>
                  </button>
                )}
              </li>
              {expanded && (
                <li className="batch-detail">
                  <BatchTargets batch={batch} />
                </li>
              )}
            </Fragment>
          );
        })}
      </ul>
    </div>
  );
}

/** One command to many chargers, on every node; viewers see the batches only. */
export function CommandBatches({
  chargers,
  canOperate,
  commandsEnabled,
  defaultTimeoutMs,
}: {
  chargers: ConnectionRecord[];
  canOperate: boolean;
  commandsEnabled: boolean;
  defaultTimeoutMs: number;
}) {
  const batches = useResource<CommandBatch[]>("/commands/batches", POLL_MS);
  const running = (batches.data ?? []).some(
    (batch) => batch.status === "running",
  );
  return (
    <section className="batch-section" aria-labelledby="batch-heading">
      <div className="section-heading">
        <div>
          <h2 id="batch-heading">Send to many chargers</h2>
          <span className="muted">
            One command to every charger you pick, on this node and the others,
            ten at a time.
          </span>
        </div>
      </div>
      {canOperate && commandsEnabled && (
        <BatchComposer
          chargers={chargers}
          running={running}
          defaultTimeoutMs={defaultTimeoutMs}
          onSent={batches.refresh}
        />
      )}
      <BatchList
        batches={batches.data ?? []}
        canOperate={canOperate}
        onChange={batches.refresh}
      />
    </section>
  );
}
