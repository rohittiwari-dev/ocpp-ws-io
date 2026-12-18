import { describe, expect, it, vi } from "vitest";
import {
  isQueuedOffline,
  replayBufferPlugin,
  SAFE_TO_REPLAY,
} from "../src/plugins/replay-buffer.js";

/**
 * A queued command acts on whatever the connector is doing when it arrives,
 * not on the situation that prompted it. With no expiry, a
 * RemoteStartTransaction queued for one driver and delivered an hour later
 * reaches a connector where a different driver has since started a session
 * with an offline RFID tag — and starts, or bills, the wrong person.
 * UnlockConnector releases a cable that now belongs to someone else, and
 * RemoteStopTransaction carries a transactionId a charger may have reused.
 */

function fakeRedis() {
  const lists = new Map<string, string[]>();
  return {
    lists,
    seed: (key: string, items: string[]) => lists.set(key, [...items]),
    rpush: async (key: string, ...v: string[]) => {
      const l = lists.get(key) ?? [];
      l.push(...v);
      lists.set(key, l);
      return l.length;
    },
    lpush: async (key: string, ...v: string[]) => {
      const l = lists.get(key) ?? [];
      l.unshift(...v);
      lists.set(key, l);
      return l.length;
    },
    lpop: async (key: string) => (lists.get(key) ?? []).shift() ?? null,
  };
}

const QUEUE = "ocpp:replay:CP001";

/** A queued frame, optionally stamped as having been queued `agoMs` ago. */
const entry = (method: string, agoMs?: number) =>
  JSON.stringify(
    agoMs === undefined
      ? [2, "mid-1", method, { idTag: "USER-A" }]
      : [2, "mid-1", method, { idTag: "USER-A" }, 0, Date.now() - agoMs],
  );

function client(call: () => Promise<unknown>) {
  return {
    identity: "CP001",
    protocol: "ocpp1.6",
    handshake: { remoteAddress: "127.0.0.1" },
    use: () => {},
    call,
  } as never;
}

const settle = () => new Promise((r) => setTimeout(r, 30));

describe("a command queued long before the charger came back", () => {
  it("does not replay a RemoteStart queued an hour ago", async () => {
    const redis = fakeRedis();
    redis.seed(QUEUE, [entry("RemoteStartTransaction", 60 * 60 * 1000)]);
    const call = vi.fn(() => Promise.resolve({ status: "Accepted" }));

    const plugin = replayBufferPlugin({ redis: redis as never });
    plugin.onConnection?.(client(call));
    await settle();

    // The driver it was queued for left long ago; someone else may be charging.
    expect(call).not.toHaveBeenCalled();
    expect(redis.lists.get(QUEUE) ?? []).toHaveLength(0);
  });

  it("still replays one queued seconds ago, which is the real use case", async () => {
    const redis = fakeRedis();
    redis.seed(QUEUE, [entry("RemoteStopTransaction", 3_000)]);
    const call = vi.fn(() => Promise.resolve({ status: "Accepted" }));

    const plugin = replayBufferPlugin({ redis: redis as never });
    plugin.onConnection?.(client(call));
    await settle();

    expect(call).toHaveBeenCalledTimes(1);
  });

  it("says which command it discarded and how old it was", async () => {
    const redis = fakeRedis();
    redis.seed(QUEUE, [entry("UnlockConnector", 30 * 60 * 1000)]);
    const warnings: string[] = [];

    const plugin = replayBufferPlugin({
      redis: redis as never,
      logger: { warn: (m: unknown) => warnings.push(String(m)), error: () => {} },
    });
    plugin.onConnection?.(client(() => Promise.resolve({})));
    await settle();

    expect(warnings.some((w) => w.includes("UnlockConnector"))).toBe(true);
    expect(warnings.some((w) => w.includes("Discarding"))).toBe(true);
  });

  it("honours a caller's own per-action policy", async () => {
    const redis = fakeRedis();
    redis.seed(QUEUE, [
      entry("GetConfiguration", 10_000),
      entry("RemoteStartTransaction", 10_000),
    ]);
    const seen: string[] = [];

    const plugin = replayBufferPlugin({
      redis: redis as never,
      // Reads are safe whenever they land; starting a charge is not.
      replayable: (action) => action.startsWith("Get"),
    });
    plugin.onConnection?.(
      client(((m: string) => {
        seen.push(m);
        return Promise.resolve({});
      }) as never),
    );
    await settle();

    expect(seen).toEqual(["GetConfiguration"]);
  });

  it("replays an entry queued before the timestamp existed", async () => {
    const redis = fakeRedis();
    // Four slots — written by a previous version. Dropping these on upgrade
    // would be its own kind of loss.
    redis.seed(QUEUE, [entry("Reset")]);
    const call = vi.fn(() => Promise.resolve({}));

    const plugin = replayBufferPlugin({ redis: redis as never });
    plugin.onConnection?.(client(call));
    await settle();

    expect(call).toHaveBeenCalledTimes(1);
  });

  it("does not let retries refresh the age and outlive the limit", async () => {
    const redis = fakeRedis();
    // Old enough that it should expire, but with an attempt already recorded.
    redis.seed(QUEUE, [
      JSON.stringify([
        2,
        "mid-1",
        "RemoteStartTransaction",
        {},
        1,
        Date.now() - 10 * 60 * 1000,
      ]),
    ]);
    const call = vi.fn(() => Promise.reject(new Error("nope")));

    const plugin = replayBufferPlugin({ redis: redis as never });
    plugin.onConnection?.(client(call));
    await settle();

    expect(call).not.toHaveBeenCalled();
    expect(redis.lists.get(QUEUE) ?? []).toHaveLength(0);
  });

  it("replays regardless of age when expiry is disabled", async () => {
    const redis = fakeRedis();
    redis.seed(QUEUE, [entry("GetDiagnostics", 24 * 60 * 60 * 1000)]);
    const call = vi.fn(() => Promise.resolve({}));

    const plugin = replayBufferPlugin({
      redis: redis as never,
      maxQueueAgeMs: 0,
    });
    plugin.onConnection?.(client(call));
    await settle();

    expect(call).toHaveBeenCalledTimes(1);
  });
});

