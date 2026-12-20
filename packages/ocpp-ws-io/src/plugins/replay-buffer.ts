import type { MiddlewareFunction } from "../core/middleware.js";
import { unchecked } from "../core/unchecked.js";
import { createId } from "../core/util.js";
import type { CallOptions } from "../types/calls.js";
import type {
  MiddlewareContext,
  OCPPPlugin,
  PluginLogger,
} from "../types/index.js";
import type { JsonValue } from "../types/json.js";
import { ConnectionState, MessageType } from "../types/protocol.js";

const DEFAULT_PREFIX = "ocpp:replay:";
/** The `stop` index Redis reads as the end of a list. */
const LIST_END = -1;
const DEFAULT_READ_LIMIT = 1000;

export interface ReplayRedisLike {
  rpush(key: string, ...values: string[]): Promise<number>;
  lpop(key: string): Promise<string | null>;
  /**
   * Push back onto the head of the queue.
   *
   * Optional so an existing client object keeps working, but without it a
   * command whose replay fails cannot be returned to the queue and is dropped
   * — see `maxReplayAttempts`. Both ioredis and node-redis provide it.
   */
  lpush?(key: string, ...values: string[]): Promise<number>;
  /**
   * Set a key's time to live, in seconds.
   *
   * Optional. With it, a queue whose charger never comes back is removed
   * once its newest command is past `maxQueueAgeMs`, when replaying it would
   * discard every command anyway. Both ioredis and node-redis provide it.
   */
  expire?(key: string, seconds: number): Promise<number>;
}

/**
 * Actions whose meaning does not depend on when they arrive.
 *
 * A starting point for {@link ReplayBufferOptions.replayable}, not a rule —
 * these read state or ask the charger to report something, so replaying one
 * late is at worst redundant. Everything absent from this list acts on the
 * connector's *current* situation, which is precisely what has changed while
 * the charger was away:
 *
 * - `RemoteStartTransaction` starts a charge for the driver it was queued for,
 *   on a connector where somebody else may now be plugged in.
 * - `RemoteStopTransaction` carries a `transactionId` the charger may have
 *   reused, so it can stop an unrelated session.
 * - `UnlockConnector` releases whichever cable is in the connector now.
 * - `Reset` and `ChangeAvailability` interrupt whatever is running.
 *
 * Spread it and add back what your deployment can justify:
 *
 * ```ts
 * replayBufferPlugin({
 *   redis,
 *   replayable: [...SAFE_TO_REPLAY, "RemoteStopTransaction"],
 * })
 * ```
 */
export const SAFE_TO_REPLAY: readonly string[] = [
  "GetConfiguration",
  "GetCompositeSchedule",
  "GetDiagnostics",
  "GetLocalListVersion",
  "GetLog",
  "GetInstalledCertificateIds",
  "TriggerMessage",
  "ExtendedTriggerMessage",
  "DataTransfer",
  "GetBaseReport",
  "GetReport",
  "GetVariables",
  "GetMonitoringReport",
  "GetChargingProfiles",
  "GetTransactionStatus",
];

/**
 * What a caller receives when a command was queued rather than delivered.
 *
 * Returned in place of the charge point's own response while
 * {@link ReplayBufferOptions.syntheticResponse} is on. `status` is `"Queued"`
 * rather than `"Accepted"` on purpose: in OCPP, `Accepted` is the charge
 * point's commitment to carry the command out, and a caller that cannot tell
 * the two apart will report a session as starting when nothing has reached the
 * charger.
 *
 * ```ts
 * const res = await server.sendToClient(id, "RemoteStartTransaction", params);
 * if (isQueuedOffline(res)) {
 *   // tell the driver it is pending, not that it started
 * }
 * ```
 */
export interface QueuedOfflineResponse {
  status: "Queued";
  queued: true;
  /** When it entered the queue, ISO 8601. */
  queuedAt: string;
  note: string;
}

