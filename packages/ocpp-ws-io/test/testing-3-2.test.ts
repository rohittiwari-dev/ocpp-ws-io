import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, test } from "vitest";
import { WebSocketServer } from "ws";
import { InMemoryAdapter } from "../src/adapters/adapter.js";
import { OCPPClient } from "../src/client/client.js";
import {
    isQueuedOffline,
    type ReplayBufferOptions,
    replayBufferPlugin,
} from "../src/plugins/replay-buffer.js";
import { InMemorySessionStore } from "../src/proxy/core/session.js";
import type {
    ProxyPayload,
    TranslationContext,
} from "../src/proxy/core/types.js";
import { presets } from "../src/proxy/presets/index.js";
import { OCPPServer } from "../src/server/server.js";
import { calls, responses } from "./proxy/helpers.js";
import type { OCPPServerClient } from "../src/server/server-client.js";

// Regressions for the 3.2 testing report (artifacts/testing-3-2/REPORT.md),
// each named by its finding ID.

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Time for a frame or a close to cross a local socket. */
const SETTLE_MS = 50;
/** A call timeout far past every bound a test asserts. */
const LONG_CALL_TIMEOUT_MS = 8000;
/** Backoff that keeps a dropped client reconnecting through a test. */
const SLOW_BACKOFF = { backoffMin: 1000, backoffMax: 2000 };
/** The longest close() may take when it has nothing to wait for. */
const PROMPT_CLOSE_MS = 2000;
/** RFC 6455 close codes the tests expect. */
const CLOSE_INVALID_PAYLOAD = 1007;
const CLOSE_MESSAGE_TOO_BIG = 1009;
const CLOSE_INTERNAL_ERROR = 1011;

/** A promise's value, or the error it rejected with, so it can run unawaited. */
async function outcomeOf<T>(promise: Promise<T>): Promise<T | Error> {
  try {
    return await promise;
  } catch (err: unknown) {
    return err instanceof Error ? err : new Error(String(err));
  }
}

const servers: OCPPServer[] = [];
const clients: OCPPClient[] = [];

afterEach(async () => {
  await Promise.all(
    clients.splice(0).map((c) => c.close({ force: true }).catch(() => {})),
  );
  await Promise.all(
    servers.splice(0).map((s) => s.close({ force: true }).catch(() => {})),
  );
});

async function startServer(
  options: Partial<ConstructorParameters<typeof OCPPServer>[0]> = {},
): Promise<{ server: OCPPServer; port: number }> {
  const server = new OCPPServer({
    protocols: ["ocpp1.6"],
    logging: false,
    ...options,
  });
  servers.push(server);
  const http = await server.listen(0);
  return { server, port: (http.address() as AddressInfo).port };
}

function makeClient(
  port: number,
  options: Partial<ConstructorParameters<typeof OCPPClient>[0]> = {},
): OCPPClient {
  const client = new OCPPClient({
    endpoint: `ws://localhost:${port}`,
    identity: "CP-TEST",
    protocols: ["ocpp1.6"],
    pingIntervalMs: 0,
    logging: false,
    ...options,
  });
  client.on("error", () => {});
  clients.push(client);
  return client;
}

describe("B1: close() does not wait for a call that never left the buffer", () => {
  test("a call buffered during a reconnect is rejected at once by close()", async () => {
    const { server, port } = await startServer();
    let connection: OCPPServerClient | undefined;
    server.on("client", (c) => {
      connection = c;
      c.handle("Heartbeat", () => new Promise(() => {}));
    });
    const client = makeClient(port, {
      callTimeoutMs: LONG_CALL_TIMEOUT_MS,
      ...SLOW_BACKOFF,
    });
    await client.connect();
    await sleep(SETTLE_MS);

    // The first call is in flight when the socket drops; the second waits
    // behind it (callConcurrency 1) and gets its turn while reconnecting.
    const first = outcomeOf(client.call("Heartbeat", {}));
    const second = outcomeOf(client.call("Heartbeat", {}));
    await sleep(SETTLE_MS);
    await connection?.close({ force: true });
    await first;
    await sleep(SETTLE_MS);

    const started = Date.now();
    await client.close();
    expect(Date.now() - started).toBeLessThan(PROMPT_CLOSE_MS);
    const outcome = await second;
    expect(outcome).toBeInstanceOf(Error);
    expect((outcome as Error).message).toBe(
      "Client closed before the call was sent",
    );
  });
});