describe("replayable as an allow-list", () => {
  it("accepts an array of action names", async () => {
    const redis = fakeRedis();
    redis.seed(QUEUE, [
      entry("GetConfiguration", 10_000),
      entry("RemoteStartTransaction", 10_000),
      entry("UnlockConnector", 10_000),
    ]);
    const seen: string[] = [];

    const plugin = replayBufferPlugin({
      redis: redis as never,
      replayable: ["GetConfiguration"],
    });
    plugin.onConnection?.(
      client(((m: string) => {
        seen.push(m);
        return Promise.resolve({});
      }) as never),
    );
    await settle();

    expect(seen).toEqual(["GetConfiguration"]);
  });

  it("is an allow-list, so an unanticipated action is dropped", async () => {
    const redis = fakeRedis();
    // Nothing in the config mentions this action either way.
    redis.seed(QUEUE, [entry("SomeVendorExtension", 1_000)]);
    const call = vi.fn(() => Promise.resolve({}));

    const plugin = replayBufferPlugin({
      redis: redis as never,
      replayable: ["GetConfiguration"],
    });
    plugin.onConnection?.(client(call));
    await settle();

    // A deny-list would have replayed it; failing closed is the safer default.
    expect(call).not.toHaveBeenCalled();
  });

  it("still replays everything in date when replayable is unset", async () => {
    const redis = fakeRedis();
    redis.seed(QUEUE, [entry("RemoteStartTransaction", 1_000)]);
    const call = vi.fn(() => Promise.resolve({}));

    const plugin = replayBufferPlugin({ redis: redis as never });
    plugin.onConnection?.(client(call));
    await settle();

    expect(call).toHaveBeenCalledTimes(1);
  });

  it("SAFE_TO_REPLAY can be spread and extended", async () => {
    const redis = fakeRedis();
    redis.seed(QUEUE, [
      entry("GetDiagnostics", 5_000),
      entry("RemoteStopTransaction", 5_000),
      entry("RemoteStartTransaction", 5_000),
    ]);
    const seen: string[] = [];

    const plugin = replayBufferPlugin({
      redis: redis as never,
      replayable: [...SAFE_TO_REPLAY, "RemoteStopTransaction"],
    });
    plugin.onConnection?.(
      client(((m: string) => {
        seen.push(m);
        return Promise.resolve({});
      }) as never),
    );
    await settle();

    expect(seen).toEqual(["GetDiagnostics", "RemoteStopTransaction"]);
  });

  it("omits the actions that act on a connector's current state", () => {
    for (const unsafe of [
      "RemoteStartTransaction",
      "RemoteStopTransaction",
      "UnlockConnector",
      "Reset",
      "ChangeAvailability",
    ]) {
      expect(SAFE_TO_REPLAY).not.toContain(unsafe);
    }
  });
});