/** Narrow a response to the queued-offline case. */
export function isQueuedOffline(
  response: unknown,
): response is QueuedOfflineResponse {
  return (
    typeof response === "object" &&
    response !== null &&
    (response as { queued?: unknown }).queued === true &&
    (response as { status?: unknown }).status === "Queued"
  );
}

export interface ReplayBufferOptions {
  /** User-provided Redis instance */
  redis: ReplayRedisLike;

  /**
   * Prefix for Redis keys
   * @default "ocpp:replay:"
   */
  prefix?: string | undefined;

  /**
   * Resolve the caller's promise with a {@link QueuedOfflineResponse} when a
   * command is queued, instead of letting the call fail.
   * @default true
   *
   * The response is `{ status: "Queued", queued: true, ... }` — deliberately
   * **not** `"Accepted"`, which in OCPP is the charge point's own commitment
   * to carry the command out. Check it with {@link isQueuedOffline} and tell
   * the driver the command is pending rather than done.
   *
   * Set `false` to have the original offline error thrown instead. The command
   * is still queued either way; this only decides how the caller hears about
   * it.
   */
  syntheticResponse?: boolean | undefined;

  /**
   * Maximum number of messages to flush concurrently on reconnection.
   * Prevents overwhelming a freshly-connected client.
   * @default 5
   */
  flushConcurrency?: number | undefined;

  /**
   * Delay in ms between each flush batch to avoid overwhelming the client.
   * @default 200
   */
  flushDelayMs?: number | undefined;

  /**
   * How many times one queued command may be replayed before it is dropped.
   * @default 3
   *
   * A command is removed from Redis before it is replayed, and the interceptor
   * only re-queues errors that look like a closed socket. Anything else — a
   * timeout, a CALLERROR from the charger, a rejection from another plugin —
   * used to lose the command outright, in a plugin whose whole purpose is not
   * losing them. A failed replay is now returned to the head of the queue
   * until this many attempts have been made, then dropped with an error.
   *
   * Requires `lpush` on the Redis client. Set `0` for the previous
   * behaviour of one attempt and no return to the queue.
   */
  maxReplayAttempts?: number | undefined;

  /**
   * How old a queued command may be when the charger reconnects, before it is
   * discarded instead of replayed. (default: 300000 — five minutes)
   *
   * **This is the safety mechanism of this plugin, not a tuning knob.** These
   * commands act on whatever the connector is doing at the moment they arrive,
   * not on the situation that prompted them. A `RemoteStartTransaction` queued
   * for one driver and delivered an hour later reaches a connector where a
   * different driver has since started a session with an offline RFID tag —
   * and starts, or bills, the wrong person. `UnlockConnector` releases a cable
   * that now belongs to someone else. `RemoteStopTransaction` carries a
   * `transactionId` that a charger may well have reused by then.
   *
   * The offline window this plugin is for is a network blip of seconds to
   * minutes. Past that the world has moved on and the command is not merely
   * late, it is wrong. Expired entries are dropped with a warning.
   *
   * Set `0` to disable expiry and replay regardless of age — only when every
   * queued command is genuinely time-independent.
   */
  maxQueueAgeMs?: number | undefined;

  /**
   * Which commands may still be replayed. Unset replays everything that is
   * within `maxQueueAgeMs`.
   *
   * Give an array to allow only those actions — an allow-list, not a
   * deny-list, so an action nobody anticipated is dropped rather than replayed
   * by default:
   *
   * ```ts
   * replayable: [...SAFE_TO_REPLAY, "RemoteStopTransaction"],
   * ```
   *
   * Give a function when the decision depends on more than the action — how
   * long it has waited, say, since a `GetConfiguration` is safe whenever it
   * lands and a `RemoteStartTransaction` stops being safe quickly:
   *
   * ```ts
   * replayable: (action, ageMs) =>
   *   action.startsWith("Get") || ageMs < 30_000,
   * ```
   *
   * It is asked twice: when a command would be queued, with an age of 0, and
   * again when it is replayed. A command it refuses at 0 is not queued, so its
   * caller gets the usual offline error instead of a `Queued` answer for a
   * command that would never be sent.
   *
   * See {@link SAFE_TO_REPLAY} for a starting point.
   */
  replayable?:
    | (string[] | ((action: string, ageMs: number) => boolean))
    | undefined;