describe("B2b, B2: a throwing 'client' listener closes with 1011 and names the charger", () => {
  /** Connect, and report how the client's connection ended and what the server saw. */
  async function connectThrough(
    setup: (server: OCPPServer) => void,
  ): Promise<{ code: number; reason: string; errors: Error[]; upgradeErrors: number; left: number }> {
    const { server, port } = await startServer();
    const errors: Error[] = [];
    let upgradeErrors = 0;
    server.on("error", (e) => errors.push(e));
    server.on("upgradeError", () => {
      upgradeErrors++;
    });
    setup(server);
    const client = makeClient(port, {
      endpoint: `ws://localhost:${port}/ocpp`,
      reconnect: false,
    });
    const closed = new Promise<{ code: number; reason: string }>((resolve) =>
      client.once("close", resolve),
    );
    await client.connect();
    const { code, reason } = await closed;
    await sleep(SETTLE_MS);
    return { code, reason, errors, upgradeErrors, left: server.clients.size };
  }

  test("B2b: an error thrown by a server 'client' listener", async () => {
    const result = await connectThrough((server) => {
      server.on("client", () => {
        throw new TypeError("setup slip");
      });
    });
    expect(result.code).toBe(CLOSE_INTERNAL_ERROR);
    expect(result.reason).toBe("Internal error");
    expect(result.upgradeErrors).toBe(0);
    expect(result.left).toBe(0);
    expect(result.errors.map((e) => e.message)).toEqual([
      "A 'client' listener threw for CP-TEST: setup slip",
    ]);
  });

  test("B2: a route handler and a server listener handle the same action", async () => {
    const result = await connectThrough((server) => {
      const heartbeat = () => ({ currentTime: new Date().toISOString() });
      server.on("client", (c) => c.handle("Heartbeat", heartbeat));
      server.route("/ocpp/:identity").handle("Heartbeat", heartbeat);
    });
    expect(result.code).toBe(CLOSE_INTERNAL_ERROR);
    expect(result.errors.map((e) => e.message)).toEqual([
      "A 'client' listener threw for CP-TEST: Handler for 'Heartbeat' is already registered.",
    ]);
  });

  test("a server without an error listener still closes with 1011", async () => {
    const { server, port } = await startServer();
    server.on("client", () => {
      throw new Error("no listener for this");
    });
    const client = makeClient(port, { reconnect: false });
    const closed = new Promise<{ code: number }>((resolve) =>
      client.once("close", resolve),
    );
    await client.connect();
    expect((await closed).code).toBe(CLOSE_INTERNAL_ERROR);
  });
});

describe("B3: replayBufferPlugin queues only what it would replay", () => {
  /** An in-memory list store with the Redis calls the plugin makes. */
  function memoryRedis() {
    const lists = new Map<string, string[]>();
    const list = (key: string) => lists.get(key) ?? [];
    return {
      lists,
      async rpush(key: string, ...values: string[]) {
        lists.set(key, [...list(key), ...values]);
        return list(key).length;
      },
      async lpop(key: string) {
        const [first, ...rest] = list(key);
        lists.set(key, rest);
        return first ?? null;
      },
      async lpush(key: string, ...values: string[]) {
        lists.set(key, [...values, ...list(key)]);
        return list(key).length;
      },
    };
  }

  /** A server with the plugin, whose charger has connected once and gone. */
  async function offlineCharger(
    replayable: NonNullable<ReplayBufferOptions["replayable"]>,
  ) {
    const redis = memoryRedis();
    const { server, port } = await startServer();
    server.plugin(
      replayBufferPlugin({ redis, replayable, syntheticResponse: true }),
    );
    const client = makeClient(port, { reconnect: false });
    await client.connect();
    await client.close();
    await sleep(SETTLE_MS);
    const queued = () => [...redis.lists.values()].flat().length;
    return { server, queued };
  }

  test("an action outside the allow-list is refused, not answered Queued", async () => {
    const { server, queued } = await offlineCharger(["Reset"]);
    const outcome = await outcomeOf(
      server.sendToClient("CP-TEST", "RemoteStartTransaction", {
        idTag: "TAG",
      }),
    );
    expect(isQueuedOffline(outcome)).toBe(false);
    expect(outcome).toBeInstanceOf(Error);
    expect(queued()).toBe(0);
  });

  test("an action on the allow-list is still queued", async () => {
    const { server, queued } = await offlineCharger(["Reset"]);
    const outcome = await server.sendToClient("CP-TEST", "Reset", {
      type: "Soft",
    });
    expect(isQueuedOffline(outcome)).toBe(true);
    expect(queued()).toBe(1);
  });

  test("a replayable function that refuses at age 0 is not queued", async () => {
    const { server, queued } = await offlineCharger((action) =>
      action.startsWith("Get"),
    );
    const outcome = await outcomeOf(
      server.sendToClient("CP-TEST", "Reset", { type: "Soft" }),
    );
    expect(isQueuedOffline(outcome)).toBe(false);
    expect(queued()).toBe(0);
  });
});

