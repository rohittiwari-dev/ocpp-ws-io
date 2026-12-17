import { randomUUID } from "node:crypto";
import type { JsonObject, JsonValue } from "../types/index.js";
import type {
  BatchTarget,
  CommandBatch,
  CommandBatchRequest,
} from "../types/operations.js";
import type { PersistedPart } from "./persist.js";
import { jsonValue } from "./plugin.js";

const MAX_TARGETS = 1000;
const MAX_IDENTITY_LENGTH = 255;
const MAX_PROTOCOLS = 8;
const MIN_TIMEOUT_MS = 1000;
const MAX_TIMEOUT_MS = 120_000;
const CONCURRENCY = 10;
const BATCHES_KEPT = 20;
const RESTARTED = "The board restarted before the charger answered.";
const BATCH_STATUSES: readonly CommandBatch["status"][] = [
  "running",
  "done",
  "stopped",
];
const TARGET_STATUSES: readonly BatchTarget["status"][] = [
  "queued",
  "pending",
  "succeeded",
  "failed",
  "skipped",
  "stopped",
];

export const BATCH_REQUEST_ERROR = `Provide 1 to ${MAX_TARGETS} stations, an action, protocols, a JSON object and a timeout from ${MIN_TIMEOUT_MS} to ${MAX_TIMEOUT_MS} ms`;

/** Where a charger is connected now. */
export interface BatchLocation {
  protocol: string;
  /** Set for a charger on another node. */
  node?: string;
}

export interface BatchSources {
  locate(identity: string): BatchLocation | undefined;
  send(
    identity: string,
    method: string,
    params: JsonObject,
    timeoutMs: number,
  ): Promise<JsonValue>;
}

const isObject = (value: JsonValue | undefined): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isIdentity = (value: JsonValue): value is string =>
  typeof value === "string" &&
  value.trim() !== "" &&
  value.length <= MAX_IDENTITY_LENGTH;

const isProtocol = (value: JsonValue): value is string =>
  typeof value === "string" && value !== "";

const listOf = <T extends JsonValue>(
  value: JsonValue | undefined,
  max: number,
  check: (item: JsonValue) => item is T,
): T[] | null =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.length <= max &&
  value.every(check)
    ? value.filter(check)
    : null;

/** Null when the body is not a batch request. */
export function readBatchRequest(
  body: JsonValue,
  isAction: (value: JsonValue | undefined) => value is string,
): CommandBatchRequest | null {
  if (!isObject(body)) return null;
  const identities = listOf(body.identities, MAX_TARGETS, isIdentity);
  const protocols = listOf(body.protocols, MAX_PROTOCOLS, isProtocol);
  const { method, params, timeoutMs } = body;
  const timeoutFits =
    typeof timeoutMs === "number" &&
    Number.isInteger(timeoutMs) &&
    timeoutMs >= MIN_TIMEOUT_MS &&
    timeoutMs <= MAX_TIMEOUT_MS;
  if (
    !identities ||
    !protocols ||
    !isAction(method) ||
    !isObject(params) ||
    !timeoutFits
  )
    return null;
  return { identities, method, params, protocols, timeoutMs };
}

const oneOf = <T extends string>(
  list: readonly T[],
  value: JsonValue | undefined,
): T | undefined => list.find((item) => item === value);

function readTarget(value: JsonValue): BatchTarget | null {
  if (!isObject(value) || typeof value.identity !== "string") return null;
  const status = oneOf(TARGET_STATUSES, value.status);
  if (!status) return null;
  const { node, result, error, durationMs } = value;
  return {
    identity: value.identity,
    protocol: typeof value.protocol === "string" ? value.protocol : null,
    status,
    ...(typeof node === "string" ? { node } : {}),
    ...(result === undefined ? {} : { result }),
    ...(typeof error === "string" ? { error } : {}),
    ...(typeof durationMs === "number" ? { durationMs } : {}),
  };
}

/** The board wrote the snapshot; this drops a batch it cannot read. */
function readBatch(value: JsonValue): CommandBatch | null {
  if (!isObject(value)) return null;
  const { id, timestamp, operator, method, params, timeoutMs, finishedAt } =
    value;
  const status = oneOf(BATCH_STATUSES, value.status);
  const protocols = listOf(value.protocols, MAX_PROTOCOLS, isProtocol);
  const saved = Array.isArray(value.targets) ? value.targets : [];
  const targets = saved
    .map(readTarget)
    .filter((target): target is BatchTarget => target !== null);
  if (
    typeof id !== "string" ||
    typeof timestamp !== "string" ||
    typeof operator !== "string" ||
    typeof method !== "string" ||
    !isObject(params) ||
    typeof timeoutMs !== "number" ||
    !status ||
    !protocols ||
    targets.length !== saved.length
  )
    return null;
  return {
    id,
    timestamp,
    operator,
    method,
    params,
    protocols,
    timeoutMs,
    status,
    targets,
    ...(typeof finishedAt === "string" ? { finishedAt } : {}),
  };
}

