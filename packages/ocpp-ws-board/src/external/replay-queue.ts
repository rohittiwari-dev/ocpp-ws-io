import {
  type QueuedReplayCommand,
  readReplayQueue,
  removeReplayCommand,
} from "ocpp-ws-io/plugins";
import type {
  BoardReplayOptions,
  ConnectionRecord,
  ReplayCommand,
  ReplayQueue,
  ReplayQueueReport,
} from "./types.js";

/** Offline chargers whose queues one report reads. */
const MAX_CHECKED = 200;
/** Commands read per queue. */
const PER_QUEUE = 100;
/** Queues read from Redis at once. */
const CONCURRENCY = 10;
const READ_ERROR = "The board could not read the replay queues from Redis";

export const REPLAY_DISABLED: ReplayQueueReport = {
  enabled: false,
  queues: [],
  checked: 0,
  limited: false,
};

function toCommand(command: QueuedReplayCommand): ReplayCommand {
  return {
    messageId: command.messageId,
    method: command.method,
    params: command.params,
    attempts: command.attempts,
    queuedAt:
      command.queuedAt === null
        ? null
        : new Date(command.queuedAt).toISOString(),
  };
}

async function inBatches<T, R>(
  items: T[],
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const head = await Promise.all(items.slice(0, CONCURRENCY).map(work));
  return [...head, ...(await inBatches(items.slice(CONCURRENCY), work))];
}

/** Most recently disconnected first, so a long list shows the newest outages. */
function newestOutageFirst(a: ConnectionRecord, b: ConnectionRecord) {
  return (b.disconnectedAt ?? "").localeCompare(a.disconnectedAt ?? "");
}

/**
 * The commands `replayBufferPlugin` holds for the chargers this board knows
 * are offline. Only offline chargers are read: a charger's queue is sent when
 * it connects.
 */
export function createReplayQueue(
  { redis, prefix }: BoardReplayOptions,
  chargers: () => Promise<ConnectionRecord[]>,
  report: (error: Error) => void,
) {
  const where = prefix === undefined ? {} : { prefix };
  return {
    async report(): Promise<ReplayQueueReport> {
      const offline = (await chargers())
        .filter((record) => record.status !== "online")
        .sort(newestOutageFirst);
      const checked = offline.slice(0, MAX_CHECKED);
      try {
        const queues = await inBatches(
          checked,
          async (record): Promise<ReplayQueue> => ({
            identity: record.identity,
            status: record.status,
            commands: (
              await readReplayQueue(redis, record.identity, {
                ...where,
                limit: PER_QUEUE,
              })
            ).map(toCommand),
          }),
        );
        return {
          enabled: true,
          queues: queues.filter((queue) => queue.commands.length > 0),
          checked: checked.length,
          limited: offline.length > MAX_CHECKED,
        };
      } catch (error) {
        report(error instanceof Error ? error : new Error(String(error)));
        return { ...REPLAY_DISABLED, enabled: true, error: READ_ERROR };
      }
    },
    /** False when the command is no longer queued. Rejects when Redis fails. */
    remove(identity: string, messageId: string): Promise<boolean> {
      return removeReplayCommand(redis, identity, messageId, where);
    },
  };
}