  /**
   * Optional logger. Falls back to silent no-op if not provided.
   */
  logger?: PluginLogger | undefined;
}

/**
 * Replay Buffer Plugin (Level 3: Interceptor)
 *
 * Provides a persistent, distributed offline queue for backend-initiated
 * commands (like RemoteStopTransaction or UnlockConnector).
 *
 * A command for a charger that is not connected is queued in Redis: a
 * `sendToClient()` for an identity no node has (through `onClientNotFound`),
 * a `call()` on a connection whose charger has gone, and a call cut off by a
 * dropped socket. The queue is sent when the charger reconnects, to this node
 * or another. A timeout or CALLERROR on a live connection is not queued.
 *
 * ⚠️ **A queued command acts on whatever the connector is doing when it
 * arrives, not on the situation that prompted it.** That is only safe while
 * the gap is short. A `RemoteStartTransaction` queued for one driver and
 * delivered an hour later reaches a connector where a different driver has
 * since started a session with an offline RFID tag, and starts or bills the
 * wrong person; `UnlockConnector` releases a cable that is now somebody
 * else's; `RemoteStopTransaction` carries a `transactionId` the charger may
 * have reused. `maxQueueAgeMs` (default five minutes) exists for exactly this
 * and is the safety mechanism of the plugin, not a tuning knob — use
 * `replayable` for finer control per action.
 *
 * `syntheticResponse` is on by default and resolves the caller with
 * `{ status: "Queued", queued: true, ... }` — never `"Accepted"`, which in
 * OCPP is the charge point's own commitment to carry the command out. Narrow
 * it with `isQueuedOffline()` and report the command as pending rather than
 * done.
 *
 * @example
 * ```ts
 * server.plugin(replayBufferPlugin({
 *   redis,
 *   flushConcurrency: 3,
 *   logger: pino(),
 * }));
 * ```
 */
