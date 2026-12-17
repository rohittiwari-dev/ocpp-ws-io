import { IconTrash } from "@tabler/icons-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Status } from "@/components/workspace";
import { useResource } from "@/hooks/use-resource";
import { api } from "@/lib/api";
import { time } from "@/lib/export";
import { sentenceCase } from "@/lib/utils";
import type { ReplayCommand, ReplayQueue, ReplayQueueReport } from "@/types";

const POLL_MS = 10_000;
const PAYLOAD_PREVIEW = 80;

function preview(command: ReplayCommand) {
  const text = JSON.stringify(command.params);
  return text.length > PAYLOAD_PREVIEW
    ? `${text.slice(0, PAYLOAD_PREVIEW)}...`
    : text;
}

function QueuedRow({
  identity,
  command,
  canDiscard,
  onDiscarded,
}: {
  identity: string;
  command: ReplayCommand;
  canDiscard: boolean;
  onDiscarded: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");

  async function discard() {
    try {
      await api.del<{ removed: true }>(
        `/replay-queue/${encodeURIComponent(identity)}/${encodeURIComponent(command.messageId)}`,
      );
      onDiscarded();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Discard failed.");
      setConfirming(false);
      onDiscarded();
    }
  }

  return (
    <tr>
      <td>
        <strong>{command.method}</strong>
      </td>
      <td>{command.queuedAt ? time(command.queuedAt) : "Not recorded"}</td>
      <td>{command.attempts}</td>
      <td>
        <code className="replay-payload">{preview(command)}</code>
      </td>
      {canDiscard && (
        <td className="replay-actions">
          {error && (
            <span className="replay-error" role="alert">
              {error}
            </span>
          )}
          {confirming ? (
            <>
              <button
                type="button"
                className="button danger"
                onClick={() => void discard()}
              >
                Discard {command.method}
              </button>
              <button
                type="button"
                className="button"
                onClick={() => setConfirming(false)}
              >
                Keep
              </button>
            </>
          ) : (
            <button
              type="button"
              className="button"
              aria-label={`Discard ${command.method} for ${identity}`}
              onClick={() => setConfirming(true)}
            >
              <IconTrash size={15} />
              <span>Discard</span>
            </button>
          )}
        </td>
      )}
    </tr>
  );
}

function ChargerQueue({
  queue,
  canDiscard,
  onDiscarded,
}: {
  queue: ReplayQueue;
  canDiscard: boolean;
  onDiscarded: () => void;
}) {
  return (
    <li className="replay-charger">
      <div className="replay-charger-head">
        <Link to={`/connection/view/${encodeURIComponent(queue.identity)}`}>
          {queue.identity}
        </Link>
        <Status tone="yellow">{sentenceCase(queue.status)}</Status>
        <span className="muted">{queue.commands.length} waiting</span>
      </div>
      <div className="table-scroll">
        <table aria-label={`Commands waiting for ${queue.identity}`}>
          <thead>
            <tr>
              <th>Action</th>
              <th>Queued</th>
              <th>Failed replays</th>
              <th>Payload</th>
              {canDiscard && <th aria-label="Actions" />}
            </tr>
          </thead>
          <tbody>
            {queue.commands.map((command) => (
              <QueuedRow
                key={command.messageId}
                identity={queue.identity}
                command={command}
                canDiscard={canDiscard}
                onDiscarded={onDiscarded}
              />
            ))}
          </tbody>
        </table>
      </div>
    </li>
  );
}

/** The commands `replayBufferPlugin` holds for offline chargers. Hidden without `replayBuffer`. */
export function ReplayQueuePanel({
  canOperate,
  commandsEnabled,
}: {
  canOperate: boolean;
  commandsEnabled: boolean;
}) {
  const replay = useResource<ReplayQueueReport>("/replay-queue", POLL_MS);
  const report = replay.data;
  if (!report?.enabled) return null;
  const waiting = report.queues.reduce(
    (sum, queue) => sum + queue.commands.length,
    0,
  );
  return (
    <section className="batch-section" aria-labelledby="replay-heading">
      <div className="section-heading">
        <div>
          <h2 id="replay-heading">Waiting to replay</h2>
          <span className="muted">
            Commands the replay buffer holds for offline chargers. Each is sent
            when its charger reconnects, unless it is older than the plugin's
            maxQueueAgeMs by then.
          </span>
        </div>
      </div>
      <div className="table-panel">
        {report.error && (
          <p className="message-error-callout" role="alert">
            {report.error}
          </p>
        )}
        {!report.error && waiting === 0 && (
          <p className="replay-empty">
            No commands are waiting. The board checked {report.checked} offline
            chargers.
          </p>
        )}
        {report.limited && (
          <p className="replay-empty">
            Only the 200 most recently disconnected chargers are checked.
          </p>
        )}
        {report.queues.length > 0 && (
          <ul className="replay-list" aria-label="Queued commands">
            {report.queues.map((queue) => (
              <ChargerQueue
                key={queue.identity}
                queue={queue}
                canDiscard={canOperate && commandsEnabled}
                onDiscarded={replay.refresh}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