describe("the response a caller gets while the charger is offline", () => {
  /** Drive the interceptor the plugin installs on the client. */
  function intercept(opts: Record<string, unknown> = {}) {
    const redis = fakeRedis();
    let mw:
      | ((ctx: unknown, next: () => Promise<unknown>) => Promise<unknown>)
      | undefined;
    const plugin = replayBufferPlugin({ redis: redis as never, ...opts });
    plugin.onConnection?.({
      identity: "CP001",
      protocol: "ocpp1.6",
      handshake: { remoteAddress: "127.0.0.1" },
      use: (fn: never) => {
        mw = fn;
      },
      call: () => Promise.resolve({}),
    } as never);
    return {
      redis,
      send: () =>
        mw?.(
          {
            type: "outgoing_call",
            messageId: "m1",
            method: "RemoteStartTransaction",
            params: { idTag: "USER-A" },
          },
          () => Promise.reject(new Error("WebSocket is not open")),
        ),
    };
  }

  it("says Queued, not Accepted", async () => {
    const { send } = intercept();
    const res = (await send()) as Record<string, unknown>;

    // Accepted is the charge point's own commitment to carry the command out.
    // Returning it for a command that never left made a parked command
    // indistinguishable from a delivered one.
    expect(res.status).toBe("Queued");
    expect(res.status).not.toBe("Accepted");
    expect(res.queued).toBe(true);
    expect(typeof res.queuedAt).toBe("string");
  });

  it("is narrowable with isQueuedOffline", async () => {
    const { send } = intercept();
    expect(isQueuedOffline(await send())) .toBe(true);

    // A real charge point response must not match.
    expect(isQueuedOffline({ status: "Accepted" })).toBe(false);
    expect(isQueuedOffline({ status: "Rejected" })).toBe(false);
    expect(isQueuedOffline(null)).toBe(false);
    expect(isQueuedOffline("Queued")).toBe(false);
  });

  it("queues the command either way", async () => {
    const { redis, send } = intercept();
    await send();
    expect(redis.lists.get(QUEUE) ?? []).toHaveLength(1);
  });

  it("throws the original error when syntheticResponse is off", async () => {
    const { redis, send } = intercept({ syntheticResponse: false });
    await expect(send()).rejects.toThrow(/WebSocket is not open/);
    // Still queued — the option only decides how the caller hears about it.
    expect(redis.lists.get(QUEUE) ?? []).toHaveLength(1);
  });
});

describe("a queued frame whose params are not an object", () => {
  it("is skipped with a warning, and the next command still replays", async () => {
    const redis = fakeRedis();
    const stamped = (params: string) =>
      `[2,"mid-1","RemoteStopTransaction",${params},0,${Date.now()}]`;
    redis.seed(QUEUE, [stamped("null"), stamped('"x"'), stamped('{"transactionId":7}')]);
    const warnings: string[] = [];
    const call = vi.fn((_method: string, _params: object) =>
      Promise.resolve({ status: "Accepted" }),
    );

    const plugin = replayBufferPlugin({
      redis: redis as never,
      logger: { warn: (m) => warnings.push(String(m)), error: () => {} },
    });
    plugin.onConnection?.(client(call as never));
    await settle();

    // A CALL's payload is a JSON object in every OCPP version.
    expect(call).toHaveBeenCalledTimes(1);
    expect(call.mock.calls[0]?.slice(0, 2)).toEqual([
      "RemoteStopTransaction",
      { transactionId: 7 },
    ]);
    expect(warnings.filter((w) => w.includes("params are not an object"))).toHaveLength(2);
  });
});
