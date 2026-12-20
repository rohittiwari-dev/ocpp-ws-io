import { TimeoutError } from "../core/errors.js";
import { createId } from "../core/util.js";
import type { DisconnectClientOptions } from "../types/calls.js";
import type { JsonValue } from "../types/json.js";
import type { AnyOCPPProtocol } from "../types/protocol.js";
import {
  adapterDeadlineMs,
  type MessagingContext,
  publishRemoteCall,
  publishRemoteResult,
  REMOTE_RESPONSE_GRACE_MS,
} from "./messaging.js";
import {
  canRoutePresence,
  lookupPresence,
  removePresenceFenced,
} from "./presence.js";

// Closing a charger's connection by identity: on this node directly, on
// another node by asking it over its unicast channel. The request names the
// charger in `identity`, never `target`: a node older than 3.2.1 reads
// `target` as a call to deliver, and finding no charger answers "not found".

const DISCONNECT_TYPE = "disconnect";

/** A field of a message from another node, before it is checked. */
function field(message: object, key: string): JsonValue | undefined {
  if (!Object.hasOwn(message, key)) return undefined;
  // The adapter delivers parsed JSON (or, in memory, the object as sent).
  return (message as Record<string, JsonValue>)[key];
}

const isText = (value: JsonValue | undefined): value is string =>
  typeof value === "string" && value !== "";

const OPTIONAL_CHECKS: Record<
  keyof DisconnectClientOptions,
  (value: JsonValue) => boolean
> = {
  code: (value) => Number.isInteger(value),
  reason: (value) => typeof value === "string",
  awaitPending: (value) => typeof value === "boolean",
  force: (value) => typeof value === "boolean",
  timeoutMs: (value) =>
    typeof value === "number" && Number.isFinite(value) && value >= 0,
};

const OPTION_KEYS = Object.keys(
  OPTIONAL_CHECKS,
) as (keyof DisconnectClientOptions)[];

/** The close options another node sent, or `null` when one has the wrong type. */
function readOptions(message: object): DisconnectClientOptions | null {
  const present = OPTION_KEYS.filter(
    (key) => field(message, key) !== undefined,
  );
  const valid = present.every((key) => {
    const value = field(message, key);
    return value !== undefined && OPTIONAL_CHECKS[key](value);
  });
  if (!valid) return null;
  return Object.fromEntries(
    present.map((key) => [key, field(message, key)]),
  ) as DisconnectClientOptions;
}

/** Only the options `close()` reads, without undefined values. */
function wireOptions(
  options: DisconnectClientOptions,
): DisconnectClientOptions {
  return Object.fromEntries(
    OPTION_KEYS.filter((key) => options[key] !== undefined).map((key) => [
      key,
      options[key],
    ]),
  ) as DisconnectClientOptions;
}

export function isDisconnectRequest(message: unknown): message is object {
  return (
    typeof message === "object" &&
    message !== null &&
    field(message, "__type") === DISCONNECT_TYPE
  );
}

/**
 * Close the charger's connection wherever it is. Resolves `true` when one
 * was closed, `false` when no node holds one.
 */
export async function routeDisconnect<P extends AnyOCPPProtocol>(
  ctx: MessagingContext<P>,
  identity: string,
  options: DisconnectClientOptions,
): Promise<boolean> {
  const local = ctx.clientsByIdentity.get(identity);
  if (local) {
    await local.close(wireOptions(options));
    return true;
  }
  if (!canRoutePresence(ctx.presence)) return false;
  const nodeId = await lookupPresence(ctx.presence, identity);
  if (!nodeId || nodeId === ctx.nodeId) return false;
  if (!(await ctx.isNodeAlive(nodeId))) {
    removePresenceFenced(ctx.presence, identity, nodeId);
    return false;
  }
  const correlationId = createId();
  const timeoutMs =
    adapterDeadlineMs(
      ctx.callTimeoutMs,
      options.timeoutMs === undefined
        ? undefined
        : { timeoutMs: options.timeoutMs },
    ) + (ctx.remoteCallGraceMs ?? REMOTE_RESPONSE_GRACE_MS);
  const closed = new Promise<boolean>((resolve, reject) => {
    const timer = setTimeout(() => {
      ctx.pendingRemoteCalls.delete(correlationId);
      reject(
        new TimeoutError(
          `Remote disconnect of "${identity}" via node ${nodeId} timed out after ${timeoutMs}ms`,
        ),
      );
    }, timeoutMs);
    ctx.pendingRemoteCalls.set(correlationId, {
      resolve: (result) => resolve(result === true),
      reject,
      timer,
      targetNode: nodeId,
    });
  });
  // Not awaited first: the timer above settles the call whatever the
  // transport does, as in routeCall.
  void publishRemoteCall(ctx, nodeId, correlationId, {
    __type: DISCONNECT_TYPE,
    source: ctx.nodeId,
    correlationId,
    identity,
    ...wireOptions(options),
  });
  return await closed;
}

/**
 * Another node asks this one to close a connection. Answers `true` once it is
 * closed, `false` when this node does not hold it, and an error for a
 * malformed request or a close that fails. Never rejects.
 */
export async function handleRemoteDisconnect<P extends AnyOCPPProtocol>(
  ctx: MessagingContext<P>,
  message: object,
): Promise<void> {
  const source = field(message, "source");
  const correlationId = field(message, "correlationId");
  if (!isText(source) || !isText(correlationId)) return;
  const reply = { source, correlationId };
  const identity = field(message, "identity");
  const options = readOptions(message);
  if (!isText(identity) || !options) {
    await publishRemoteResult(ctx, reply, {
      ok: false,
      error: { code: "GenericError", message: "Malformed disconnect request" },
    });
    return;
  }
  const client = ctx.clientsByIdentity.get(identity);
  if (!client) {
    removePresenceFenced(ctx.presence, identity);
    await publishRemoteResult(ctx, reply, { ok: true, result: false });
    return;
  }
  try {
    await client.close(options);
    await publishRemoteResult(ctx, reply, { ok: true, result: true });
  } catch (error: unknown) {
    const failure = error instanceof Error ? error : new Error(String(error));
    await publishRemoteResult(ctx, reply, {
      ok: false,
      error: {
        code: "GenericError",
        name: failure.name,
        message: failure.message,
      },
    });
  }
}