export function replayBufferPlugin(options: ReplayBufferOptions): OCPPPlugin {
  const redis = options.redis;
  const prefix = options.prefix ?? DEFAULT_PREFIX;
  const synthetic = options.syntheticResponse ?? true;
  const flushConcurrency = options.flushConcurrency ?? 5;
  const flushDelayMs = options.flushDelayMs ?? 200;
  const maxReplayAttempts = options.maxReplayAttempts ?? 3;
  const maxQueueAgeMs = options.maxQueueAgeMs ?? 300_000;
  const log = options.logger;

  // Track active flush operations so we can wait on shutdown
  const activeFlushes = new Set<Promise<void>>();

  function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * How many times this command has already been replayed.
   *
   * The count rides in a fifth slot appended to the queued frame. Entries
   * written before this existed have four, and read as zero attempts.
   */
  function readAttempts(parsed: readonly JsonValue[]): number {
    const n = parsed[4];
    return typeof n === "number" && Number.isFinite(n) ? n : 0;
  }

  // An array is an allow-list, so an action nobody anticipated is dropped
  // rather than replayed. Resolved once here rather than per command.
  const allowed = Array.isArray(options.replayable)
    ? new Set(options.replayable)
    : null;

  function isReplayable(action: string, ageMs: number): boolean {
    if (allowed) return allowed.has(action);
    if (typeof options.replayable === "function") {
      return options.replayable(action, ageMs);
    }
    return true;
  }

  /**
   * How long this command has been queued, or null when it predates the
   * timestamp. Entries with no stamp are replayed rather than discarded —
   * dropping a queue on upgrade would be its own kind of loss.
   */
  function readAgeMs(parsed: readonly JsonValue[]): number | null {
    const queuedAt = parsed[5];
    if (typeof queuedAt !== "number" || !Number.isFinite(queuedAt)) return null;
    return Math.max(0, Date.now() - queuedAt);
  }

  /**
   * Store a command for the charger's next connection. False when Redis
   * refused it, which the caller reports as the original failure.
   */
  async function queueCommand(
    identity: string,
    messageId: string,
    method: string,
    params: unknown,
  ): Promise<boolean> {
    const queueKey = `${prefix}${identity}`;
    // Slots five and six carry the replay attempt count and the moment this
    // was queued. Entries written before those existed have four and read as
    // no attempts and unknown age.
    const payload = JSON.stringify([
      2,
      messageId,
      method,
      params,
      0,
      Date.now(),
    ]);
    try {
      await redis.rpush(queueKey, payload);
    } catch (redisErr) {
      log?.error?.(
        `[replay-buffer] Redis rpush failed for ${identity}:`,
        redisErr instanceof Error ? redisErr : new Error(String(redisErr)),
      );
      return false;
    }
    if (redis.expire && maxQueueAgeMs > 0) {
      await redis
        .expire(queueKey, Math.ceil(maxQueueAgeMs / 1000))
        .catch(() => {});
    }
    log?.warn?.(
      `[replay-buffer] Queued offline command: ${method} for ${identity}`,
    );
    return true;
  }

  /**
   * What the caller gets for a queued command. "Queued", not "Accepted": in
   * OCPP, Accepted is the charger's own commitment to carry the command out,
   * so a CSMS that got it told the driver their session was starting when
   * nothing had reached the charger.
   */
  function queuedResponse(): QueuedOfflineResponse {
    return {
      status: "Queued",
      queued: true,
      queuedAt: new Date().toISOString(),
      note: "Charge point offline — queued for replay when it reconnects",
    };
  }

  // The options object of each replay in flight. A replay that fails goes back
  // to the queue through the flush below, which keeps its attempt count and
  // its original queue time, so the interceptor leaves it alone.
  const replays = new WeakSet<CallOptions>();

  return {
    name: "replay-buffer",

    async onClientNotFound(call) {
      // Queue only what a replay would send: a "Queued" answer for a command
      // the flush then discards tells the caller it is pending (testing-3-2 B3).
      if (!isReplayable(call.method, 0)) return undefined;
      const queued = await queueCommand(
        call.identity,
        createId(),
        call.method,
        call.params,
      );
      return queued && synthetic ? queuedResponse() : undefined;
    },

    onConnection(client) {
      const queueKey = `${prefix}${client.identity}`;

      // 1. Inject middleware to intercept OUTGOING calls to offline clients
      const interceptor: MiddlewareFunction<MiddlewareContext> = async (
        ctx,
        next,
      ) => {
        // A SEND (OCPP 2.1) expects no answer and is not a CALL: queuing one
        // would replay it later as a CALL, and swallow its error.
        if (ctx.type !== "outgoing_call" || ctx.unconfirmed) {
          return next();
        }

        try {
          return await next();
        } catch (err: unknown) {
          // Offline by the connection's state, not the error's text: a socket
          // that dropped mid-call rejects with "Connection closed (1006: )",
          // which the old text checks never matched (report H3). A timeout or
          // a CALLERROR on a live connection is not offline.
          if (
            client.state === ConnectionState.OPEN ||
            replays.has(ctx.options) ||
            !isReplayable(ctx.method, 0)
          ) {
            throw err;
          }
          const queued = await queueCommand(
            client.identity,
            ctx.messageId,
            ctx.method,
            ctx.params,
          );
          if (queued && synthetic) return queuedResponse();
          // Not synthetic: the caller still hears of the failure, though the
          // command is queued.
          throw err;
        }
      };

      client.use(interceptor);

      // 2. Flush any pending messages with bounded concurrency
      const flushPromise = (async () => {
        try {
          let inflight = 0;
          // Replays are fired without awaiting, so failures are collected here
          // and returned to the queue once the drain has finished. Pushing back
          // inside the loop would hand the very next lpop the same message.
          const pending: Promise<void>[] = [];
          const requeue: string[] = [];

          // eslint-disable-next-line no-constant-condition
          while (true) {
            const msg = await redis.lpop(queueKey);
            if (!msg) break;

            let parsed: JsonValue;
            try {
              parsed = JSON.parse(msg);
            } catch {
              log?.warn?.(
                `[replay-buffer] Skipping unparseable queued message for ${client.identity}`,
              );
              continue;
            }

            if (!Array.isArray(parsed) || parsed[0] !== 2) continue;

            const action = String(parsed[2]);
            const params = parsed[3];
            if (
              params === null ||
              typeof params !== "object" ||
              Array.isArray(params)
            ) {
              log?.warn?.(
                `[replay-buffer] Skipping queued ${action} for ${client.identity}: its params are not an object`,
              );
              continue;
            }
            const ageMs = readAgeMs(parsed);

            // These commands act on whatever the connector is doing when they
            // arrive, not on the situation that prompted them. Replayed late
            // enough, a RemoteStartTransaction reaches a connector where a
            // different driver has since started a session with an offline
            // tag, and starts or bills the wrong person; UnlockConnector
            // releases a cable that is now somebody else's.
            if (maxQueueAgeMs > 0 && ageMs !== null && ageMs > maxQueueAgeMs) {
              log?.warn?.(
                `[replay-buffer] Discarding ${action} for ${client.identity}: queued ${Math.round(ageMs / 1000)}s ago, past the ${Math.round(maxQueueAgeMs / 1000)}s limit`,
              );
              continue;
            }

            if (!isReplayable(action, ageMs ?? 0)) {
              log?.warn?.(
                `[replay-buffer] Discarding ${action} for ${client.identity}: not in the replayable set`,
              );
              continue;
            }

            // Send through the client's call(), which assigns a fresh message ID.
            const replayOptions: CallOptions = {};
            replays.add(replayOptions);
            pending.push(
              client.call(unchecked(action), params, replayOptions).then(
                () => {},
                (callErr: unknown) => {
                  const reason =
                    callErr instanceof Error
                      ? callErr
                      : new Error(String(callErr));
                  // The interceptor re-queues a closed socket. Every other
                  // failure reaches here having already been lpop'd, so
                  // without this the command is simply gone.
                  const attempts = readAttempts(parsed) + 1;
                  const exhausted =
                    maxReplayAttempts <= 0 || attempts >= maxReplayAttempts;

                  if (exhausted || !redis.lpush) {
                    log?.error?.(
                      `[replay-buffer] Dropping queued ${action} for ${client.identity} after ${attempts} attempt(s):`,
                      reason,
                    );
                    return;
                  }

                  log?.warn?.(
                    `[replay-buffer] Replay of ${action} for ${client.identity} failed (attempt ${attempts}), returning it to the queue:`,
                    reason,
                  );
                  requeue.push(
                    JSON.stringify([
                      2,
                      parsed[1],
                      parsed[2],
                      parsed[3],
                      attempts,
                      // The original queue time is kept deliberately. Stamping
                      // it afresh on each retry would let a command outlive
                      // the age limit indefinitely by being retried.
                      parsed[5],
                    ]),
                  );
                },
              ),
            );

            inflight++;

            // Throttle: wait between batches to respect callConcurrency
            if (inflight >= flushConcurrency) {
              await sleep(flushDelayMs);
              inflight = 0;
            }
          }

          // Wait for the replays before deciding what survived, then restore
          // the failures at the head so their order relative to each other is
          // kept and they are tried first on the next flush.
          await Promise.allSettled(pending);
          if (requeue.length > 0 && redis.lpush) {
            await redis
              .lpush(queueKey, ...requeue.reverse())
              .catch((pushErr: unknown) => {
                log?.error?.(
                  `[replay-buffer] Could not return ${requeue.length} command(s) to the queue for ${client.identity}:`,
                  pushErr instanceof Error
                    ? pushErr
                    : new Error(String(pushErr)),
                );
              });
          }
        } catch (err) {
          log?.error?.(
            `[replay-buffer] Error flushing queue for ${client.identity}:`,
            err instanceof Error ? err : new Error(String(err)),
          );
        }
      })();

      activeFlushes.add(flushPromise);
      flushPromise.finally(() => activeFlushes.delete(flushPromise));
    },

    async onClosing() {
      // Wait for any active flush operations to complete before shutdown
      if (activeFlushes.size > 0) {
        await Promise.allSettled([...activeFlushes]);
      }
    },

    onClose() {
      activeFlushes.clear();
    },
  };
}