describe("B5: the proxy sends a resent StopTransaction as the same TransactionEvent", () => {
  const upstream = calls(presets.ocpp16_to_ocpp21.upstream);
  const answers = responses(presets.ocpp16_to_ocpp21.responses);
  const ts = "2026-12-15T10:00:00.000Z";

  function mapperOf<T>(view: Record<string, T>, key: string): T {
    const mapper = view[key];
    if (!mapper) throw new Error(`no mapper for ${key}`);
    return mapper;
  }
  const start = mapperOf(upstream, "ocpp1.6:StartTransaction");
  const stop = mapperOf(upstream, "ocpp1.6:StopTransaction");
  const answer = mapperOf(answers, "ocpp2.1:TransactionEventResponse");

  function context(): TranslationContext {
    return {
      identity: "CP1",
      session: new InMemorySessionStore(),
      sourceProtocol: "ocpp1.6",
      targetProtocol: "ocpp2.1",
    };
  }

  /** The context the proxy gives an answer mapper: the call it answers. */
  function answering(
    ctx: TranslationContext,
    action: string,
    payload: ProxyPayload,
    translated: { action?: string; payload: ProxyPayload },
  ): TranslationContext {
    return {
      ...ctx,
      call: {
        original: { action, payload },
        translated: { action: translated.action ?? "TransactionEvent", payload: translated.payload },
      },
    };
  }

  /** Start a transaction and answer it; returns the 1.6 transaction id. */
  async function startedTransaction(ctx: TranslationContext): Promise<number> {
    const startReq = { connectorId: 1, idTag: "TAG", meterStart: 0, timestamp: ts };
    const started = await start(startReq, ctx);
    const conf = await answer<{ transactionId: number }>(
      { idTokenInfo: { status: "Accepted" } },
      answering(ctx, "StartTransaction", startReq, started),
    );
    return conf.transactionId;
  }

  /** Send a stop and have the CSMS answer it. */
  async function answeredStop(ctx: TranslationContext, stopReq: ProxyPayload) {
    const sent = await stop(stopReq, ctx);
    await answer({}, answering(ctx, "StopTransaction", stopReq, sent));
    return sent;
  }

  /** The meter reading the charger reports in its stop. */
  const METER_STOP = 2000;
  const eventOf = (translated: { payload: ProxyPayload }) => {
    const info = translated.payload.transactionInfo as { transactionId: string };
    return { id: info.transactionId, seqNo: translated.payload.seqNo };
  };

  test("a stop resent after its answer keeps the id and seqNo", async () => {
    const ctx = context();
    const transactionId = await startedTransaction(ctx);
    const stopReq = { transactionId, meterStop: METER_STOP, timestamp: ts, reason: "Local" };
    const first = await answeredStop(ctx, stopReq);
    const resent = await stop(stopReq, ctx);
    expect(eventOf(resent)).toEqual(eventOf(first));
    expect(resent.payload.eventType).toBe("Ended");
  });

  test("a different stop for the same id is not taken for a resend", async () => {
    const ctx = context();
    const transactionId = await startedTransaction(ctx);
    const stopReq = { transactionId, meterStop: METER_STOP, timestamp: ts, reason: "Local" };
    const first = await answeredStop(ctx, stopReq);
    const other = await stop({ ...stopReq, meterStop: METER_STOP + 1 }, ctx);
    expect(eventOf(other).id).not.toBe(eventOf(first).id);
  });
});

describe("N4: the server reports 1009 for a frame it refused as too big", () => {
  /** Just over the default maxPayloadBytes (1 MiB). */
  const OVERSIZED_LENGTH = 1_100_000;
  const OVERSIZED_DATA = "x".repeat(OVERSIZED_LENGTH);
  /** Bytes that are not valid UTF-8, sent as a text frame. */
  const INVALID_UTF8 = Buffer.from("fffe", "hex");

  test("both sides' close events carry 1009", async () => {
    const { server, port } = await startServer({ protocols: ["ocpp2.0.1"] });
    const serverSide = new Promise<number>((resolve) => {
      server.on("client", (c) => c.once("close", ({ code }) => resolve(code)));
    });
    const client = makeClient(port, {
      protocols: ["ocpp2.0.1"],
      reconnect: false,
    });
    const clientSide = new Promise<number>((resolve) =>
      client.once("close", ({ code }) => resolve(code)),
    );
    await client.connect();
    await outcomeOf(
      client.call("DataTransfer", { vendorId: "V", data: OVERSIZED_DATA }),
    );
    expect(await clientSide).toBe(CLOSE_MESSAGE_TOO_BIG);
    expect(await serverSide).toBe(CLOSE_MESSAGE_TOO_BIG);
  });

  test("the client reports 1007 for a frame it refused as invalid UTF-8", async () => {
    const wss = new WebSocketServer({
      port: 0,
      handleProtocols: () => "ocpp1.6",
    });
    await new Promise<void>((resolve) => wss.once("listening", resolve));
    wss.on("connection", (socket) =>
      socket.send(INVALID_UTF8, { binary: false }),
    );
    const port = (wss.address() as AddressInfo).port;
    const client = makeClient(port, { reconnect: false });
    const clientSide = new Promise<number>((resolve) =>
      client.once("close", ({ code }) => resolve(code)),
    );
    await client.connect();
    expect(await clientSide).toBe(CLOSE_INVALID_PAYLOAD);
    wss.clients.forEach((socket) => socket.terminate());
    await new Promise<void>((resolve) => wss.close(() => resolve()));
  });
});

