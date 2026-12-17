import { describe, expect, it } from "vitest";
import {
  readReplayQueue,
  removeReplayCommand,
  replayBufferPlugin,
} from "../src/plugins/replay-buffer.js";

/** An in-memory stand-in for the Redis list commands. */
function fakeRedis() {
  const lists = new Map<string, string[]>();
  const list = (key: string) => lists.get(key) ?? [];
  return {
    lists,
    rpush: async (key: string, ...values: string[]) => {
      lists.set(key, [...list(key), ...values]);
      return list(key).length;
    },
    lpush: async (key: string, ...values: string[]) => {
      lists.set(key, [...values, ...list(key)]);
      return list(key).length;
    },
    lpop: async (key: string) => {
      const [first, ...rest] = list(key);
      lists.set(key, rest);
      return first ?? null;
    },
    lrange: async (key: string, start: number, stop: number) =>
      list(key).slice(start, stop === -1 ? undefined : stop + 1),
    lrem: async (key: string, _count: number, element: string) => {
      const index = list(key).indexOf(element);
      if (index === -1) return 0;
      lists.set(
        key,
        list(key).filter((_, at) => at !== index),
      );
      return 1;
    },
  };
}

const offline = (method: string, params: object) =>
  ({ identity: "CP001", method, params, options: {} }) as never;

function client(call: (method: string) => Promise<unknown>) {
  return {
    identity: "CP001",
    protocol: "ocpp1.6",
    handshake: { remoteAddress: "127.0.0.1" },
    use: () => {},
    call,
  } as never;
}

const SETTLE_MS = 30;
const settle = () => new Promise((r) => setTimeout(r, SETTLE_MS));
const CALL = 2;
const CALLRESULT = 3;
const FAILED_TWICE = 2;
const QUEUED_AT = 1_700_000_000_000;
const NOT_AN_ID = 7;

describe("P9: reading a replay queue", () => {
  it("reads what the plugin queued, oldest first", async () => {
    const redis = fakeRedis();
    const plugin = replayBufferPlugin({ redis });
    const before = Date.now();
    await plugin.onClientNotFound?.(
      offline("UnlockConnector", { connectorId: 1 }),
    );
    await plugin.onClientNotFound?.(
      offline("TriggerMessage", { requestedMessage: "Heartbeat" }),
    );

    const queue = await readReplayQueue(redis, "CP001");
    expect(queue.map((command) => command.method)).toEqual([
      "UnlockConnector",
      "TriggerMessage",
    ]);
    expect(queue[0]?.params).toEqual({ connectorId: 1 });
    expect(queue[0]?.attempts).toBe(0);
    expect(queue[0]?.queuedAt).toBeGreaterThanOrEqual(before);
    expect(typeof queue[0]?.messageId).toBe("string");
  });

  it("uses the prefix and limit, reads old entries and skips unreadable ones", async () => {
    const redis = fakeRedis();
    const legacy = JSON.stringify([CALL, "old", "Reset", { type: "Soft" }]);
    const current = JSON.stringify([
      CALL,
      "new",
      "ClearCache",
      {},
      FAILED_TWICE,
      QUEUED_AT,
    ]);
    redis.lists.set("q:CP001", [
      legacy,
      "not json",
      JSON.stringify([CALLRESULT, "answer", "Heartbeat", {}]),
      JSON.stringify([CALL, NOT_AN_ID, "Reset", {}]),
      current,
    ]);

    expect(await readReplayQueue(redis, "CP001", { prefix: "q:" })).toEqual([
      {
        messageId: "old",
        method: "Reset",
        params: { type: "Soft" },
        attempts: 0,
        queuedAt: null,
      },
      {
        messageId: "new",
        method: "ClearCache",
        params: {},
        attempts: FAILED_TWICE,
        queuedAt: QUEUED_AT,
      },
    ]);
    expect(
      (await readReplayQueue(redis, "CP001", { prefix: "q:", limit: 1 })).map(
        (command) => command.messageId,
      ),
    ).toEqual(["old"]);
    expect(
      await readReplayQueue(redis, "CP001", { prefix: "q:", limit: 0 }),
    ).toEqual([]);
    expect(await readReplayQueue(redis, "CP001")).toEqual([]);
  });
});

describe("P9: removing a queued command", () => {
  it("removes one command, which the next connection then does not replay", async () => {
    const redis = fakeRedis();
    const plugin = replayBufferPlugin({ redis });
    await plugin.onClientNotFound?.(
      offline("UnlockConnector", { connectorId: 1 }),
    );
    await plugin.onClientNotFound?.(
      offline("TriggerMessage", { requestedMessage: "Heartbeat" }),
    );
    const [unlock] = await readReplayQueue(redis, "CP001");
    if (!unlock) throw new Error("nothing queued");

    expect(await removeReplayCommand(redis, "CP001", unlock.messageId)).toBe(
      true,
    );
    expect(await removeReplayCommand(redis, "CP001", unlock.messageId)).toBe(
      false,
    );
    expect(await removeReplayCommand(redis, "CP001", "unknown")).toBe(false);
    expect(
      (await readReplayQueue(redis, "CP001")).map((command) => command.method),
    ).toEqual(["TriggerMessage"]);

    const replayed: string[] = [];
    plugin.onConnection?.(
      client(async (method) => {
        replayed.push(method);
        return {};
      }),
    );
    await settle();
    expect(replayed).toEqual(["TriggerMessage"]);
  });

  it("removes from the queue under the given prefix only", async () => {
    const redis = fakeRedis();
    const entry = JSON.stringify([CALL, "m-1", "Reset", {}, 0, Date.now()]);
    redis.lists.set("ocpp:replay:CP001", [entry]);
    redis.lists.set("other:CP001", [entry]);

    expect(
      await removeReplayCommand(redis, "CP001", "m-1", { prefix: "other:" }),
    ).toBe(true);
    expect(redis.lists.get("other:CP001")).toEqual([]);
    expect(redis.lists.get("ocpp:replay:CP001")).toEqual([entry]);
  });
});