/**
 * The Redis methods {@link readReplayQueue} and {@link removeReplayCommand}
 * use. ioredis and node-redis have both.
 */
export interface ReplayQueueRedis {
  lrange(key: string, start: number, stop: number): Promise<string[]>;
  lrem(key: string, count: number, element: string): Promise<number>;
}

/** Where the queues are, as given to {@link replayBufferPlugin}. */
export interface ReplayQueueOptions {
  /**
   * The plugin's key prefix.
   * @default "ocpp:replay:"
   */
  prefix?: string | undefined;
}

/** A command waiting in a charger's replay queue. */
export interface QueuedReplayCommand {
  messageId: string;
  method: string;
  params: JsonValue;
  /** How many replays of it have failed so far. */
  attempts: number;
  /**
   * When it was queued, in milliseconds since the epoch. `null` for an entry
   * written before the plugin stamped the time.
   */
  queuedAt: number | null;
}

function readQueuedCommand(entry: string): QueuedReplayCommand | null {
  let parsed: JsonValue;
  try {
    parsed = JSON.parse(entry);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed[0] !== MessageType.CALL) return null;
  const [, messageId, method, params, attempts, queuedAt] = parsed;
  if (typeof messageId !== "string" || typeof method !== "string") return null;
  return {
    messageId,
    method,
    params: params ?? null,
    attempts:
      typeof attempts === "number" && Number.isFinite(attempts) ? attempts : 0,
    queuedAt:
      typeof queuedAt === "number" && Number.isFinite(queuedAt)
        ? queuedAt
        : null,
  };
}