describe("B4: broadcastBatch() reports an adapter failure per identity", () => {
  /** An adapter that places every charger on another node. */
  class ElsewhereAdapter extends InMemoryAdapter {
    override async getPresenceBatch(ids: string[]) {
      return ids.map(() => "node-B");
    }
  }

  /** How long each adapter step may take before it counts as failed. */
  const ADAPTER_DEADLINE_MS = 300;

  async function localCharger(adapter: InMemoryAdapter) {
    const { server, port } = await startServer({
      callTimeoutMs: ADAPTER_DEADLINE_MS,
    });
    await server.setAdapter(adapter);
    const client = makeClient(port, { identity: "CP-LOCAL", reconnect: false });
    let resets = 0;
    client.handle("Reset", () => {
      resets++;
      return { status: "Accepted" };
    });
    await client.connect();
    await sleep(SETTLE_MS);
    return { server, resets: () => resets };
  }

  test("a publish that never settles fails the remote charger, and the local one is delivered", async () => {
    class HangingPublish extends ElsewhereAdapter {
      override publish(): Promise<void> {
        return new Promise(() => {});
      }
    }
    const { server, resets } = await localCharger(new HangingPublish());
    const result = await server.broadcastBatch(
      ["CP-LOCAL", "CP-REMOTE"],
      "Reset",
      { type: "Soft" },
    );
    expect(result.delivered).toEqual(["CP-LOCAL"]);
    expect(result.published).toEqual([]);
    expect(result.failed).toEqual([
      { identity: "CP-REMOTE", error: expect.stringContaining("did not settle") },
    ]);
    expect(resets()).toBe(1);
  });

  test("a presence lookup that throws fails every remote charger", async () => {
    class BrokenPresence extends InMemoryAdapter {
      override async getPresenceBatch(): Promise<(string | null)[]> {
        throw new Error("presence store down");
      }
    }
    const { server } = await localCharger(new BrokenPresence());
    const result = await server.broadcastBatch(
      ["CP-LOCAL", "CP-A", "CP-B"],
      "Reset",
      { type: "Soft" },
    );
    expect(result.delivered).toEqual(["CP-LOCAL"]);
    expect(result.failed).toEqual([
      { identity: "CP-A", error: "presence store down" },
      { identity: "CP-B", error: "presence store down" },
    ]);
  });
});

describe("R1: the default maxPayloadBytes takes a large valid message", () => {
  /** Variables in the report: 86,806 bytes as a CALL, over the old 64 KB default. */
  const VARIABLES = 200;
  const VALUE_LENGTH = 120;
  const MAX_LIMIT = 500;
  const report = {
    requestId: 1,
    generatedAt: "2026-12-15T10:00:00.000Z",
    seqNo: 0,
    tbc: false,
    reportData: Array.from({ length: VARIABLES }, (_, i) => ({
      component: { name: `Connector${i % 9}`, evse: { id: 1, connectorId: 1 } },
      variable: { name: `VendorVariableNumber${i}` },
      variableAttribute: [
        {
          type: "Actual" as const,
          value: `value-of-variable-${i}-`.padEnd(VALUE_LENGTH, "x"),
          mutability: "ReadOnly" as const,
          persistent: true,
          constant: false,
        },
      ],
      variableCharacteristics: {
        dataType: "string" as const,
        supportsMonitoring: false,
        maxLimit: MAX_LIMIT,
      },
    })),
  };

  test("a 2.0.1 NotifyReport with 200 variables is answered, not closed with 1009", async () => {
    const { server, port } = await startServer({
      protocols: ["ocpp2.0.1"],
      strictMode: true,
    });
    server.on("client", (c) => c.handle("NotifyReport", () => ({})));
    const client = makeClient(port, {
      protocols: ["ocpp2.0.1"],
      reconnect: false,
      strictMode: true,
    });
    await client.connect();
    expect(
      Buffer.byteLength(JSON.stringify([2, "x", "NotifyReport", report])),
    ).toBeGreaterThan(64 * 1024);
    await expect(client.call("NotifyReport", report)).resolves.toEqual({});
  });
});