function restartedTarget(target: BatchTarget): BatchTarget {
  if (target.status === "queued") return { ...target, status: "stopped" };
  if (target.status === "pending")
    return { ...target, status: "failed", error: RESTARTED };
  return target;
}

/**
 * A batch saved while it ran, or while calls it sent were open: what had not
 * answered never will.
 */
function restarted(batch: CommandBatch, finishedAt: string): CommandBatch {
  return {
    ...batch,
    status: batch.status === "running" ? "stopped" : batch.status,
    finishedAt: batch.finishedAt ?? finishedAt,
    targets: batch.targets.map(restartedTarget),
  };
}

/** Sends one command to many chargers, a few at a time, one batch at a time. */
export function createBatches(sources: BatchSources) {
  let batches: CommandBatch[] = [];
  const find = (id: string) => batches.find((batch) => batch.id === id);

  function place(identity: string, protocols: string[]): BatchTarget {
    const found = sources.locate(identity);
    if (!found)
      return {
        identity,
        protocol: null,
        status: "skipped",
        error: "Not connected",
      };
    const fits = protocols.includes(found.protocol);
    return {
      identity,
      protocol: found.protocol,
      ...(found.node ? { node: found.node } : {}),
      status: fits ? "queued" : "skipped",
      ...(fits ? {} : { error: `Uses ${found.protocol}` }),
    };
  }

  function patch(id: string, index: number, change: Partial<BatchTarget>) {
    const batch = find(id);
    const target = batch?.targets[index];
    if (batch && target) batch.targets[index] = { ...target, ...change };
  }

  async function deliver(id: string, index: number) {
    const batch = find(id);
    const target = batch?.targets[index];
    if (!batch || !target) return;
    patch(id, index, { status: "pending" });
    const started = Date.now();
    try {
      const result = await sources.send(
        target.identity,
        batch.method,
        batch.params,
        batch.timeoutMs,
      );
      patch(id, index, {
        status: "succeeded",
        result,
        durationMs: Date.now() - started,
      });
    } catch (error) {
      patch(id, index, {
        status: "failed",
        error: error instanceof Error ? error.message : "Command failed",
        durationMs: Date.now() - started,
      });
    }
  }

  async function run(id: string, queue: number[]) {
    const work = async (): Promise<void> => {
      const index = find(id)?.status === "running" ? queue.shift() : undefined;
      if (index === undefined) return;
      await deliver(id, index);
      await work();
    };
    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, queue.length) }, work),
    );
    const batch = find(id);
    if (!batch) return;
    if (batch.status === "running") batch.status = "done";
    batch.finishedAt = new Date().toISOString();
  }

  /** Null while another batch runs. */
  function start(
    request: CommandBatchRequest,
    operator: string,
  ): CommandBatch | null {
    if (batches.some((batch) => batch.status === "running")) return null;
    const { identities, ...command } = request;
    const targets = [...new Set(identities)].map((identity) =>
      place(identity, request.protocols),
    );
    const batch: CommandBatch = {
      ...command,
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      operator,
      status: "running",
      targets,
    };
    batches = [batch, ...batches].slice(0, BATCHES_KEPT);
    void run(
      batch.id,
      targets.flatMap((target, index) =>
        target.status === "queued" ? [index] : [],
      ),
    );
    return batch;
  }

  /** Chargers not yet sent to are skipped; sent ones still get their answer. */
  function stop(id: string): CommandBatch | undefined {
    const batch = find(id);
    if (batch?.status !== "running") return batch;
    batch.status = "stopped";
    batch.targets = batch.targets.map((target) =>
      target.status === "queued" ? { ...target, status: "stopped" } : target,
    );
    return batch;
  }

  const part: PersistedPart = {
    key: "batches",
    snapshot: () => jsonValue(batches),
    restore(value) {
      if (!Array.isArray(value)) return;
      const restartedAt = new Date().toISOString();
      const saved = value
        .map(readBatch)
        .filter((batch): batch is CommandBatch => batch !== null);
      batches = [
        ...batches,
        ...saved.map((batch) => restarted(batch, restartedAt)),
      ].slice(0, BATCHES_KEPT);
    },
  };

  return {
    part,
    start,
    stop,
    list: (): CommandBatch[] => batches,
    /** Sends nothing more; calls already sent end with the server or their timeout. */
    close() {
      batches.forEach((batch) => {
        stop(batch.id);
      });
    },
  };
}