/**
 * The commands {@link replayBufferPlugin} holds for a charger, oldest first:
 * the order they will be replayed in. Reads at most `limit` entries, and
 * leaves out an entry it cannot read.
 */
export async function readReplayQueue(
  redis: Pick<ReplayQueueRedis, "lrange">,
  identity: string,
  options: ReplayQueueOptions & {
    /** @default 1000 */
    limit?: number;
  } = {},
): Promise<QueuedReplayCommand[]> {
  const limit = options.limit ?? DEFAULT_READ_LIMIT;
  if (!Number.isInteger(limit) || limit < 1) return [];
  const entries = await redis.lrange(
    `${options.prefix ?? DEFAULT_PREFIX}${identity}`,
    0,
    limit - 1,
  );
  return entries
    .map(readQueuedCommand)
    .filter((command): command is QueuedReplayCommand => command !== null);
}

/**
 * Removes one queued command, so it is never replayed. Resolves `false` when
 * the command is no longer queued: it was replayed, discarded or removed.
 */
export async function removeReplayCommand(
  redis: ReplayQueueRedis,
  identity: string,
  messageId: string,
  options: ReplayQueueOptions = {},
): Promise<boolean> {
  const key = `${options.prefix ?? DEFAULT_PREFIX}${identity}`;
  const entries = await redis.lrange(key, 0, LIST_END);
  const entry = entries.find(
    (candidate) => readQueuedCommand(candidate)?.messageId === messageId,
  );
  if (entry === undefined) return false;
  return (await redis.lrem(key, 1, entry)) > 0;
}
