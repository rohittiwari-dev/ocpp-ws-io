import type { AddressInfo } from "node:net";
import Fastify from "fastify";
import RedisMock from "ioredis-mock";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  test,
  vi,
} from "vitest";
import WebSocket, { WebSocketServer } from "ws";
import { RedisAdapter } from "../src/adapters/redis/index.js";
import {
  createDriver,
  type NodeRedisClient,
  type RedisPubSubDriver,
  type StreamEntry,
} from "../src/adapters/redis/helpers.js";
import { BrowserOCPPClient } from "../src/browser/client.js";
import { OCPPClient } from "../src/client/client.js";
import { unchecked } from "../src/core/unchecked.js";
import { ocppFastifyPlugin } from "../src/frameworks/fastify/index.js";
import {
  isQueuedOffline,
  replayBufferPlugin,
} from "../src/plugins/replay-buffer.js";
import type { OCPPServerClient } from "../src/server/server-client.js";
import type { JsonObject, JsonValue } from "../src/types/json.js";
import { InMemoryAdapter } from "../src/adapters/adapter.js";
import { createRouter } from "../src/server/router.js";
import { OCPPServer } from "../src/server/server.js";
import { checkCORS } from "../src/server/cors.js";
import { mqttPlugin } from "../src/plugins/mqtt.js";
import { amqpPlugin } from "../src/plugins/amqp.js";
import { asyncWorkerPlugin } from "../src/plugins/async-worker.js";
import { redisPubSubPlugin } from "../src/plugins/redis-pubsub.js";
import { createServer, get as httpGet } from "node:http";
import { SecurityProfile } from "../src/types/protocol.js";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { transportSuite } from "../src/cli/tests/transport.js";
import { runTest } from "../src/cli/commands/test.js";
import { runLoadTest } from "../src/cli/commands/load-test.js";
import { getClientIp } from "../src/core/ws-util.js";
import type { IncomingMessage } from "node:http";
import type { ServerOptions } from "../src/types/server.js";
import { OcppWsIoAdapter } from "../src/proxy/adapters/ocpp-ws-io.adapter.js";
import { presets } from "../src/proxy/presets/index.js";
import type { OCPPResponseType } from "../src/generated/index.js";
import { corePreset } from "../src/proxy/presets/core.js";
import { InMemorySessionStore } from "../src/proxy/core/session.js";
import { OCPPProtocolProxy } from "../src/proxy/proxy.js";
import { getStandardValidator } from "../src/core/validation/standard-validators.js";
import {
  buildOcpp16Profile,
  buildOcpp201Profile,
} from "../src/smart-charge/builders.js";
import { SmartChargingEngine } from "../src/smart-charge/engine.js";
import { SmartChargingConfigError } from "../src/smart-charge/errors.js";
import { RPCGenericError } from "../src/core/errors.js";
import { createRPCError } from "../src/core/util.js";
import type { OCPPRequestType } from "../src/generated/index.js";
import type {
  SessionProfile,
  SmartChargingEngineConfig,
} from "../src/smart-charge/types.js";

// Regressions for the 3.1.1 testing report (artifacts/duet-3-1-1/REPORT.md),
// each named by its finding ID.

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** "settled" when the promise settles within ms, else "pending". */
function settledWithin(p: Promise<unknown>, ms: number): Promise<string> {
  return Promise.race([
    p.then(
      () => "settled",
      () => "settled",
    ),
    sleep(ms).then(() => "pending"),
  ]);
}

const servers: OCPPServer[] = [];
const clients: OCPPClient[] = [];
const proxies: OCPPProtocolProxy[] = [];
/** Browser clients are generic over their protocols, so keep their force-close. */
const browserClosers: Array<() => Promise<{ code: number; reason: string }>> =
  [];

afterEach(async () => {
  await Promise.all(proxies.splice(0).map((p) => p.close().catch(() => {})));
  await Promise.all(
    clients.splice(0).map((c) => c.close({ force: true }).catch(() => {})),
  );
  await Promise.all(
    browserClosers.splice(0).map((close) => close().catch(() => {})),
  );
  await Promise.all(
    servers.splice(0).map((s) => s.close({ force: true }).catch(() => {})),
  );
  vi.unstubAllGlobals();
});

/** A server whose Heartbeat handler never answers. */
async function silentServer(): Promise<{
  server: OCPPServer;
  port: number;
  connected: Promise<OCPPServerClient>;
}> {
  const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
  servers.push(server);
  const connected = new Promise<OCPPServerClient>((resolve) => {
    server.on("client", (c) => {
      c.handle("ocpp1.6", "Heartbeat", () => new Promise(() => {}));
      resolve(c);
    });
  });
  const http = await server.listen(0);
  return { server, port: (http.address() as AddressInfo).port, connected };
}

function makeClient(port: number): OCPPClient {
  const client = new OCPPClient({
    endpoint: `ws://localhost:${port}`,
    identity: "CP-312",
    protocols: ["ocpp1.6"],
    pingIntervalMs: 0,
    reconnect: false,
    logging: false,
  });
  client.on("error", () => {});
  clients.push(client);
  return client;
}

describe("H7: close() ends when a call it waits for times out or aborts", () => {
  test("H7: a call that times out during close() lets close() resolve", async () => {
    const { port } = await silentServer();
    const client = makeClient(port);
    await client.connect();

    const call = client
      .call("ocpp1.6", "Heartbeat", {}, { timeoutMs: 200 })
      .catch((e: Error) => e);
    const closing = client.close();

    expect((await call) as Error).toHaveProperty("name", "TimeoutError");
    expect(await settledWithin(closing, 2000)).toBe("settled");
    expect(client.state).toBe(OCPPClient.CLOSED);
  });

  test("H7: a call aborted during close() lets close() resolve", async () => {
    const { port } = await silentServer();
    const client = makeClient(port);
    await client.connect();

    const ac = new AbortController();
    const call = client
      .call("ocpp1.6", "Heartbeat", {}, { timeoutMs: 10_000, signal: ac.signal })
      .catch((e: Error) => e);
    const closing = client.close();
    ac.abort();

    expect(await call).toBeInstanceOf(Error);
    expect(await settledWithin(closing, 2000)).toBe("settled");
  });

  test("H7: close({ force: true }) ends a close() that is still waiting", async () => {
    const { port } = await silentServer();
    const client = makeClient(port);
    await client.connect();

    const call = client
      .call("ocpp1.6", "Heartbeat", {}, { timeoutMs: 10_000 })
      .catch((e: Error) => e);
    const closing = client.close();
    await sleep(50);
    const forced = client.close({ force: true });

    expect(await settledWithin(forced, 2000)).toBe("settled");
    expect(await settledWithin(closing, 100)).toBe("settled");
    expect(await call).toBeInstanceOf(Error);
    expect(client.state).toBe(OCPPClient.CLOSED);
  });

  test("H7: server.close() ends when a call to a charger times out during it", async () => {
    const { server, port, connected } = await silentServer();
    const charger = makeClient(port);
    charger.handle("ocpp1.6", "Reset", () => new Promise(() => {}));
    await charger.connect();
    const serverClient = await connected;

    const call = serverClient
      .call("ocpp1.6", "Reset", { type: "Soft" }, { timeoutMs: 200 })
      .catch((e: Error) => e);
    await sleep(20);
    const closing = server.close();

    expect((await call) as Error).toHaveProperty("name", "TimeoutError");
    expect(await settledWithin(closing, 3000)).toBe("settled");
  });

  test("H7: server.close({ force: true }) ends a server.close() that is still waiting", async () => {
    const { server, port, connected } = await silentServer();
    const charger = makeClient(port);
    charger.handle("ocpp1.6", "Reset", () => new Promise(() => {}));
    await charger.connect();
    const serverClient = await connected;

    void serverClient
      .call("ocpp1.6", "Reset", { type: "Soft" }, { timeoutMs: 10_000 })
      .catch(() => {});
    await sleep(20);
    const closing = server.close();
    await sleep(50);

    expect(await settledWithin(server.close({ force: true }), 3000)).toBe(
      "settled",
    );
    expect(await settledWithin(closing, 100)).toBe("settled");
  });

  test("H7b: BrowserOCPPClient.close() ends when a call times out during it", async () => {
    vi.stubGlobal("WebSocket", WebSocket);
    const { port } = await silentServer();
    const browser = new BrowserOCPPClient({
      endpoint: `ws://localhost:${port}`,
      identity: "B-312",
      protocols: ["ocpp1.6"],
      reconnect: false,
      logging: false,
    });
    browser.on("error", () => {});
    browserClosers.push(() => browser.close({ force: true }));
    await browser.connect();

    const call = browser
      .call("ocpp1.6", "Heartbeat", {}, { timeoutMs: 200 })
      .catch((e: Error) => e);
    const closing = browser.close();

    expect((await call) as Error).toHaveProperty("name", "TimeoutError");
    expect(await settledWithin(closing, 2000)).toBe("settled");
  });

  test("H7b: BrowserOCPPClient close({ force: true }) ends a close() that is still waiting", async () => {
    vi.stubGlobal("WebSocket", WebSocket);
    const { port } = await silentServer();
    const browser = new BrowserOCPPClient({
      endpoint: `ws://localhost:${port}`,
      identity: "B-312F",
      protocols: ["ocpp1.6"],
      reconnect: false,
      logging: false,
    });
    browser.on("error", () => {});
    browserClosers.push(() => browser.close({ force: true }));
    await browser.connect();

    void browser
      .call("ocpp1.6", "Heartbeat", {}, { timeoutMs: 10_000 })
      .catch(() => {});
    const closing = browser.close();
    await sleep(50);

    expect(await settledWithin(browser.close({ force: true }), 2000)).toBe(
      "settled",
    );
    expect(await settledWithin(closing, 100)).toBe("settled");
  });
});

describe("H6: fastify.close() finishes while a charger is connected", () => {
  test("H6: app.close() closes the charger and returns", async () => {
    const ocppServer = new OCPPServer({
      protocols: ["ocpp1.6"],
      logging: false,
    });
    servers.push(ocppServer);
    const app = Fastify();
    await app.register(ocppFastifyPlugin, { ocppServer });
    await app.listen({ port: 0, host: "127.0.0.1" });
    const port = (app.server.address() as AddressInfo).port;

    const charger = makeClient(port);
    await charger.connect();
    const closed = new Promise((r) => charger.once("close", r));

    expect(await settledWithin(app.close(), 3000)).toBe("settled");
    expect(await settledWithin(closed, 100)).toBe("settled");
  });
});

/** Redis lists in memory, with the calls the replay buffer makes. */
function memoryRedis() {
  const lists = new Map<string, string[]>();
  const ttl = new Map<string, number>();
  const list = (key: string) => {
    const existing = lists.get(key);
    if (existing) return existing;
    const created: string[] = [];
    lists.set(key, created);
    return created;
  };
  return {
    lists,
    ttl,
    async rpush(key: string, ...values: string[]) {
      return list(key).push(...values);
    },
    async lpop(key: string) {
      return list(key).shift() ?? null;
    },
    async lpush(key: string, ...values: string[]) {
      list(key).unshift(...values);
      return list(key).length;
    },
    async expire(key: string, seconds: number) {
      ttl.set(key, seconds);
      return 1;
    },
  };
}

type QueuedFrame = [number, string, string, object, number, number];

describe("H3, M5: replayBufferPlugin queues commands for an offline charger", () => {
  async function replayServer(redis: ReturnType<typeof memoryRedis>) {
    const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
    servers.push(server);
    server.plugin(replayBufferPlugin({ redis }));
    const http = await server.listen(0);
    return { server, port: (http.address() as AddressInfo).port };
  }

  test("H3: a call cut off by a dropped socket is queued and answered Queued", async () => {
    const redis = memoryRedis();
    const { server, port } = await replayServer(redis);
    const connected = new Promise<OCPPServerClient>((r) =>
      server.once("client", r),
    );
    const charger = makeClient(port);
    charger.handle("ocpp1.6", "Reset", () => new Promise(() => {}));
    await charger.connect();
    const serverClient = await connected;

    const reply = serverClient.call("ocpp1.6", "Reset", { type: "Soft" });
    await sleep(50);
    await charger.close({ force: true });

    expect(isQueuedOffline(await reply)).toBe(true);
    const queued = redis.lists.get("ocpp:replay:CP-312") ?? [];
    expect(queued).toHaveLength(1);
    expect((JSON.parse(queued[0] ?? "[]") as QueuedFrame)[2]).toBe("Reset");
  });

  test("H3: a call on a handle whose charger has gone is queued", async () => {
    const redis = memoryRedis();
    const { server, port } = await replayServer(redis);
    const connected = new Promise<OCPPServerClient>((r) =>
      server.once("client", r),
    );
    const charger = makeClient(port);
    await charger.connect();
    const serverClient = await connected;
    const gone = new Promise((r) => serverClient.once("close", r));
    await charger.close({ force: true });
    await gone;

    const reply = await serverClient.call("ocpp1.6", "Reset", {
      type: "Soft",
    });
    expect(isQueuedOffline(reply)).toBe(true);
    expect(redis.lists.get("ocpp:replay:CP-312")).toHaveLength(1);
  });

  test("H3: with no plugin answering, a closed handle still rejects as before", async () => {
    const { port, connected } = await silentServer();
    const charger = makeClient(port);
    await charger.connect();
    const serverClient = await connected;
    const gone = new Promise((r) => serverClient.once("close", r));
    await charger.close({ force: true });
    await gone;

    await expect(
      serverClient.call("ocpp1.6", "Reset", { type: "Soft" }),
    ).rejects.toThrow("Cannot call: client is in state 3");
  });

  test("H3: a SEND cut off by a dropped socket is not queued, and still rejects", async () => {
    const redis = memoryRedis();
    const server = new OCPPServer({ protocols: ["ocpp2.1"], logging: false });
    servers.push(server);
    server.plugin(replayBufferPlugin({ redis }));
    const http = await server.listen(0);
    const port = (http.address() as AddressInfo).port;
    const connected = new Promise<OCPPServerClient>((r) =>
      server.once("client", r),
    );
    const charger = new OCPPClient({
      endpoint: `ws://localhost:${port}`,
      identity: "CP-312",
      protocols: ["ocpp2.1"],
      pingIntervalMs: 0,
      reconnect: false,
      logging: false,
    });
    charger.on("error", () => {});
    clients.push(charger);
    await charger.connect();
    const serverClient = await connected;
    // Drops the socket while the SEND is inside the middleware chain.
    serverClient.use(async (ctx, next) => {
      if (ctx.type === "outgoing_call" && ctx.unconfirmed) {
        const gone = new Promise((r) => serverClient.once("close", r));
        await charger.close({ force: true });
        await gone;
      }
      return next();
    });

    await expect(
      serverClient.send(unchecked("VendorEvent"), { n: 1 }),
    ).rejects.toThrow(/not open/);
    expect(redis.lists.get("ocpp:replay:CP-312") ?? []).toHaveLength(0);
  });

  test("M5: sendToClient to an offline charger is queued, then replayed on reconnect", async () => {
    const redis = memoryRedis();
    const { server, port } = await replayServer(redis);

    const reply = await server.sendToClient("CP-312", "Reset", {
      type: "Hard",
    });
    expect(isQueuedOffline(reply)).toBe(true);
    expect(redis.lists.get("ocpp:replay:CP-312")).toHaveLength(1);
    expect(redis.ttl.get("ocpp:replay:CP-312")).toBe(300);

    const received = new Promise<string>((r) => {
      const charger = makeClient(port);
      charger.handle("ocpp1.6", "Reset", ({ params }) => {
        r(params.type);
        return { status: "Accepted" };
      });
      void charger.connect();
    });
    expect(await received).toBe("Hard");
  });

  test("H3: a replay that drops again keeps its attempt count and queue time", async () => {
    const redis = memoryRedis();
    const { server, port } = await replayServer(redis);
    await server.sendToClient("CP-312", "Reset", { type: "Soft" });
    const [frame] = redis.lists.get("ocpp:replay:CP-312") ?? [];
    const queuedAt = (JSON.parse(frame ?? "[]") as QueuedFrame)[5];

    const charger = makeClient(port);
    const replayed = new Promise<void>((r) => {
      charger.handle("ocpp1.6", "Reset", () => {
        r();
        void charger.close({ force: true });
        return new Promise(() => {});
      });
    });
    await charger.connect();
    await replayed;
    await sleep(300);

    const [requeued] = redis.lists.get("ocpp:replay:CP-312") ?? [];
    const parsed = JSON.parse(requeued ?? "[]") as QueuedFrame;
    expect(parsed[4]).toBe(1);
    expect(parsed[5]).toBe(queuedAt);
  });
});

describe("H3: a middleware that catches next()'s error keeps its own result", () => {
  test("H3: the recovered value resolves the call", async () => {
    const { port } = await silentServer();
    const charger = makeClient(port);
    await charger.connect();
    charger.use(async (ctx, next) => {
      if (ctx.type !== "outgoing_call") return next();
      try {
        return await next();
      } catch {
        return { recovered: true };
      }
    });

    const reply = await charger.call("ocpp1.6", "Heartbeat", {}, {
      timeoutMs: 100,
    });
    expect(reply).toEqual({ recovered: true });
  });

  test("H3: a middleware that catches next()'s error and returns nothing does not swallow it", async () => {
    const { port } = await silentServer();
    const charger = makeClient(port);
    await charger.connect();
    charger.use(async (ctx, next) => {
      if (ctx.type !== "outgoing_call") return next();
      try {
        await next();
      } catch {
        // logged only, not answered
      }
      return undefined;
    });

    await expect(
      charger.call("ocpp1.6", "Heartbeat", {}, { timeoutMs: 100 }),
    ).rejects.toThrow(/timed out/);
  });

  test("H3: next() called without await still waits for the chain and raises", async () => {
    const { port } = await silentServer();
    const charger = makeClient(port);
    await charger.connect();
    charger.use((ctx, next) => {
      if (ctx.type !== "outgoing_call") return next();
      void next();
      return undefined;
    });

    await expect(
      charger.call("ocpp1.6", "Heartbeat", {}, { timeoutMs: 100 }),
    ).rejects.toThrow(/timed out/);
  });
});

describe("H3 decision (kept): what an outgoing_call middleware returns resolves call()", () => {
  const T = "2026-01-01T00:00:00.000Z";
  type Use = OCPPClient["use"];
  interface Caller {
    use: Use;
    call(): Promise<object>;
    /** How many times the peer's handler ran. */
    answered(): number;
    /** What the peer's handler answers. */
    answer: object;
  }

  /** The charger calls Heartbeat; the server answers it. */
  async function fromCharger(): Promise<Caller> {
    let count = 0;
    const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
    servers.push(server);
    server.on("client", (c) => {
      c.handle("ocpp1.6", "Heartbeat", () => {
        count++;
        return { currentTime: T };
      });
    });
    const http = await server.listen(0);
    const charger = makeClient((http.address() as AddressInfo).port);
    await charger.connect();
    return {
      use: (mw) => charger.use(mw),
      call: () => charger.call("ocpp1.6", "Heartbeat", {}, { timeoutMs: 2000 }),
      answered: () => count,
      answer: { currentTime: T },
    };
  }

  /** The server's connection calls ClearCache; the charger answers it. */
  async function fromServer(): Promise<Caller> {
    let count = 0;
    const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
    servers.push(server);
    const connected = new Promise<OCPPServerClient>((r) =>
      server.once("client", r),
    );
    const http = await server.listen(0);
    const charger = makeClient((http.address() as AddressInfo).port);
    charger.handle("ocpp1.6", "ClearCache", () => {
      count++;
      return { status: "Accepted" };
    });
    await charger.connect();
    const serverClient = await connected;
    return {
      use: (mw) => serverClient.use(mw),
      call: () =>
        serverClient.call("ocpp1.6", "ClearCache", {}, { timeoutMs: 2000 }),
      answered: () => count,
      answer: { status: "Accepted" },
    };
  }

  /** A BrowserOCPPClient calls Heartbeat; the server answers it. */
  async function fromBrowser(): Promise<Caller> {
    vi.stubGlobal("WebSocket", WebSocket);
    let count = 0;
    const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
    servers.push(server);
    server.on("client", (c) => {
      c.handle("ocpp1.6", "Heartbeat", () => {
        count++;
        return { currentTime: T };
      });
    });
    const http = await server.listen(0);
    const browser = new BrowserOCPPClient({
      endpoint: `ws://localhost:${(http.address() as AddressInfo).port}`,
      identity: "B-H3-RET",
      protocols: ["ocpp1.6"],
      reconnect: false,
      logging: false,
    });
    browser.on("error", () => {});
    browserClosers.push(() => browser.close({ force: true }));
    await browser.connect();
    return {
      use: (mw) => browser.use(mw),
      call: () => browser.call("ocpp1.6", "Heartbeat", {}, { timeoutMs: 2000 }),
      answered: () => count,
      answer: { currentTime: T },
    };
  }

  const kinds = [
    ["OCPPClient", fromCharger],
    ["a server connection", fromServer],
    ["BrowserOCPPClient", fromBrowser],
  ] as const;

  for (const [name, make] of kinds) {
    test(`H3: on ${name}, \`await next();\` with no return keeps the peer's answer`, async () => {
      const caller = await make();
      const seen: string[] = [];
      caller.use(async (ctx, next) => {
        if (ctx.type === "outgoing_call") seen.push(ctx.method);
        await next();
      });

      expect(await caller.call()).toEqual(caller.answer);
      expect(seen).toHaveLength(1);
      expect(caller.answered()).toBe(1);
    });

    test(`H3: on ${name}, a middleware that returns a value replaces the answer`, async () => {
      const caller = await make();
      caller.use(async (ctx, next) => {
        if (ctx.type !== "outgoing_call") return next();
        const answer = await next();
        return { replaced: true, answer };
      });

      expect(await caller.call()).toEqual({
        replaced: true,
        answer: caller.answer,
      });
      expect(caller.answered()).toBe(1);
    });

    test(`H3: on ${name}, a middleware that answers without next() sends nothing`, async () => {
      const caller = await make();
      caller.use(async (ctx, next) => {
        if (ctx.type !== "outgoing_call") return next();
        return { cached: true };
      });

      expect(await caller.call()).toEqual({ cached: true });
      await sleep(50);
      expect(caller.answered()).toBe(0);
    });
  }
});

describe("H3 decision (kept): a call on a closed connection runs the middleware", () => {
  /** Records each outgoing call the chain sees. */
  function recorder(seen: string[]): Parameters<OCPPClient["use"]>[0] {
    return async (ctx, next) => {
      if (ctx.type === "outgoing_call") seen.push(ctx.method);
      return next();
    };
  }

  test("H3: OCPPClient closed: the middleware sees the call, which fails with the same text", async () => {
    const { port } = await silentServer();
    const charger = makeClient(port);
    await charger.connect();
    await charger.close({ force: true });
    const seen: string[] = [];
    charger.use(recorder(seen));

    await expect(
      charger.call("ocpp1.6", "Heartbeat", {}),
    ).rejects.toThrow("Cannot call: client is in state 3");
    expect(seen).toEqual(["Heartbeat"]);
  });

  test("H3: a server connection closed: the middleware sees the call, which fails with the same text", async () => {
    const { port, connected } = await silentServer();
    const charger = makeClient(port);
    await charger.connect();
    const serverClient = await connected;
    const gone = new Promise((r) => serverClient.once("close", r));
    await charger.close({ force: true });
    await gone;
    const seen: string[] = [];
    serverClient.use(recorder(seen));

    await expect(
      serverClient.call("ocpp1.6", "ClearCache", {}),
    ).rejects.toThrow("Cannot call: client is in state 3");
    expect(seen).toEqual(["ClearCache"]);
  });

  test("H3: a call made while connecting fails at once, without the middleware", async () => {
    const { port } = await silentServer();
    const charger = makeClient(port);
    const seen: string[] = [];
    charger.use(recorder(seen));
    const connecting = charger.connect();

    await expect(
      charger.call("ocpp1.6", "Heartbeat", {}),
    ).rejects.toThrow("Cannot call: client is in state 0");
    expect(seen).toEqual([]);
    await connecting;
  });

  test("H3: BrowserOCPPClient closed fails at once, without the middleware", async () => {
    vi.stubGlobal("WebSocket", WebSocket);
    const { port } = await silentServer();
    const browser = new BrowserOCPPClient({
      endpoint: `ws://localhost:${port}`,
      identity: "B-H3-CLOSED",
      protocols: ["ocpp1.6"],
      reconnect: false,
      logging: false,
    });
    browser.on("error", () => {});
    browserClosers.push(() => browser.close({ force: true }));
    await browser.connect();
    await browser.close({ force: true });
    const seen: string[] = [];
    browser.use(recorder(seen));

    await expect(
      browser.call("ocpp1.6", "Heartbeat", {}),
    ).rejects.toThrow("Cannot call: client is in state 3");
    expect(seen).toEqual([]);
  });
});

/** Wait until check() holds, polling every 10 ms. */
async function until(check: () => boolean, ms = 2000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error(`not true within ${ms} ms`);
    await sleep(10);
  }
}

type StoredEntry = { id: string; data: Record<string, string> };

function parseId(id: string): [bigint, bigint] {
  const [ms, seq] = id.split("-");
  return [BigInt(ms ?? "0"), BigInt(seq ?? "0")];
}

function idAfter(a: string, b: string): boolean {
  const [am, as] = parseId(a);
  const [bm, bs] = parseId(b);
  return am > bm || (am === bm && as > bs);
}

/**
 * Redis streams in memory, shared by every driver it makes. XREAD returns the
 * entries after an ID and BLOCK wakes on the next XADD. XADD MAXLEN trims the
 * oldest entries exactly, the most Redis's "~" ever trims; `trim: false`
 * keeps them all, as "~" may. ioredis-mock cannot stand in: its XREAD marks
 * entries read and its BLOCK ignores entries already there.
 */
function memoryStreams(options: { trim: boolean } = { trim: true }) {
  const streams = new Map<string, StoredEntry[]>();
  const waiters = new Set<() => void>();
  let ms = 1000;
  let failStarts = 0;
  const list = (key: string) => {
    const existing = streams.get(key);
    if (existing) return existing;
    const created: StoredEntry[] = [];
    streams.set(key, created);
    return created;
  };
  const add = (key: string, data: Record<string, string>, maxLen?: number) => {
    const entries = list(key);
    const id = `${ms++}-0`;
    entries.push({ id, data });
    if (options.trim && maxLen && entries.length > maxLen) {
      entries.splice(0, entries.length - maxLen);
    }
    // Wake readers after the current burst, as a reply from Redis would.
    for (const wake of waiters) setImmediate(wake);
    waiters.clear();
    return id;
  };
  const collect = (keys: { key: string; id: string }[], count?: number) => {
    const out: StreamEntry[] = [];
    for (const { key, id } of keys) {
      const after = list(key).filter((e) => idAfter(e.id, id));
      const messages = count ? after.slice(0, count) : after;
      if (messages.length > 0) out.push({ stream: key, messages });
    }
    return out.length > 0 ? out : null;
  };
  const driver = (): RedisPubSubDriver => ({
    hasBlockingClient: true,
    async publish() {},
    async subscribe() {},
    async unsubscribe() {},
    async disconnect() {
      for (const wake of waiters) wake();
    },
    async set() {},
    async get() {
      return null;
    },
    async mget(keys) {
      return keys.map(() => null);
    },
    async del() {},
    async setPresenceBatch() {},
    async expire() {},
    async xadd(stream, args, maxLen) {
      return add(stream, args, maxLen);
    },
    async xaddBatch(messages, maxLen) {
      for (const m of messages) add(m.stream, m.args, maxLen);
    },
    async xread(keys, count, block) {
      const now = collect(keys, count);
      if (now || block === undefined) return now;
      await new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer);
          waiters.delete(done);
          resolve();
        };
        const timer = setTimeout(done, block);
        waiters.add(done);
      });
      return collect(keys, count);
    },
    async xlen(stream) {
      return list(stream).length;
    },
    async xlastId(stream) {
      if (failStarts > 0) {
        failStarts--;
        throw new Error("LOADING Redis is loading the dataset in memory");
      }
      return list(stream).at(-1)?.id ?? null;
    },
  });
  return {
    driver,
    failNextStarts(n: number) {
      failStarts = n;
    },
  };
}

describe("H1, H2: Redis unicast streams", () => {
  const adapters: RedisAdapter[] = [];
  afterEach(async () => {
    await Promise.all(adapters.splice(0).map((a) => a.disconnect()));
  });
  const adapter = (
    store: ReturnType<typeof memoryStreams>,
    extra: { streamMaxLen?: number; logger?: { warn(): void } } = {},
  ) => {
    const a = new RedisAdapter({ driver: store.driver(), ...extra });
    adapters.push(a);
    return a;
  };
  /** Subscribe to a node channel; returns the n of each message it gets. */
  const listen = async (a: RedisAdapter, channel: string) => {
    const got: number[] = [];
    await a.subscribe(channel, (data) => {
      got.push((data as { n: number }).n);
    });
    return got;
  };
  const send = (a: RedisAdapter, channel: string, from: number, to: number) =>
    Promise.all(
      Array.from({ length: to - from + 1 }, (_, i) =>
        a.publish(channel, { n: from + i }),
      ),
    );

  test("H2: an adapter swapped in on a running node does not replay what the old one read", async () => {
    const store = memoryStreams();
    const sender = adapter(store);
    const old = adapter(store);
    const oldGot = await listen(old, "ocpp:node:A");
    await send(sender, "ocpp:node:A", 1, 3);
    await until(() => oldGot.length === 3);

    // What setAdapter() does: detach the old adapter, subscribe the new one.
    await old.unsubscribe("ocpp:node:A");
    const next = adapter(store);
    const nextGot = await listen(next, "ocpp:node:A");
    await send(sender, "ocpp:node:A", 4, 4);
    await until(() => nextGot.length > 0);
    await sleep(50);

    expect(oldGot).toEqual([1, 2, 3]);
    expect(nextGot).toEqual([4]);
  });

  test("H2: a start that cannot be read is retried before the stream is read", async () => {
    const store = memoryStreams();
    const sender = adapter(store);
    await send(sender, "ocpp:node:A", 1, 3);
    store.failNextStarts(1);
    const warn = vi.fn();
    const next = adapter(store, { logger: { warn } });
    const got = await listen(next, "ocpp:node:A");
    await sleep(50);
    await send(sender, "ocpp:node:A", 4, 4);
    await until(() => got.length > 0);
    await sleep(50);

    expect(got).toEqual([4]);
    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(/where a node stream ends/),
      expect.objectContaining({ stream: "ocpp-ws-io:ocpp:node:A" }),
    );
  });

  test("H1: a reader that falls a whole streamMaxLen behind is counted and logged", async () => {
    const store = memoryStreams();
    const sender = adapter(store, { streamMaxLen: 10 });
    const warn = vi.fn();
    const reader = adapter(store, { streamMaxLen: 10, logger: { warn } });
    const got = await listen(reader, "ocpp:node:B");
    await send(sender, "ocpp:node:B", 1, 1);
    await until(() => got.length === 1);
    expect((await reader.metrics()).streamOverruns).toBe(0);

    // 25 more before the reader's next read: XADD trims 2..16 unread.
    await send(sender, "ocpp:node:B", 2, 26);
    await until(() => got.length === 11);

    expect(got.slice(1)).toEqual([17, 18, 19, 20, 21, 22, 23, 24, 25, 26]);
    expect((await reader.metrics()).streamOverruns).toBe(1);
    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(/whole streamMaxLen behind/),
      expect.objectContaining({ read: 10, streamMaxLen: 10, overruns: 1 }),
    );
  });

  test("H1: a full batch whose last read entry is still kept is not counted", async () => {
    const store = memoryStreams({ trim: false });
    const sender = adapter(store, { streamMaxLen: 10 });
    const warn = vi.fn();
    const reader = adapter(store, { streamMaxLen: 10, logger: { warn } });
    const got = await listen(reader, "ocpp:node:B");
    await send(sender, "ocpp:node:B", 1, 1);
    await until(() => got.length === 1);
    await send(sender, "ocpp:node:B", 2, 16);
    await until(() => got.length === 16);
    await sleep(50);

    expect((await reader.metrics()).streamOverruns).toBe(0);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("H2: each driver reads where a stream ends", () => {
  test("ioredis: the newest entry's ID, or null for an empty stream", async () => {
    const pub = new RedisMock();
    const driver = createDriver(pub, new RedisMock());
    try {
      await pub.del("h2:s");
      expect(await driver.xlastId?.("h2:s")).toBeNull();
      await pub.xadd("h2:s", "*", "message", "a");
      const newest = await pub.xadd("h2:s", "*", "message", "b");
      expect(await driver.xlastId?.("h2:s")).toBe(newest);
    } finally {
      await driver.disconnect();
    }
  });

  test("node-redis: XREVRANGE key + - COUNT 1", async () => {
    const xRevRange = vi.fn(async (key: string) =>
      key === "h2:s" ? [{ id: "7-0", message: { message: "b" } }] : [],
    );
    const client = {
      isOpen: true,
      subscribe: vi.fn(),
      publish: vi.fn(),
      unsubscribe: vi.fn(),
      disconnect: vi.fn(),
      xRevRange,
    } as Partial<NodeRedisClient> as NodeRedisClient; // only the commands this test reaches
    const driver = createDriver(client, client);
    expect(await driver.xlastId?.("h2:s")).toBe("7-0");
    expect(await driver.xlastId?.("h2:empty")).toBeNull();
    expect(xRevRange).toHaveBeenCalledWith("h2:s", "+", "-", { COUNT: 1 });
  });
});

describe("H4: the proxy answers each 1.6 transaction call with that call's answer", () => {
  let csms: OCPPServer;
  let proxy: OCPPProtocolProxy;
  let charger: OCPPClient;

  beforeAll(async () => {
    csms = new OCPPServer({ protocols: ["ocpp2.1"], logging: false });
    csms.on("client", (client) => {
      // Lenient on purpose: this checks the answers, H5 checks the requests.
      client.reconfigure({ strictMode: false });
      client.handle("TransactionEvent", () => ({
        idTokenInfo: { status: "Accepted" },
      }));
    });
    const csmsPort = (
      (await csms.listen(0)).address() as AddressInfo
    ).port;
    proxy = new OCPPProtocolProxy({
      upstreamEndpoint: `ws://localhost:${csmsPort}`,
      upstreamProtocol: "ocpp2.1",
    });
    proxy.translate({ ...presets.ocpp16_to_ocpp21 });
    const adapter = new OcppWsIoAdapter({ port: 0, protocols: ["ocpp1.6"] });
    await proxy.listenOnAdapter(adapter);
    const proxyPort = (adapter.httpServer?.address() as AddressInfo).port;
    // A strict charger checks every answer against the 1.6 schema.
    charger = new OCPPClient({
      identity: "H4-CP",
      endpoint: `ws://localhost:${proxyPort}`,
      protocols: ["ocpp1.6"],
      strictMode: true,
      reconnect: false,
      logging: false,
    });
    await charger.connect();
  });

  afterAll(async () => {
    await charger?.close({ force: true }).catch(() => {});
    await proxy?.close();
    await csms?.close({ force: true });
  });

  const start = () =>
    charger.call("StartTransaction", {
      connectorId: 1,
      idTag: "TAG1",
      meterStart: 0,
      timestamp: new Date().toISOString(),
    });

  test("StopTransaction and MeterValues get their own answers, and use no transaction id", async () => {
    const first = await start();
    expect(first.idTagInfo.status).toBe("Accepted");

    const metered = await charger.call("MeterValues", {
      connectorId: 1,
      transactionId: first.transactionId,
      meterValue: [
        {
          timestamp: new Date().toISOString(),
          sampledValue: [{ value: "5" }],
        },
      ],
    });
    expect(metered).toEqual({});

    const stopped = await charger.call("StopTransaction", {
      transactionId: first.transactionId,
      meterStop: 10,
      timestamp: new Date().toISOString(),
      idTag: "TAG1",
    });
    expect(stopped).toEqual({ idTagInfo: { status: "Accepted" } });

    const second = await start();
    expect(second.transactionId).toBe(first.transactionId + 1);
  });
});

describe("H5: what the proxy sends a 2.1 CSMS passes the 2.1 schema", () => {
  let csms: OCPPServer;
  let proxy: OCPPProtocolProxy;
  let charger: OCPPClient;
  const received: Array<{ method: string; params: JsonObject }> = [];
  /** What went over the wire, as JSON. */
  const wire = (params: object): JsonObject => JSON.parse(JSON.stringify(params));

  beforeAll(async () => {
    // Strict: a TransactionEvent that breaks the 2.1 schema gets a CALLERROR.
    csms = new OCPPServer({
      protocols: ["ocpp2.1"],
      strictMode: true,
      logging: false,
    });
    csms.on("client", (client) => {
      client.handle("TransactionEvent", ({ params }) => {
        received.push({
          method: "TransactionEvent",
          params: wire(params),
        });
        return {};
      });
      client.handle("MeterValues", ({ params }) => {
        received.push({
          method: "MeterValues",
          params: wire(params),
        });
        return {};
      });
    });
    const csmsPort = ((await csms.listen(0)).address() as AddressInfo).port;
    proxy = new OCPPProtocolProxy({
      upstreamEndpoint: `ws://localhost:${csmsPort}`,
      upstreamProtocol: "ocpp2.1",
    });
    proxy.translate({ ...presets.ocpp16_to_ocpp21 });
    const adapter = new OcppWsIoAdapter({ port: 0, protocols: ["ocpp1.6"] });
    await proxy.listenOnAdapter(adapter);
    const proxyPort = (adapter.httpServer?.address() as AddressInfo).port;
    charger = new OCPPClient({
      identity: "H5-CP",
      endpoint: `ws://localhost:${proxyPort}`,
      protocols: ["ocpp1.6"],
      strictMode: true,
      reconnect: false,
      logging: false,
    });
    await charger.connect();
  });

  afterAll(async () => {
    await charger?.close({ force: true }).catch(() => {});
    await proxy?.close();
    await csms?.close({ force: true });
  });

  const last = () => received.at(-1);
  const startTransaction = async () =>
    (
      await charger.call("StartTransaction", {
        connectorId: 1,
        idTag: "TAG1",
        meterStart: 0,
        timestamp: new Date().toISOString(),
      })
    ).transactionId;

  test("every 1.6 stop reason becomes a valid triggerReason and stoppedReason", async () => {
    const reasons = [
      undefined,
      "DeAuthorized",
      "EmergencyStop",
      "EVDisconnected",
      "HardReset",
      "Local",
      "Other",
      "PowerLoss",
      "Reboot",
      "Remote",
      "SoftReset",
      "UnlockCommand",
    ] as const;
    const sent: Record<string, unknown> = {};
    for (const reason of reasons) {
      const transactionId = await startTransaction();
      await charger.call("StopTransaction", {
        transactionId,
        meterStop: 10,
        timestamp: new Date().toISOString(),
        ...(reason ? { reason } : {}),
      });
      const event = last()?.params;
      sent[reason ?? "(none)"] = [
        event?.triggerReason,
        (event?.transactionInfo as JsonObject | undefined)?.stoppedReason,
      ];
    }
    expect(sent).toMatchObject({
      "(none)": ["StopAuthorized", "Local"],
      HardReset: ["ResetCommand", "ImmediateReset"],
      SoftReset: ["ResetCommand", "ImmediateReset"],
      Remote: ["RemoteStop", "Remote"],
      UnlockCommand: ["UnlockCommand", "Other"],
    });
  });

  test("meter values carry numbers and unitOfMeasure, and leave out what 2.1 cannot hold", async () => {
    const transactionId = await startTransaction();
    await charger.call("MeterValues", {
      connectorId: 1,
      transactionId,
      meterValue: [
        {
          timestamp: new Date().toISOString(),
          sampledValue: [
            { value: "12.5", unit: "kWh", context: "Sample.Periodic" },
            { value: "31", measurand: "Temperature", unit: "Celsius" },
            { value: "AbC=", format: "SignedData" },
          ],
        },
      ],
    });
    expect(last()?.method).toBe("TransactionEvent");
    expect(last()?.params.meterValue).toEqual([
      {
        timestamp: expect.any(String),
        sampledValue: [
          {
            value: 12.5,
            measurand: "Energy.Active.Import.Register",
            context: "Sample.Periodic",
            unitOfMeasure: { unit: "kWh" },
          },
        ],
      },
    ]);
  });

  test("meter values outside a transaction go as 2.1 MeterValues", async () => {
    await charger.call("MeterValues", {
      connectorId: 2,
      meterValue: [
        { timestamp: new Date().toISOString(), sampledValue: [{ value: "7" }] },
      ],
    });
    expect(last()).toMatchObject({
      method: "MeterValues",
      params: { evseId: 2, meterValue: [{ sampledValue: [{ value: 7 }] }] },
    });
  });
});

describe("L6, M10: 2.1 values 1.6 lacks are mapped on the way to a 1.6 charger", () => {
  let csms: OCPPServer;
  let proxy: OCPPProtocolProxy;
  let charger: OCPPClient;
  let station: Promise<OCPPServerClient>;
  const resets: unknown[] = [];
  const triggers: unknown[] = [];

  beforeAll(async () => {
    csms = new OCPPServer({ protocols: ["ocpp2.1"], logging: false });
    station = new Promise((resolve) => {
      csms.on("client", (client) => {
        client.handle("Authorize", () => ({
          idTokenInfo: { status: "NotAtThisLocation" },
        }));
        client.handle("TransactionEvent", () => ({
          idTokenInfo: { status: "Accepted" },
        }));
        resolve(client);
      });
    });
    const csmsPort = ((await csms.listen(0)).address() as AddressInfo).port;
    proxy = new OCPPProtocolProxy({
      upstreamEndpoint: `ws://localhost:${csmsPort}`,
      upstreamProtocol: "ocpp2.1",
    });
    proxy.translate({ ...presets.ocpp16_to_ocpp21 });
    const adapter = new OcppWsIoAdapter({ port: 0, protocols: ["ocpp1.6"] });
    await proxy.listenOnAdapter(adapter);
    const proxyPort = (adapter.httpServer?.address() as AddressInfo).port;
    charger = new OCPPClient({
      identity: "L6-CP",
      endpoint: `ws://localhost:${proxyPort}`,
      protocols: ["ocpp1.6"],
      strictMode: true,
      reconnect: false,
      logging: false,
    });
    charger.handle("Reset", ({ params }) => {
      resets.push(params);
      return { status: "Accepted" };
    });
    charger.handle("TriggerMessage", ({ params }) => {
      triggers.push(params);
      return { status: "Accepted" };
    });
    await charger.connect();
  });

  afterAll(async () => {
    await charger?.close({ force: true }).catch(() => {});
    await proxy?.close();
    await csms?.close({ force: true });
  });

  test("L6: a 2.1-only authorization status reaches 1.6 as Invalid", async () => {
    const res = await charger.call("ocpp1.6", "Authorize", { idTag: "TAG1" });
    expect(res.idTagInfo.status).toBe("Invalid");
  });

  test("M10: Reset Immediate reaches 1.6 as Hard", async () => {
    const client = await station;
    const res = await client.call("ocpp2.1", "Reset", { type: "Immediate" });
    expect(res.status).toBe("Accepted");
    expect(resets).toEqual([{ type: "Hard" }]);
  });

  test("M10: a Reset of one EVSE is refused, since 1.6 resets the whole station", async () => {
    const client = await station;
    const before = resets.length;
    const res = await client.call("ocpp2.1", "Reset", {
      type: "Immediate",
      evseId: 1,
    });
    expect(res.status).toBe("Rejected");
    expect(resets.length).toBe(before);
  });

  test("M10: Reset OnIdle is refused while a transaction runs, and is Soft once none does", async () => {
    const client = await station;
    const before = resets.length;
    const { transactionId } = await charger.call("ocpp1.6", "StartTransaction", {
      connectorId: 1,
      idTag: "TAG1",
      meterStart: 0,
      timestamp: new Date().toISOString(),
    });
    const busy = await client.call("ocpp2.1", "Reset", { type: "OnIdle" });
    expect(busy.status).toBe("Rejected");
    expect(resets.length).toBe(before);

    await charger.call("ocpp1.6", "StopTransaction", {
      transactionId,
      meterStop: 10,
      timestamp: new Date().toISOString(),
    });
    const idle = await client.call("ocpp2.1", "Reset", { type: "OnIdle" });
    expect(idle.status).toBe("Accepted");
    expect(resets.slice(before)).toEqual([{ type: "Soft" }]);
  });

  test("M10: TriggerMessage values 1.6 lacks map to its own, or are answered NotImplemented", async () => {
    const client = await station;
    const answers = [];
    for (const requestedMessage of [
      "TransactionEvent",
      "LogStatusNotification",
      "SignV2GCertificate",
    ] as const) {
      answers.push(
        (await client.call("ocpp2.1", "TriggerMessage", { requestedMessage }))
          .status,
      );
    }
    expect(answers).toEqual(["Accepted", "Accepted", "NotImplemented"]);
    expect(triggers).toEqual([
      { requestedMessage: "MeterValues" },
      { requestedMessage: "DiagnosticsStatusNotification" },
    ]);
  });
});

describe("TranslationReply: a call mapper answers the call itself", () => {
  test("an upstream reply reaches the charger, passes middleware, and the CSMS sees nothing", async () => {
    const csmsCalls: string[] = [];
    const csms = new OCPPServer({ protocols: ["ocpp2.1"], logging: false });
    csms.on("client", (client) => {
      client.handle((ctx) => {
        csmsCalls.push(ctx.method);
        return {};
      });
    });
    const csmsPort = ((await csms.listen(0)).address() as AddressInfo).port;
    const seen: string[] = [];
    const proxy = new OCPPProtocolProxy({
      upstreamEndpoint: `ws://localhost:${csmsPort}`,
      upstreamProtocol: "ocpp2.1",
      middlewares: [
        async (message, _context, direction, phase) => {
          seen.push(`${direction}:${phase}:${message.type}`);
          return undefined;
        },
      ],
    });
    proxy.translate({
      upstream: {
        "ocpp1.6:Heartbeat": () => ({
          reply: { currentTime: "2026-12-13T00:00:00.000Z" },
        }),
      },
    });
    const adapter = new OcppWsIoAdapter({ port: 0, protocols: ["ocpp1.6"] });
    await proxy.listenOnAdapter(adapter);
    const proxyPort = (adapter.httpServer?.address() as AddressInfo).port;
    const charger = new OCPPClient({
      identity: "REPLY-CP",
      endpoint: `ws://localhost:${proxyPort}`,
      protocols: ["ocpp1.6"],
      strictMode: true,
      reconnect: false,
      logging: false,
    });
    try {
      await charger.connect();
      const res = await charger.call("ocpp1.6", "Heartbeat", {});
      expect(res).toEqual({ currentTime: "2026-12-13T00:00:00.000Z" });
      expect(csmsCalls).toEqual([]);
      expect(seen).toEqual(["upstream:pre:2", "response:post:3"]);
    } finally {
      await charger.close({ force: true }).catch(() => {});
      await proxy.close();
      await csms.close({ force: true });
    }
  });
});

describe("X3: 1.6 transaction ids are not reused after a restart", () => {
  const answer = corePreset.responses?.["ocpp2.1:TransactionEventResponse"];
  const start = (session: InMemorySessionStore) => ({
    identity: "X3-CP",
    sourceProtocol: "ocpp1.6",
    targetProtocol: "ocpp2.1",
    session,
    call: {
      original: { action: "StartTransaction", payload: { connectorId: 1 } },
      translated: {
        action: "TransactionEvent",
        payload: { transactionInfo: { transactionId: "x3-uuid" } },
      },
    },
  });
  const transactionIdOf = async (session: InMemorySessionStore) =>
    (
      (await answer?.(
        { idTokenInfo: { status: "Accepted" } },
        start(session),
      )) as OCPPResponseType<"ocpp1.6", "StartTransaction">
    ).transactionId;

  test("by default ids start at the seconds since 2020, within 32 bits", async () => {
    const secondsSince2020 = Math.floor(
      (Date.now() - Date.UTC(2020, 0, 1)) / 1000,
    );
    const id = await transactionIdOf(new InMemorySessionStore());
    // Seeded when the module loaded, earlier in this run.
    expect(id).toBeGreaterThan(secondsSince2020 - 3600);
    expect(id).toBeLessThan(2 ** 31);
  });

  test("a session store with nextTransactionId() supplies the ids", async () => {
    const asked: string[] = [];
    class CountingStore extends InMemorySessionStore {
      async nextTransactionId(identity: string) {
        asked.push(identity);
        return 7000;
      }
    }
    expect(await transactionIdOf(new CountingStore())).toBe(7000);
    expect(asked).toEqual(["X3-CP"]);
  });
});

type TransactionEvent21 = OCPPRequestType<"ocpp2.1", "TransactionEvent">;

/**
 * A 2.1 CSMS that records every TransactionEvent it receives, behind a proxy
 * that 1.6 chargers named `identity` connect to. `onEvent` runs after the
 * event is recorded: it may throw a CALLERROR or never return.
 */
async function proxiedCsms(
  identity: string,
  options: {
    sessionStore?: InMemorySessionStore;
    sessionTtlMs?: number;
    onEvent?: (
      event: TransactionEvent21,
      client: OCPPServerClient,
    ) => Promise<void> | void;
  } = {},
) {
  const csms = new OCPPServer({ protocols: ["ocpp2.1"], logging: false });
  servers.push(csms);
  const events: TransactionEvent21[] = [];
  const upstreams: OCPPServerClient[] = [];
  csms.on("client", (client) => {
    client.reconfigure({ strictMode: false });
    upstreams.push(client);
    client.handle("Heartbeat", () => ({
      currentTime: new Date().toISOString(),
    }));
    client.handle("TransactionEvent", async (ctx) => {
      events.push(ctx.params);
      await options.onEvent?.(ctx.params, client);
      return { idTokenInfo: { status: "Accepted" } };
    });
  });
  const csmsPort = ((await csms.listen(0)).address() as AddressInfo).port;

  const proxy = new OCPPProtocolProxy({
    upstreamEndpoint: `ws://localhost:${csmsPort}`,
    upstreamProtocol: "ocpp2.1",
    ...(options.sessionStore && { sessionStore: options.sessionStore }),
    ...(options.sessionTtlMs !== undefined && {
      sessionTtlMs: options.sessionTtlMs,
    }),
  });
  proxies.push(proxy);
  proxy.translate({ ...presets.ocpp16_to_ocpp21 });
  const disconnects: string[] = [];
  proxy.on("disconnect", (id: string) => disconnects.push(id));
  const adapter = new OcppWsIoAdapter({ port: 0, protocols: ["ocpp1.6"] });
  await proxy.listenOnAdapter(adapter);
  const proxyPort = (adapter.httpServer?.address() as AddressInfo).port;

  const charger = async () => {
    const client = new OCPPClient({
      identity,
      endpoint: `ws://localhost:${proxyPort}`,
      protocols: ["ocpp1.6"],
      pingIntervalMs: 0,
      reconnect: false,
      logging: false,
    });
    client.on("error", () => {});
    clients.push(client);
    await client.connect();
    return client;
  };
  return { csms, csmsPort, events, upstreams, disconnects, charger };
}

const startTx = (charger: OCPPClient) =>
  charger.call("StartTransaction", {
    connectorId: 1,
    idTag: "TAG1",
    meterStart: 0,
    timestamp: new Date().toISOString(),
  });
const meterTx = (charger: OCPPClient, transactionId: number) =>
  charger.call("MeterValues", {
    connectorId: 1,
    transactionId,
    meterValue: [
      { timestamp: new Date().toISOString(), sampledValue: [{ value: "5" }] },
    ],
  });
const stopTx = (charger: OCPPClient, transactionId: number) =>
  charger.call("StopTransaction", {
    transactionId,
    meterStop: 10,
    timestamp: new Date().toISOString(),
  });

describe("X6: a 1.6 transaction survives the charger reconnecting", () => {
  test("the stop sent after a reconnect ends the transaction the CSMS saw start", async () => {
    const p = await proxiedCsms("X6-CP");
    const first = await p.charger();
    const { transactionId } = await startTx(first);
    await first.close();
    await until(() => p.disconnects.length === 1);

    const second = await p.charger();
    await meterTx(second, transactionId);
    await stopTx(second, transactionId);

    const started = p.events[0]?.transactionInfo.transactionId;
    expect(
      p.events.map((e) => [e.eventType, e.transactionInfo.transactionId]),
    ).toEqual([
      ["Started", started],
      ["Updated", started],
      ["Ended", started],
    ]);
  });

  test("Reset OnIdle stays refused after a reconnect while the transaction is open", async () => {
    const p = await proxiedCsms("X6-RESET");
    const first = await p.charger();
    await startTx(first);
    await first.close();
    await until(() => p.disconnects.length === 1);

    await p.charger();
    await until(() => p.upstreams.length === 2);
    await expect(
      p.upstreams[1]?.call("Reset", { type: "OnIdle" }),
    ).resolves.toEqual({ status: "Rejected" });
  });

  test("the session is cleared sessionTtlMs after the charger leaves, unless it comes back", async () => {
    const store = new InMemorySessionStore();
    const p = await proxiedCsms("X6-TTL", {
      sessionStore: store,
      sessionTtlMs: 400,
    });
    let charger = await p.charger();
    const { transactionId } = await startTx(charger);
    const key = `txId_int2uuid_${transactionId}`;
    await charger.close();
    await until(() => p.disconnects.length === 1);
    expect(await store.get("X6-TTL", key)).toBeDefined();

    // Back within the TTL: kept.
    charger = await p.charger();
    await sleep(600);
    expect(await store.get("X6-TTL", key)).toBeDefined();

    // Away for longer than the TTL: cleared.
    await charger.close();
    await until(() => p.disconnects.length === 2);
    await sleep(600);
    expect(await store.get("X6-TTL", key)).toBeUndefined();
  });

  test("a connection replaced by the charger's own reconnect leaves the session alone", async () => {
    const store = new InMemorySessionStore();
    const p = await proxiedCsms("X6-DUP", {
      sessionStore: store,
      sessionTtlMs: 200,
    });
    const first = await p.charger();
    const { transactionId } = await startTx(first);
    // The adapter's server replaces the first connection with this one.
    await p.charger();
    await until(() => p.disconnects.length === 1);
    await sleep(400);
    expect(
      await store.get("X6-DUP", `txId_int2uuid_${transactionId}`),
    ).toBeDefined();
  });

  test("a transaction's keys are deleted once its stop is answered", async () => {
    const store = new InMemorySessionStore();
    const p = await proxiedCsms("X6-STOP", { sessionStore: store });
    const charger = await p.charger();
    const { transactionId } = await startTx(charger);
    await meterTx(charger, transactionId);
    await stopTx(charger, transactionId);

    const uuid = p.events[0]?.transactionInfo.transactionId;
    const keys = [
      `txId_int2uuid_${transactionId}`,
      `txId_uuid2int_${uuid}`,
      `txSeqNo_${transactionId}`,
    ];
    const left = await Promise.all(keys.map((k) => store.get("X6-STOP", k)));
    expect(left).toEqual([undefined, undefined, undefined]);
  });

  test("sessionTtlMs must be a delay a timer can hold, or Infinity", () => {
    const proxyWith = (sessionTtlMs: number) =>
      new OCPPProtocolProxy({
        upstreamEndpoint: "ws://localhost:1",
        upstreamProtocol: "ocpp2.1",
        sessionTtlMs,
      });
    for (const bad of [-1, Number.NaN, 2 ** 31]) {
      expect(() => proxyWith(bad)).toThrow(RangeError);
    }
    expect(() => proxyWith(Number.POSITIVE_INFINITY)).not.toThrow();
    expect(() => proxyWith(0)).not.toThrow();
  });
});

describe("X14: seqNo counts up within each transaction, and a resent message keeps its number", () => {
  test("Started 0, then one more per event the CSMS answered", async () => {
    let refused = false;
    const p = await proxiedCsms("X14-CP", {
      onEvent: (event) => {
        if (event.eventType === "Ended" && !refused) {
          refused = true;
          throw createRPCError("InternalError", "try again");
        }
      },
    });
    const charger = await p.charger();
    const { transactionId } = await startTx(charger);
    await meterTx(charger, transactionId);
    await meterTx(charger, transactionId);
    await expect(stopTx(charger, transactionId)).rejects.toMatchObject({
      rpcErrorCode: "InternalError",
    });
    await stopTx(charger, transactionId);
    await startTx(charger);

    expect(p.events.map((e) => [e.eventType, e.seqNo])).toEqual([
      ["Started", 0],
      ["Updated", 1],
      ["Updated", 2],
      ["Ended", 3],
      ["Ended", 3],
      ["Started", 0],
    ]);
  });
});

/** How the proxy closes a charger whose CSMS connection is lost: 1013 Try Again Later. */
const CSMS_LOST = { code: 1013, reason: "CSMS connection lost" };

describe("X15: the proxy closes the charger when the CSMS connection is lost (2.0.1 Part 4 §6.3)", () => {
  test("a CSMS that drops mid-stop closes the charger, which resends the stop after reconnecting", async () => {
    let dropped = false;
    const p = await proxiedCsms("X15-CP", {
      onEvent: async (event, client) => {
        if (event.eventType === "Ended" && !dropped) {
          dropped = true;
          void client.close({ force: true });
          await new Promise(() => {});
        }
      },
    });
    const charger = await p.charger();
    let closed: { code: number; reason: string } | undefined;
    charger.once("close", (info) => {
      closed = info;
    });
    const { transactionId } = await startTx(charger);
    const stop = stopTx(charger, transactionId).catch((err: Error) => err);

    await until(() => closed !== undefined, 3000);
    expect(closed).toEqual(CSMS_LOST);
    // No CALLERROR: the charger keeps the stop queued, as when the CSMS drops.
    expect(await stop).not.toBeInstanceOf(RPCGenericError);

    const again = await p.charger();
    await stopTx(again, transactionId);
    const uuid = p.events[0]?.transactionInfo.transactionId;
    expect(
      p.events.map((e) => [
        e.eventType,
        e.transactionInfo.transactionId,
        e.seqNo,
      ]),
    ).toEqual([
      ["Started", uuid, 0],
      ["Ended", uuid, 1],
      ["Ended", uuid, 1],
    ]);
  });

  test("a CSMS that is down when the charger connects closes the charger, with no unhandled rejection", async () => {
    const p = await proxiedCsms("X15-DOWN");
    await p.csms.close({ force: true });
    const unhandled: string[] = [];
    const onUnhandled = (reason: Error) => unhandled.push(reason.message);
    process.on("unhandledRejection", onUnhandled);
    try {
      const charger = await p.charger();
      let closed: { code: number; reason: string } | undefined;
      charger.once("close", (info) => {
        closed = info;
      });
      await until(() => closed !== undefined, 3000);
      expect(closed).toEqual(CSMS_LOST);
      await sleep(50);
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }

    // The CSMS is back: the charger's next connection reaches it.
    await p.csms.listen(p.csmsPort);
    const again = await p.charger();
    await expect(again.call("Heartbeat", {})).resolves.toHaveProperty(
      "currentTime",
    );
  });
});

describe("M1-M4: an adapter that breaks its contract cannot crash or freeze the server", () => {
  const servers: OCPPServer[] = [];
  const clients: OCPPClient[] = [];
  afterEach(async () => {
    await Promise.all(clients.splice(0).map((c) => c.close({ force: true }).catch(() => {})));
    await Promise.all(servers.splice(0).map((s) => s.close({ force: true }).catch(() => {})));
  });

  /** Unhandled rejections while a test runs: each one would exit a default Node process. */
  function watchUnhandled() {
    const seen: string[] = [];
    const onRejection = (reason: Error) => seen.push(reason?.message ?? String(reason));
    process.on("unhandledRejection", onRejection);
    return { seen, stop: () => process.off("unhandledRejection", onRejection) };
  }

  async function startServer(adapter: InMemoryAdapter, options: { callTimeoutMs?: number } = {}) {
    const server = new OCPPServer({
      protocols: ["ocpp1.6"],
      logging: false,
      remoteCallGraceMs: 0,
      ...options,
    });
    servers.push(server);
    await server.setAdapter(adapter);
    const port = ((await server.listen(0)).address() as AddressInfo).port;
    return { server, port };
  }

  test("M1: a publish that throws on a cross-node call rejects the call, with no stray rejection later", async () => {
    class SyncThrowPublish extends InMemoryAdapter {
      override async getPresence() {
        return "node-x";
      }
      override publish(channel: string, data: JsonObject): Promise<void> {
        if (channel.startsWith("ocpp:node:")) throw new Error("broker down (sync)");
        return super.publish(channel, data);
      }
    }
    const { server } = await startServer(new SyncThrowPublish(), { callTimeoutMs: 100 });
    const unhandled = watchUnhandled();
    try {
      await expect(
        server.sendToClient("CP-REMOTE", "Heartbeat", {}),
      ).rejects.toThrow("broker down (sync)");
      // Past the call's timer: before the fix it rejected here, unobserved.
      await new Promise((r) => setTimeout(r, 250));
      expect(unhandled.seen).toEqual([]);
    } finally {
      unhandled.stop();
    }
  });

  test("M1: a publish that throws while answering another node's call is logged, not left unhandled", async () => {
    class SyncThrowPublish extends InMemoryAdapter {
      override publish(channel: string, data: JsonObject): Promise<void> {
        if (channel.startsWith("ocpp:node:")) throw new Error("broker down (sync)");
        return super.publish(channel, data);
      }
    }
    const { server, port } = await startServer(new SyncThrowPublish());
    const charger = new OCPPClient({
      identity: "M1-LOCAL",
      endpoint: `ws://localhost:${port}`,
      protocols: ["ocpp1.6"],
      reconnect: false,
      logging: false,
    });
    clients.push(charger);
    let answered = false;
    charger.handle("Heartbeat", () => {
      answered = true;
      return { currentTime: new Date().toISOString() };
    });
    await charger.connect();
    const unhandled = watchUnhandled();
    try {
      // The seam another node's request arrives through (handleUnicastMessage).
      (server as unknown as { _onUnicast(msg: JsonObject): void })._onUnicast({
        source: "node-y",
        target: "M1-LOCAL",
        method: "Heartbeat",
        params: {},
        correlationId: "m1-corr",
      });
      await until(() => answered, 2000);
      await new Promise((r) => setTimeout(r, 100));
      expect(unhandled.seen).toEqual([]);
    } finally {
      unhandled.stop();
    }
  });

  test("M2: a setPresence that returns no promise still registers the charger, and its leaving unregisters it", async () => {
    class NoPromisePresence extends InMemoryAdapter {
      override setPresence(): Promise<void> {
        return undefined as unknown as Promise<void>;
      }
    }
    const { server, port } = await startServer(new NoPromisePresence());
    let connected = false;
    server.on("client", () => {
      connected = true;
    });
    const charger = new OCPPClient({
      identity: "M2-CP",
      endpoint: `ws://localhost:${port}`,
      protocols: ["ocpp1.6"],
      reconnect: false,
      logging: false,
    });
    clients.push(charger);
    await charger.connect();
    await until(() => connected, 2000);
    await charger.close();
    await until(() => server.getLocalClient("M2-CP") === undefined, 2000);
    expect(server.getLocalClient("M2-CP")).toBeUndefined();
  });

  test("M1, M2: a setSession that returns no promise and a presence removal that throws do not break a connection", async () => {
    class BrokenWrites extends InMemoryAdapter {
      setSession(): Promise<void> {
        return undefined as unknown as Promise<void>;
      }
      override removePresenceIfOwned(): Promise<boolean> {
        throw new Error("broker down (sync)");
      }
    }
    const { server, port } = await startServer(new BrokenWrites());
    let connected = false;
    server.on("client", (client) => {
      connected = true;
      client.handle("Heartbeat", () => ({
        currentTime: new Date().toISOString(),
      }));
    });
    const unhandled = watchUnhandled();
    try {
      const charger = new OCPPClient({
        identity: "M12-CP",
        endpoint: `ws://localhost:${port}`,
        protocols: ["ocpp1.6"],
        reconnect: false,
        logging: false,
      });
      clients.push(charger);
      await charger.connect();
      await until(() => connected, 2000);
      const res = await charger.call("Heartbeat", {});
      expect(res.currentTime).toEqual(expect.any(String));
      await charger.close();
      await until(() => server.getLocalClient("M12-CP") === undefined, 2000);
      await new Promise((r) => setTimeout(r, 50));
      expect(unhandled.seen).toEqual([]);
    } finally {
      unhandled.stop();
    }
  });

  test("M3: broadcast(), broadcastBatch() and publish() give up on a publish that never settles", async () => {
    class HangingAdapter extends InMemoryAdapter {
      override async getPresenceBatch(ids: string[]) {
        return ids.map(() => "node-x");
      }
      override publish(): Promise<void> {
        return new Promise(() => {});
      }
    }
    const { server } = await startServer(new HangingAdapter(), { callTimeoutMs: 200 });
    const started = Date.now();
    const outcomes = await Promise.allSettled([
      server.broadcast("Reset", { type: "Soft" }),
      server.broadcastBatch(["CP-ELSEWHERE"], "Reset", { type: "Soft" }),
      server.publish("ocpp:custom", { hello: "world" }),
    ]);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(outcomes[0]).toMatchObject({
      status: "fulfilled",
      value: { remotePublished: false },
    });
    // broadcastBatch() reports the hung publish per identity (testing-3-2 B4).
    expect(outcomes[1]).toMatchObject({
      status: "fulfilled",
      value: {
        published: [],
        failed: [{ identity: "CP-ELSEWHERE", error: expect.stringContaining("did not settle") }],
      },
    });
    expect(outcomes[2]).toMatchObject({ status: "rejected", reason: { name: "TimeoutError" } });
  });

  test("M4: close() finishes when disconnect() never settles, or throws", async () => {
    class HangingDisconnect extends InMemoryAdapter {
      override disconnect(): Promise<void> {
        return new Promise(() => {});
      }
    }
    class ThrowingDisconnect extends InMemoryAdapter {
      override disconnect(): Promise<void> {
        throw new Error("disconnect failed (sync)");
      }
    }
    for (const adapter of [new HangingDisconnect(), new ThrowingDisconnect()]) {
      const { server } = await startServer(adapter);
      servers.pop();
      const started = Date.now();
      await expect(server.close({ force: true })).resolves.toBeUndefined();
      expect(Date.now() - started).toBeLessThan(4000);
      expect(server.state).toBe("CLOSED");
    }
  });
});

/** Node 22 and later ship the WHATWG WebSocket a browser has; Node 20 has none. */
const NativeWebSocket = globalThis.WebSocket;

describe.skipIf(NativeWebSocket === undefined)(
  "M12, X8: BrowserOCPPClient closes with what a browser WebSocket accepts",
  () => {
    /** A browser client on Node's own WebSocket, and the server side's close event. */
    async function browserPair(
      identity: string,
      options: { maxBadMessages?: number } = {},
    ) {
      vi.stubGlobal("WebSocket", NativeWebSocket);
      const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
      servers.push(server);
      const peer = new Promise<OCPPServerClient>((resolve) =>
        server.on("client", resolve),
      );
      const http = await server.listen(0);
      const browser = new BrowserOCPPClient({
        endpoint: `ws://localhost:${(http.address() as AddressInfo).port}`,
        identity,
        protocols: ["ocpp1.6"],
        reconnect: false,
        logging: false,
        ...options,
      });
      browser.on("error", () => {});
      browserClosers.push(() => browser.close({ force: true }));
      await browser.connect();
      const serverSide = await peer;
      const peerClosed = new Promise<{ code: number; reason: string }>(
        (resolve) => serverSide.on("close", resolve),
      );
      return { browser, serverSide, peerClosed };
    }

    test("M12: close({ code: 1001 }) closes with 1000 and keeps the reason", async () => {
      const { browser, peerClosed } = await browserPair("B-M12");

      await expect(
        browser.close({ code: 1001, reason: "going away" }),
      ).resolves.toEqual({ code: 1000, reason: "going away" });
      expect(browser.state).toBe(BrowserOCPPClient.CLOSED);
      expect(await peerClosed).toEqual({ code: 1000, reason: "going away" });
    });

    test("M12: a code browsers accept is sent as given", async () => {
      const { browser, peerClosed } = await browserPair("B-M12-4100");

      await browser.close({ code: 4100, reason: "app code" });
      expect(await peerClosed).toEqual({ code: 4100, reason: "app code" });
    });

    test("M12: too many bad messages closes with 4002", async () => {
      const { browser, serverSide, peerClosed } = await browserPair(
        "B-M12-BAD",
        { maxBadMessages: 2 },
      );

      serverSide.sendRaw("not json");
      serverSide.sendRaw("not json");

      expect(await peerClosed).toEqual({
        code: 4002,
        reason: "Too many bad messages",
      });
      expect(browser.state).toBe(BrowserOCPPClient.CLOSED);
    });

    test("X8: a reason over 123 bytes is cut at a character boundary", async () => {
      const { browser, peerClosed } = await browserPair("B-X8");

      await expect(
        browser.close({ reason: "é".repeat(100) }),
      ).resolves.toEqual({ code: 1000, reason: "é".repeat(61) });
      expect((await peerClosed).reason).toBe("é".repeat(61));
    });
  },
);

describe("X8: OCPPClient and OCPPServerClient close with a reason over 123 bytes", () => {
  test("X8: the client closes, and the peer gets the reason cut to 123 bytes", async () => {
    const { connected, port } = await silentServer();
    const client = makeClient(port);
    await client.connect();
    const serverSide = await connected;
    const peerClosed = new Promise<{ code: number; reason: string }>(
      (resolve) => serverSide.on("close", resolve),
    );

    expect(
      await settledWithin(client.close({ reason: "x".repeat(200) }), 2000),
    ).toBe("settled");
    expect(client.state).toBe(OCPPClient.CLOSED);
    expect(await peerClosed).toEqual({ code: 1000, reason: "x".repeat(123) });
  });

  test("X8: the server side closes a charger with a long reason", async () => {
    const { connected, port } = await silentServer();
    const client = makeClient(port);
    await client.connect();
    const serverSide = await connected;

    await expect(
      serverSide.close({ code: 4000, reason: "y".repeat(200) }),
    ).resolves.toEqual({ code: 4000, reason: "y".repeat(123) });
    expect(serverSide.state).toBe(OCPPClient.CLOSED);
  });
});

describe("M13: BrowserOCPPClient settles calls queued behind callConcurrency", () => {
  /** A browser client with one call in flight that the server never answers. */
  async function busyBrowser(identity: string, reconnect: boolean) {
    vi.stubGlobal("WebSocket", WebSocket);
    const { port, connected } = await silentServer();
    const browser = new BrowserOCPPClient({
      endpoint: `ws://localhost:${port}`,
      identity,
      protocols: ["ocpp1.6"],
      reconnect,
      callConcurrency: 1,
      callTimeoutMs: 5000,
      logging: false,
    });
    browser.on("error", () => {});
    browserClosers.push(() => browser.close({ force: true }));
    await browser.connect();
    const inFlight = browser
      .call("ocpp1.6", "Heartbeat", {})
      .catch((e: Error) => e);
    const queued = browser
      .call("ocpp1.6", "Heartbeat", {})
      .catch((e: Error) => e);
    return { browser, serverSide: await connected, inFlight, queued };
  }

  for (const reconnect of [false, true]) {
    test(`M13: a dropped connection rejects them at once (reconnect: ${reconnect})`, async () => {
      const { serverSide, inFlight, queued } = await busyBrowser(
        `B-M13-${reconnect}`,
        reconnect,
      );
      await sleep(50);

      await serverSide.close({ force: true });

      expect(await settledWithin(inFlight, 1000)).toBe("settled");
      expect(await settledWithin(queued, 1000)).toBe("settled");
      expect(((await queued) as Error).message).toMatch(/^Connection closed/);
    });
  }

  test("M13: close() rejects them without sending them", async () => {
    const { browser, inFlight, queued } = await busyBrowser("B-M13-CLOSE", false);
    const sent: string[] = [];
    browser.on("call", ([, messageId]) => sent.push(messageId));
    await sleep(50);

    const closing = browser.close({ force: true });

    expect(((await queued) as Error).message).toBe(
      "Client closed before the call was sent",
    );
    expect(await inFlight).toBeInstanceOf(Error);
    expect(await settledWithin(closing, 2000)).toBe("settled");
    expect(sent).toEqual([]);
  });
});

/** A raw socket that sends `frames` to a server and returns the first `count` frames back. */
async function exchangeWithServer(
  port: number,
  protocol: string,
  frames: JsonValue[],
  count: number,
): Promise<JsonValue[]> {
  const ws = new WebSocket(`ws://localhost:${port}/RAW-312`, [protocol]);
  const got: JsonValue[] = [];
  const done = new Promise<void>((resolve) =>
    ws.on("message", (data) => {
      got.push(JSON.parse(data.toString()));
      if (got.length >= count) resolve();
    }),
  );
  try {
    await new Promise((resolve, reject) => {
      ws.once("open", resolve);
      ws.once("error", reject);
    });
    for (const frame of frames) ws.send(JSON.stringify(frame));
    await Promise.race([done, sleep(1000)]);
    return got;
  } finally {
    ws.terminate();
  }
}

/** A raw server that sends `frames` to the first client and returns the first `count` frames back. */
async function exchangeWithClient(
  frames: JsonValue[],
  count: number,
  connect: (port: number) => Promise<void>,
): Promise<JsonValue[]> {
  const peer = new WebSocketServer({
    port: 0,
    handleProtocols: () => "ocpp1.6",
  });
  const got: JsonValue[] = [];
  const done = new Promise<void>((resolve) =>
    peer.on("connection", (ws) => {
      ws.on("message", (data) => {
        got.push(JSON.parse(data.toString()));
        if (got.length >= count) resolve();
      });
      for (const frame of frames) ws.send(JSON.stringify(frame));
    }),
  );
  try {
    await new Promise((resolve) => peer.once("listening", resolve));
    await connect((peer.address() as AddressInfo).port);
    await Promise.race([done, sleep(1000)]);
    return got;
  } finally {
    for (const ws of peer.clients) ws.terminate();
    await new Promise((resolve) => peer.close(resolve));
  }
}

const BAD_ACTIONS: JsonValue[] = [
  [2, "m1", 42, {}],
  [2, "m2", { x: 1 }, {}],
  [2, "m3", "", {}],
];

describe("M9: a CALL whose action is not a non-empty string is refused", () => {
  for (const [protocol, code] of [
    ["ocpp1.6", "FormationViolation"],
    ["ocpp2.0.1", "FormatViolation"],
  ] as const) {
    test(`M9: OCPPServer answers ${code} on ${protocol} and runs no handler`, async () => {
      const handled: string[] = [];
      const server = new OCPPServer({ protocols: [protocol], logging: false });
      servers.push(server);
      server.on("client", (c) =>
        c.handle(({ method }) => {
          handled.push(method);
          return {};
        }),
      );
      const http = await server.listen(0);

      const replies = await exchangeWithServer(
        (http.address() as AddressInfo).port,
        protocol,
        BAD_ACTIONS,
        3,
      );

      expect(replies).toEqual(
        ["m1", "m2", "m3"].map((id) => [
          4,
          id,
          code,
          "Action must be a non-empty string",
          {},
        ]),
      );
      expect(handled).toEqual([]);
    });
  }

  test("M9: an OCPP 2.1 SEND with a numeric action is a bad message, not answered", async () => {
    const server = new OCPPServer({ protocols: ["ocpp2.1"], logging: false });
    servers.push(server);
    const bad: string[] = [];
    server.on("client", (c) =>
      c.on("badMessage", ({ error }) => bad.push(error.message)),
    );
    const http = await server.listen(0);

    const replies = await exchangeWithServer(
      (http.address() as AddressInfo).port,
      "ocpp2.1",
      [[6, "s1", 42, {}]],
      1,
    );

    expect(replies).toEqual([]);
    expect(bad).toEqual(["Action must be a non-empty string"]);
  });
});

describe("M9, X9: BrowserOCPPClient refuses a malformed CALL", () => {
  test("M9, X9: each gets FormationViolation under its own ID, and no handler runs", async () => {
    vi.stubGlobal("WebSocket", WebSocket);
    const handled: string[] = [];
    const frames: JsonValue[] = [
      ...BAD_ACTIONS,
      [2, "p1", "Heartbeat", "str"],
      [2, "p2", "Heartbeat", [1]],
      [2, "s1", "Heartbeat"],
    ];

    const replies = await exchangeWithClient(frames, 6, async (port) => {
      const browser = new BrowserOCPPClient({
        endpoint: `ws://localhost:${port}`,
        identity: "B-M9",
        protocols: ["ocpp1.6"],
        reconnect: false,
        logging: false,
      });
      browser.on("error", () => {});
      browser.handle(({ method }) => {
        handled.push(method);
        return {};
      });
      browserClosers.push(() => browser.close({ force: true }));
      await browser.connect();
    });

    const formation = (id: string, description: string) => [
      4,
      id,
      "FormationViolation",
      description,
      {},
    ];
    expect(replies).toEqual([
      formation("m1", "Action must be a non-empty string"),
      formation("m2", "Action must be a non-empty string"),
      formation("m3", "Action must be a non-empty string"),
      formation("p1", "Payload must be a JSON object, got string"),
      formation("p2", "Payload must be a JSON object, got array"),
      formation("s1", "Missing payload elements for message type 2"),
    ]);
    expect(handled).toEqual([]);
  });
});

/** DataTransfer calls whose handler returns a wrong value, by vendorId. */
const WRONG_RESULTS: Readonly<Record<string, JsonValue | undefined>> = {
  str: "just a string",
  arr: [1, 2],
  num: 7,
  undef: undefined,
  nul: null,
};
const RESULT_CALLS: JsonValue[] = Object.keys(WRONG_RESULTS).map((vendorId) => [
  2,
  `d-${vendorId}`,
  "DataTransfer",
  { vendorId },
]);

/** What the peer should get: InternalError for a value that is not an object, {} for none. */
function expectResultReplies(replies: JsonValue[]): void {
  const byId = new Map(
    replies.map((frame) => [(frame as JsonValue[])[1], frame as JsonValue[]]),
  );
  for (const id of ["d-str", "d-arr", "d-num"]) {
    expect(byId.get(id)?.slice(0, 3)).toEqual([4, id, "InternalError"]);
  }
  expect(byId.get("d-undef")).toEqual([3, "d-undef", {}]);
  expect(byId.get("d-nul")).toEqual([3, "d-nul", {}]);
}

describe("M14: a handler result that is not a JSON object is not sent", () => {
  test("M14: OCPPServer answers InternalError and reports the method; no result is sent as {}", async () => {
    const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
    servers.push(server);
    const errors: Array<{ method: string; message: string }> = [];
    server.on("client", (c) => {
      // Typed as an object: the runtime check is for JavaScript callers.
      c.handle(({ params }) => WRONG_RESULTS[String(params.vendorId)] as object);
      c.on("handlerError", ({ method, error }) =>
        errors.push({ method, message: error.message }),
      );
    });
    const http = await server.listen(0);

    const replies = await exchangeWithServer(
      (http.address() as AddressInfo).port,
      "ocpp1.6",
      RESULT_CALLS,
      5,
    );

    expectResultReplies(replies);
    expect(errors).toEqual(
      ["string", "array", "number"].map((kind) => ({
        method: "DataTransfer",
        message: `The answer to DataTransfer must be a JSON object, got ${kind}`,
      })),
    );
  });

  test("M14: BrowserOCPPClient answers InternalError; no result is sent as {}", async () => {
    vi.stubGlobal("WebSocket", WebSocket);

    const replies = await exchangeWithClient(RESULT_CALLS, 5, async (port) => {
      const browser = new BrowserOCPPClient({
        endpoint: `ws://localhost:${port}`,
        identity: "B-M14",
        protocols: ["ocpp1.6"],
        reconnect: false,
        logging: false,
      });
      browser.on("error", () => {});
      browser.handle(
        ({ params }) => WRONG_RESULTS[String(params.vendorId)] as object,
      );
      browserClosers.push(() => browser.close({ force: true }));
      await browser.connect();
    });

    expectResultReplies(replies);
  });
});

/** An engine with the given sessions, its safety margin off so the numbers are exact. */
function engineWith(
  maxGridPowerKw: number,
  minChargeRateKws: number[],
  phases: 1 | 3 = 3,
): SmartChargingEngine {
  const engine = new SmartChargingEngine({
    siteId: "S-312",
    maxGridPowerKw,
    safetyMarginPct: 0,
    phases,
    algorithm: "EQUAL_SHARE",
    dispatcher: async () => {},
  });
  minChargeRateKws.forEach((minChargeRateKw, i) =>
    engine.addSession({
      transactionId: i + 1,
      clientId: `CP-${i + 1}`,
      minChargeRateKw,
    }),
  );
  return engine;
}

describe("M11: the 1.6 profiles the builder makes pass the 1.6 schema", () => {
  test("M11: every profile passes SetChargingProfile.req, in amps and in watts", () => {
    const validator = getStandardValidator("ocpp1.6");
    const failures: string[] = [];
    for (const gridKw of [95, 100, 33.3, 7.77, 250]) {
      for (const mins of [[0], [0, 2], [1.234, 2, 3.33], [4, 4, 4, 4]]) {
        for (const phases of [1, 3] as const) {
          for (const profile of engineWith(gridKw, mins, phases).optimize()) {
            for (const rateUnit of ["A", "W"] as const) {
              const csChargingProfiles = buildOcpp16Profile(profile, {
                rateUnit,
              });
              try {
                validator?.validate("urn:SetChargingProfile.req", {
                  connectorId: 1,
                  csChargingProfiles,
                });
              } catch (err) {
                failures.push(
                  `${gridKw} kW, mins ${mins}, ${phases} phases, ${rateUnit}: ${(err as Error).message}`,
                );
              }
            }
          }
        }
      }
    }
    expect(validator).not.toBeNull();
    expect(failures).toEqual([]);
  });

  test("M11: the limit is rounded down, so the site stays under the grid cap", () => {
    const profiles = engineWith(95, [0, 2]).optimize();
    const limits = profiles.map(
      (p) =>
        buildOcpp16Profile(p, { rateUnit: "A" }).chargingSchedule
          .chargingSchedulePeriod[0]?.limit ?? Number.NaN,
    );

    expect(limits).toEqual([68.8, 68.8]);
    const totalW = limits.reduce((sum, amps) => sum + amps * 3 * 230, 0);
    expect(totalW).toBeLessThanOrEqual(95_000);
  });

  test("M11: a session given exactly its minimum keeps limit = minChargingRate", () => {
    const [profile] = engineWith(8, [4, 4]).optimize();
    const { chargingSchedule } = buildOcpp16Profile(
      profile as NonNullable<typeof profile>,
      { rateUnit: "A" },
    );

    expect(chargingSchedule.chargingSchedulePeriod[0]?.limit).toBe(5.7);
    expect(chargingSchedule.minChargingRate).toBe(5.7);
  });

  test("M11: a rate that is a whole number of tenths is not rounded below itself", () => {
    // 2.01 * 1000 is 2009.9999999999998, and 4.02 * 1000 / 120 is 33.49999…
    const profile: SessionProfile = {
      transactionId: 1,
      clientId: "CP-1",
      connectorId: 1,
      allocatedKw: 10,
      allocatedW: 10_000,
      allocatedAmpsPerPhase: 83.33,
      minChargeRateKw: 2.01,
      phases: 1,
      voltageV: 120,
    };
    const inWatts = buildOcpp16Profile(profile, { rateUnit: "W" });
    const inAmps = buildOcpp16Profile(
      { ...profile, minChargeRateKw: 4.02 },
      { rateUnit: "A" },
    );

    expect(inWatts.chargingSchedule.minChargingRate).toBe(2010);
    expect(inAmps.chargingSchedule.minChargingRate).toBe(33.5);
  });

  test("X10: the 2.0.1 builder keeps one decimal, as 2.0.1's spec text asks", () => {
    const [, profile] = engineWith(95, [0, 2]).optimize();
    const [schedule] = buildOcpp201Profile(
      profile as NonNullable<typeof profile>,
      { rateUnit: "A" },
    ).chargingSchedule;

    expect(schedule?.chargingSchedulePeriod[0]?.limit).toBe(68.8);
    expect(schedule?.minChargingRate).toBe(2.8);
  });
});

describe("X11: the engine's two-decimal floor does not lose a hundredth to float error", () => {
  test("X11: a minimum or a grid of 2.3 or 4.1 kW stays 2.3 or 4.1", () => {
    expect(engineWith(50, [2.3], 1).optimize()[0]?.minChargeRateKw).toBe(2.3);
    expect(engineWith(2.3, [0], 1).optimize()[0]?.allocatedKw).toBe(2.3);
    expect(engineWith(4.1, [0], 1).optimize()[0]?.allocatedKw).toBe(4.1);
  });

  test("X11: rounding still goes down, so the site stays under the grid cap", () => {
    const profiles = engineWith(10, [0, 0, 0], 1).optimize();

    expect(profiles.map((p) => p.allocatedKw)).toEqual([3.33, 3.33, 3.33]);
  });
});

describe("L8: the smart charging engine refuses numbers that are not finite", () => {
  const base: SmartChargingEngineConfig = {
    siteId: "S-L8",
    maxGridPowerKw: 50,
    algorithm: "EQUAL_SHARE",
    dispatcher: async () => {},
  };

  test("L8: the constructor refuses NaN and Infinity", () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(
        () => new SmartChargingEngine({ ...base, maxGridPowerKw: bad }),
      ).toThrow(SmartChargingConfigError);
      expect(
        () => new SmartChargingEngine({ ...base, voltageV: bad }),
      ).toThrow(SmartChargingConfigError);
    }
    expect(
      () => new SmartChargingEngine({ ...base, safetyMarginPct: Number.NaN }),
    ).toThrow(SmartChargingConfigError);
  });

  test("L8: setGridLimit() and setSafetyMargin() refuse them too", () => {
    const engine = new SmartChargingEngine(base);
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => engine.setGridLimit(bad)).toThrow(SmartChargingConfigError);
    }
    expect(() => engine.setSafetyMargin(Number.NaN)).toThrow(
      SmartChargingConfigError,
    );
    engine.addSession({ transactionId: 1, clientId: "CP-1" });
    expect(engine.optimize()[0]?.allocatedKw).toBeGreaterThan(0);
  });
});

/** Open a WebSocket upgrade with these headers; "connected" or "HTTP <status>". */
async function upgradeWith(
  server: OCPPServer,
  headers: Record<string, string>,
): Promise<string> {
  const http = await server.listen(0);
  const { port } = http.address() as AddressInfo;
  return new Promise((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/CP1`, ["ocpp1.6"], {
      headers,
    });
    ws.on("open", () => {
      ws.terminate();
      resolve("connected");
    });
    ws.on("unexpected-response", (_req, res) => {
      res.resume();
      resolve(`HTTP ${res.statusCode}`);
    });
    ws.on("error", (err) => resolve(`error ${err.message}`));
  });
}

function proxied(xff: string | undefined, proto?: string): IncomingMessage {
  const headers: Record<string, string> = {};
  if (xff !== undefined) headers["x-forwarded-for"] = xff;
  if (proto !== undefined) headers["x-forwarded-proto"] = proto;
  return { headers, socket: { remoteAddress: "10.0.0.1" } } as never;
}

function corsServer(options: Parameters<OCPPServer["cors"]>[0]): OCPPServer {
  const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
  servers.push(server);
  return server.cors(options);
}

describe("X1: the client IP is the address the trusted proxy saw", () => {
  test("X1: trustProxy true takes the right-most X-Forwarded-For entry", () => {
    // The client wrote 1.2.3.4; the proxy appended the address it saw.
    expect(getClientIp(proxied("1.2.3.4, 203.0.113.7"), true)).toBe(
      "203.0.113.7",
    );
    expect(getClientIp(proxied("203.0.113.7"), true)).toBe("203.0.113.7");
  });

  test("X1: a hop count walks that many entries in from the right", () => {
    const chain = proxied("1.2.3.4, 203.0.113.7, 70.41.3.18");
    expect(getClientIp(chain, 1)).toBe("70.41.3.18");
    expect(getClientIp(chain, 2)).toBe("203.0.113.7");
    expect(getClientIp(chain, 3)).toBe("1.2.3.4");
    expect(getClientIp(chain, 9)).toBe("1.2.3.4");
    expect(getClientIp(chain, 0)).toBe("10.0.0.1");
  });

  test("X1: a client cannot pick its own rate-limit bucket", async () => {
    const server = new OCPPServer({
      protocols: ["ocpp1.6"],
      logging: false,
      connectionRateLimit: { limit: 1, windowMs: 60_000, trustProxy: true },
    });
    servers.push(server);

    const first = await upgradeWith(server, {
      "X-Forwarded-For": "1.1.1.1, 203.0.113.7",
    });
    const second = await upgradeWith(server, {
      "X-Forwarded-For": "2.2.2.2, 203.0.113.7",
    });

    expect(first).toBe("connected");
    expect(second).toBe("HTTP 429");
  });

  test("X1: a trustProxy that is not a whole number of hops is refused", () => {
    for (const bad of [-1, 1.5, Number.NaN]) {
      expect(() => corsServer({ trustProxy: bad })).toThrow(/trustProxy/);
      expect(
        () =>
          new OCPPServer({
            connectionRateLimit: { limit: 1, windowMs: 1000, trustProxy: bad },
          }),
      ).toThrow(/trustProxy/);
    }
    const options: ServerOptions = {
      connectionRateLimit: { limit: 1, windowMs: 1000, trustProxy: 2 },
    };
    expect(() => new OCPPServer(options)).not.toThrow();
  });
});

describe("M8: allowedIPs reads the forwarded client IP when a proxy is trusted", () => {
  test("M8: an allowed client behind the proxy connects", async () => {
    const server = corsServer({ allowedIPs: ["203.0.113.7"], trustProxy: true });

    expect(
      await upgradeWith(server, { "X-Forwarded-For": "203.0.113.7" }),
    ).toBe("connected");
  });

  test("M8: a client that writes the allowed IP itself is refused", async () => {
    const server = corsServer({ allowedIPs: ["203.0.113.7"], trustProxy: true });

    expect(
      await upgradeWith(server, {
        "X-Forwarded-For": "203.0.113.7, 198.51.100.4",
      }),
    ).toBe("HTTP 403");
  });

  test("M8: without trustProxy the socket address is still what counts", async () => {
    const server = corsServer({ allowedIPs: ["203.0.113.7"] });

    expect(
      await upgradeWith(server, { "X-Forwarded-For": "203.0.113.7" }),
    ).toBe("HTTP 403");
  });
});

describe("L4: X-Forwarded-Proto is read without case, hop by hop", () => {
  test("L4: HTTPS and WSS in upper case count as secure", () => {
    for (const proto of ["HTTPS", "Wss", " https "]) {
      expect(
        checkCORS(proxied(undefined, proto), {
          allowedSchemes: ["wss"],
          trustProxy: true,
        }).allowed,
      ).toBe(true);
    }
  });

  test("L4: a list is read like X-Forwarded-For, from the right", () => {
    // The client claimed https; the one trusted proxy appended what it saw.
    const spoofed = proxied(undefined, "https, http");
    expect(
      checkCORS(spoofed, { allowedSchemes: ["wss"], trustProxy: true }).allowed,
    ).toBe(false);
    // Two proxies: the outer one saw https, the inner one plain http.
    expect(
      checkCORS(spoofed, { allowedSchemes: ["wss"], trustProxy: 2 }).allowed,
    ).toBe(true);
  });
});

/** A connected charger as the broker plugins see it. */
function pluginClient(identity: string) {
  return { identity, handshake: { remoteAddress: "127.0.0.1" } } as never;
}

/** The topic the MQTT plugin publishes a connect for this identity on. */
function mqttConnectTopic(identity: string): string {
  const topics: string[] = [];
  const plugin = mqttPlugin({
    client: {
      connected: true,
      publish: (topic: string) => {
        topics.push(topic);
      },
      end: () => {},
    },
  });
  plugin.onConnection?.(pluginClient(identity));
  return topics[0] ?? "";
}

/** The routing key the AMQP plugin publishes a connect for this identity with. */
function amqpConnectKey(identity: string, routingKey?: string): string {
  const keys: string[] = [];
  const plugin = amqpPlugin({
    channel: {
      publish: (_exchange: string, key: string) => {
        keys.push(key);
        return true;
      },
      close: () => {},
    },
    ...(routingKey !== undefined && { routingKey }),
  });
  plugin.onConnection?.(pluginClient(identity));
  return keys[0] ?? "";
}

describe("M6: the MQTT topic holds no wildcard or extra level from the identity", () => {
  test("M6: #, +, / and NUL are percent-encoded, and so is %", () => {
    expect(mqttConnectTopic("CP#")).toBe("ocpp/CP%23/connect");
    expect(mqttConnectTopic("x+y")).toBe("ocpp/x%2By/connect");
    expect(mqttConnectTopic("a/b")).toBe("ocpp/a%2Fb/connect");
    expect(mqttConnectTopic("n\u0000ul")).toBe("ocpp/n%00ul/connect");
    expect(mqttConnectTopic("CP%23")).toBe("ocpp/CP%2523/connect");
  });

  test("M6: the encoded level decodes back to the identity", () => {
    for (const identity of ["CP#", "x+y", "a/b", "CP%23", "CP-001"]) {
      const level = mqttConnectTopic(identity).split("/")[1] ?? "";
      expect(decodeURIComponent(level)).toBe(identity);
    }
  });

  test("M6: a plain identity is unchanged", () => {
    expect(mqttConnectTopic("CP-001")).toBe("ocpp/CP-001/connect");
  });
});

describe("X2: the AMQP routing key takes the identity as one literal word", () => {
  test("X2: $ patterns are not expanded", () => {
    expect(amqpConnectKey("$&")).toBe("ocpp.connect.$&");
    expect(amqpConnectKey("$'x")).toBe("ocpp.connect.$'x");
  });

  test("X2: ., * and # are percent-encoded, and so is %", () => {
    expect(amqpConnectKey("a.b")).toBe("ocpp.connect.a%2Eb");
    expect(amqpConnectKey("CP*")).toBe("ocpp.connect.CP%2A");
    expect(amqpConnectKey("CP#")).toBe("ocpp.connect.CP%23");
    expect(amqpConnectKey("50%")).toBe("ocpp.connect.50%25");
    expect(amqpConnectKey("CP-001")).toBe("ocpp.connect.CP-001");
  });

  test("X2: a custom pattern gets the same escaping", () => {
    expect(amqpConnectKey("a.b", "site1.{identity}.{event}")).toBe(
      "site1.a%2Eb.connect",
    );
  });
});

/** Rejections no one handled while `run` ran, after the queues have drained. */
async function unhandledRejections(run: () => void): Promise<string[]> {
  const seen: string[] = [];
  const listener = (reason: Error) => seen.push(reason.message);
  process.on("unhandledRejection", listener);
  try {
    run();
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
  } finally {
    process.off("unhandledRejection", listener);
  }
  return seen;
}

describe("M7, X12: the async worker works again after close() then listen()", () => {
  test("M7: a restarted server's worker accepts and runs tasks", async () => {
    const worker = asyncWorkerPlugin();
    const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
    servers.push(server);
    server.plugin(worker);
    await server.listen(0);
    await server.close();
    await server.listen(0);

    let ran = false;
    const accepted = worker.enqueue("after-restart", async () => {
      ran = true;
    });
    await until(() => ran, 1000).catch(() => {});

    expect(accepted).toBe(true);
    expect(ran).toBe(true);
  });

  test("X12: the old drain timer does not empty the restarted worker's queue", async () => {
    const warn = vi.fn();
    const worker = asyncWorkerPlugin({
      concurrency: 1,
      drainTimeoutMs: 150,
      logger: { warn },
    });
    const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
    servers.push(server);
    server.plugin(worker);
    await server.listen(0);
    // A task in flight at close(), so close() waits for the drain.
    worker.enqueue("in-flight", async () => {
      await sleep(30);
    });
    await server.close();
    await server.listen(0);

    worker.enqueue("blocking", () => new Promise(() => {}));
    worker.enqueue("queued", async () => {});
    await sleep(250);

    expect(worker.queueSize()).toBe(1);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("L2: a task that throws before returning a promise", () => {
  test("L2: frees its slot, reaches onError, and the next task runs", async () => {
    const onError = vi.fn();
    const worker = asyncWorkerPlugin({ concurrency: 1, onError });

    expect(() =>
      worker.enqueue("throws", () => {
        throw new Error("sync boom");
      }),
    ).not.toThrow();
    let ran = false;
    worker.enqueue("next", async () => {
      ran = true;
    });
    await until(() => ran, 1000).catch(() => {});

    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ message: "sync boom" }),
      "throws",
    );
    expect(ran).toBe(true);
    expect(worker.activeCount()).toBe(0);
  });
});

describe("L1, X13: closing a broker plugin leaves no unhandled rejection", () => {
  test("L1: a Redis quit() that rejects is handled", async () => {
    const plugin = redisPubSubPlugin({
      client: {
        publish: async () => 0,
        quit: () => Promise.reject(new Error("redis already closed")),
      },
    });

    expect(await unhandledRejections(() => plugin.onClose?.())).toEqual([]);
  });

  test("L1: closeClient false leaves the app's Redis client open", () => {
    const quit = vi.fn(async () => "OK");
    const plugin = redisPubSubPlugin({
      client: { publish: async () => 0, quit },
      closeClient: false,
    });
    plugin.onClose?.();

    expect(quit).not.toHaveBeenCalled();
  });

  test("X13: an AMQP channel close() that rejects is handled", async () => {
    const plugin = amqpPlugin({
      channel: {
        publish: () => true,
        close: () => Promise.reject(new Error("channel already closed")),
      },
    });

    expect(await unhandledRejections(() => plugin.onClose?.())).toEqual([]);
  });
});

/** GET a path: its status and headers, or "no answer" after `ms`. */
function plainGet(
  port: number,
  path = "/",
  ms = 2000,
): Promise<{ status: number | "no answer"; upgrade?: string | undefined }> {
  return new Promise((resolve) => {
    const req = httpGet({ host: "127.0.0.1", port, path }, (res) => {
      res.resume();
      resolve({ status: res.statusCode ?? 0, upgrade: res.headers.upgrade });
    });
    req.setTimeout(ms, () => {
      req.destroy();
      resolve({ status: "no answer" });
    });
    req.on("error", () => resolve({ status: "no answer" }));
  });
}

describe("L3: securityProfile accepts only the integers 0 to 3", () => {
  const BAD_PROFILES = ["3", 4, Number.NaN, 2.5, -1];

  test("L3: the client refuses any other value", () => {
    for (const bad of BAD_PROFILES) {
      expect(
        () =>
          new OCPPClient({
            identity: "CP1",
            endpoint: "wss://csms.example.com/ocpp",
            protocols: ["ocpp1.6"],
            securityProfile: bad as never,
            password: "secret-password",
            logging: false,
          }),
      ).toThrow(/securityProfile must be 0, 1, 2 or 3/);
    }
  });

  test("L3: the server refuses any other value, in the constructor and reconfigure()", () => {
    for (const bad of BAD_PROFILES) {
      expect(() => new OCPPServer({ securityProfile: bad as never })).toThrow(
        /securityProfile must be 0, 1, 2 or 3/,
      );
    }
    const server = new OCPPServer({ securityProfile: SecurityProfile.NONE });
    expect(() => server.reconfigure({ securityProfile: 4 as never })).toThrow(
      /securityProfile must be 0, 1, 2 or 3/,
    );
  });

  test("L3: the four profiles are still accepted", () => {
    for (const profile of [0, 1, 2, 3]) {
      expect(() => new OCPPServer({ securityProfile: profile })).not.toThrow();
    }
  });
});

describe("L5: a plain HTTP request is answered, not left hanging", () => {
  test("L5: with healthEndpoint off, the server answers 426 Upgrade Required", async () => {
    const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
    servers.push(server);
    const http = await server.listen(0);
    const { port } = http.address() as AddressInfo;

    const reply = await plainGet(port);

    expect(reply.status).toBe(426);
    expect(reply.upgrade).toBe("websocket");
  });

  test("L5: WebSocket upgrades still connect", async () => {
    const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
    servers.push(server);

    expect(await upgradeWith(server, {})).toBe("connected");
  });

  test("L5: with healthEndpoint on, unknown paths still get 404", async () => {
    const server = new OCPPServer({
      protocols: ["ocpp1.6"],
      logging: false,
      healthEndpoint: { auth: { bearer: "a-long-enough-health-token" } },
    });
    servers.push(server);
    const http = await server.listen(0);
    const { port } = http.address() as AddressInfo;

    expect((await plainGet(port, "/nope")).status).toBe(404);
  });

  test("L5: on the app's own HTTP server, the app keeps answering", async () => {
    const app = createServer((_req, res) => {
      res.writeHead(200);
      res.end("app");
    });
    const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
    servers.push(server);
    await server.listen(0, undefined, { server: app });
    await new Promise<void>((r) => app.listen(0, "127.0.0.1", () => r()));
    const { port } = app.address() as AddressInfo;

    try {
      expect((await plainGet(port)).status).toBe(200);
    } finally {
      await new Promise<void>((r) => app.close(() => r()));
    }
  });
});

/** A WebSocket server that accepts a client offering no subprotocol and keeps it. */
async function laxWsServer(): Promise<{ port: number; close(): Promise<void> }> {
  const wss = new WebSocketServer({ port: 0, host: "127.0.0.1" });
  await new Promise((r) => wss.once("listening", r));
  return {
    port: (wss.address() as AddressInfo).port,
    close: () =>
      new Promise<void>((r) => {
        for (const ws of wss.clients) ws.terminate();
        wss.close(() => r());
      }),
  };
}

async function subprotocolCheck(baseUrl: string): Promise<boolean | undefined> {
  let passed: boolean | undefined;
  await transportSuite.run({ baseUrl, protocol: "ocpp1.6" }, async (name, _s, fn) => {
    if (name === "Server requires subprotocol") passed = (await fn()).passed;
  });
  return passed;
}

/** Run with console and stdout muted; the CLI draws to the terminal. */
async function quietly<T>(run: () => Promise<T>): Promise<T> {
  const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    return await run();
  } finally {
    write.mockRestore();
    log.mockRestore();
  }
}

describe("L10: ocpp test agrees with OCPP-J and fails CI on a HIGH issue", () => {
  test("L10: a server that completes the handshake without a protocol and closes passes", async () => {
    const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
    servers.push(server);
    const port = ((await server.listen(0)).address() as AddressInfo).port;

    expect(await subprotocolCheck(`ws://127.0.0.1:${port}/CP1`)).toBe(true);
  }, 30_000);

  test("L10: a server that keeps a connection with no protocol open fails", async () => {
    const lax = await laxWsServer();
    try {
      expect(await subprotocolCheck(`ws://127.0.0.1:${lax.port}/CP1`)).toBe(
        false,
      );
    } finally {
      await lax.close();
    }
  }, 30_000);

  test("L10: a failed HIGH check sets exit code 1", async () => {
    const lax = await laxWsServer();
    const reportDir = mkdtempSync(join(tmpdir(), "ocpp-test-"));
    const before = process.exitCode;
    try {
      await quietly(() =>
        runTest({
          endpoint: `ws://127.0.0.1:${lax.port}`,
          identity: "CP1",
          protocol: "ocpp1.6",
          suite: "transport",
          report: "json",
          reportDir,
        }),
      );
      expect(process.exitCode).toBe(1);
    } finally {
      process.exitCode = before;
      await lax.close();
      rmSync(reportDir, { recursive: true, force: true });
    }
  }, 60_000);
});

/** Timers keeping the event loop alive. */
const liveTimers = () =>
  process.getActiveResourcesInfo().filter((r) => r === "Timeout").length;

describe("L9: ocpp load-test leaves no timer running once stopped", () => {
  test("L9: Ctrl-C clears every heartbeat, drop and ramp-up timer", async () => {
    const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
    servers.push(server);
    let booted = 0;
    server.on("client", (c) => {
      c.handle("ocpp1.6", "BootNotification", () => {
        booted++;
        return { status: "Accepted", currentTime: new Date().toISOString(), interval: 60 };
      });
    });
    const port = ((await server.listen(0)).address() as AddressInfo).port;
    const reportDir = mkdtempSync(join(tmpdir(), "ocpp-load-"));
    const before = liveTimers();
    const sigintBefore = new Set(process.listeners("SIGINT"));

    try {
      await quietly(async () => {
        const run = runLoadTest({
          endpoint: `ws://127.0.0.1:${port}`,
          clients: 3,
          rampUp: 1,
          mode: "heartbeat",
          protocol: "ocpp1.6",
          report: "json",
          reportDir,
        });
        await until(() => booted === 3, 5000);
        // Ctrl-C, without signalling the test runner: call the CLI's listener.
        const stop = process
          .listeners("SIGINT")
          .find((listener) => !sigintBefore.has(listener));
        stop?.("SIGINT");
        await run;
      });
      await server.close({ force: true });

      await vi.waitFor(() => expect(liveTimers()).toBeLessThanOrEqual(before), {
        timeout: 3000,
      });
    } finally {
      rmSync(reportDir, { recursive: true, force: true });
    }
  }, 30_000);
});

/** A raw 1.6 peer that answers each CALL with [4, id, "NotImplemented", "nope", ...tail]. */
async function errorReplyPeer(
  tail: JsonValue[],
): Promise<{ port: number; close(): Promise<void> }> {
  const peer = new WebSocketServer({ port: 0, handleProtocols: () => "ocpp1.6" });
  peer.on("connection", (ws) =>
    ws.on("message", (data) => {
      const frame = JSON.parse(data.toString()) as JsonValue[];
      if (frame[0] === 2) {
        ws.send(JSON.stringify([4, frame[1], "NotImplemented", "nope", ...tail]));
      }
    }),
  );
  await new Promise((resolve) => peer.once("listening", resolve));
  return {
    port: (peer.address() as AddressInfo).port,
    close: () =>
      new Promise<void>((resolve) => {
        for (const ws of peer.clients) ws.terminate();
        peer.close(() => resolve());
      }),
  };
}

/** How a call ended: the peer's code and details, or "timed out". */
async function callOutcome(
  call: () => Promise<unknown>,
): Promise<{ code: string; details: JsonValue } | "timed out"> {
  try {
    await call();
    return "timed out";
  } catch (err) {
    // The browser client has its own TimeoutError class; the name is shared.
    if ((err as Error).name === "TimeoutError") return "timed out";
    const rpc = err as { rpcErrorCode: string; details: JsonValue };
    return { code: rpc.rpcErrorCode, details: rpc.details };
  }
}

const BAD_DETAILS: Array<[string, JsonValue[]]> = [
  ["null", [null]],
  ["an empty string", [""]],
  ["an array", [[]]],
  ["missing", []],
];

describe("S3: a CALLERROR whose ErrorDetails is not an object still ends its call", () => {
  for (const [label, tail] of BAD_DETAILS) {
    test(`S3: OCPPClient rejects with the peer's code when ErrorDetails is ${label}`, async () => {
      const peer = await errorReplyPeer(tail);
      try {
        const client = makeClient(peer.port);
        await client.connect();

        const outcome = await callOutcome(() =>
          client.call("ocpp1.6", "Heartbeat", {}, { timeoutMs: 3000 }),
        );

        expect(outcome).toEqual({ code: "NotImplemented", details: {} });
      } finally {
        await peer.close();
      }
    });

    test(`S3: BrowserOCPPClient rejects with the peer's code when ErrorDetails is ${label}`, async () => {
      vi.stubGlobal("WebSocket", WebSocket);
      const peer = await errorReplyPeer(tail);
      try {
        const browser = new BrowserOCPPClient({
          endpoint: `ws://localhost:${peer.port}`,
          identity: "B-S3",
          protocols: ["ocpp1.6"],
          reconnect: false,
          logging: false,
        });
        browser.on("error", () => {});
        browserClosers.push(() => browser.close({ force: true }));
        await browser.connect();

        const outcome = await callOutcome(() =>
          browser.call("ocpp1.6", "Heartbeat", {}, { timeoutMs: 3000 }),
        );

        expect(outcome).toEqual({ code: "NotImplemented", details: {} });
      } finally {
        await peer.close();
      }
    });
  }
});

describe("X7: a 2.1 command for an EVSE reaches the 1.6 connector with that number", () => {
  // A 1.6 connector is a 2.x EVSE (the OCA's 1.x advice: each connector as
  // its own EVSE). In 2.x, connectorId counts from 1 within an EVSE.
  test("UnlockConnector, ChangeAvailability and TriggerMessage go by the EVSE id", async () => {
    const p = await proxiedCsms("X7-CP");
    const charger = await p.charger();
    const got: Record<string, (number | undefined)[]> = {
      UnlockConnector: [],
      ChangeAvailability: [],
      TriggerMessage: [],
    };
    charger.handle("UnlockConnector", ({ params }) => {
      got.UnlockConnector?.push(params.connectorId);
      return { status: "Unlocked" };
    });
    charger.handle("ChangeAvailability", ({ params }) => {
      got.ChangeAvailability?.push(params.connectorId);
      return { status: "Accepted" };
    });
    charger.handle("TriggerMessage", ({ params }) => {
      got.TriggerMessage?.push(params.connectorId);
      return { status: "Accepted" };
    });
    await until(() => p.upstreams.length === 1);
    const station = p.upstreams[0];

    // The spec's numbering (connector 1 of EVSE 2), then the one the proxy
    // reported before 3.2 (connector 2 of EVSE 2): both name 1.6 connector 2.
    for (const connectorId of [1, 2]) {
      await station?.call("UnlockConnector", { evseId: 2, connectorId });
      await station?.call("ChangeAvailability", {
        operationalStatus: "Inoperative",
        evse: { id: 2, connectorId },
      });
      await station?.call("TriggerMessage", {
        requestedMessage: "StatusNotification",
        evse: { id: 2, connectorId },
      });
    }
    // Without an EVSE: the whole charger, and no connector.
    await station?.call("ChangeAvailability", {
      operationalStatus: "Operative",
    });
    await station?.call("TriggerMessage", { requestedMessage: "Heartbeat" });

    expect(got).toEqual({
      UnlockConnector: [2, 2],
      ChangeAvailability: [2, 2, 0],
      TriggerMessage: [2, 2, undefined],
    });
  });
});

describe("X17: a 1.6 connector reaches the CSMS as connector 1 of its EVSE", () => {
  // 2.x numbers connectors from 1 within each EVSE ("The id of the connector
  // within the EVSE"), and a 1.6 connector is an EVSE with one connector.
  const CONNECTOR = 2;
  /** Connector 0: the whole charger, in 1.6 and 2.x. */
  const WHOLE_CHARGER = 0;

  test("StatusNotification, StartTransaction and MeterValues", async () => {
    const p = await proxiedCsms("X17-CP");
    const charger = await p.charger();
    await until(() => p.upstreams.length === 1);
    const statuses: Array<[number, number]> = [];
    p.upstreams[0]?.handle("ocpp2.1", "StatusNotification", ({ params }) => {
      statuses.push([params.evseId, params.connectorId]);
      return {};
    });
    const status = (connectorId: number) =>
      charger.call("StatusNotification", {
        connectorId,
        errorCode: "NoError",
        status: "Available",
      });
    await status(CONNECTOR);
    await status(WHOLE_CHARGER);
    const timestamp = new Date().toISOString();
    const { transactionId } = await charger.call("StartTransaction", {
      connectorId: CONNECTOR,
      idTag: "TAG1",
      meterStart: 0,
      timestamp,
    });
    await charger.call("MeterValues", {
      connectorId: CONNECTOR,
      transactionId,
      meterValue: [{ timestamp, sampledValue: [{ value: "10" }] }],
    });

    expect(statuses).toEqual([
      [CONNECTOR, 1],
      [WHOLE_CHARGER, WHOLE_CHARGER],
    ]);
    expect(p.events.map((e) => [e.eventType, e.evse])).toEqual([
      ["Started", { id: CONNECTOR, connectorId: 1 }],
      ["Updated", { id: CONNECTOR, connectorId: 1 }],
    ]);
  });
});

describe("X16: a StartTransaction the charger resends stays one transaction", () => {
  // A charger resends a start whose answer it lost. SteVe matches a repeat on
  // connector, idTag, timestamp and meterStart and answers with the same id;
  // CitrineOS matches a 2.x repeat on its transactionId.
  const START = {
    connectorId: 1,
    idTag: "TAG1",
    meterStart: 100,
    timestamp: "2026-12-14T10:00:00.000Z",
  };
  const ids = (events: TransactionEvent21[]) =>
    events.map((e) => [e.eventType, e.transactionInfo.transactionId, e.seqNo]);

  test("a start resent after the CSMS dropped before answering keeps its 2.x id", async () => {
    let dropped = false;
    const p = await proxiedCsms("X16-DROP", {
      onEvent: async (event, client) => {
        if (event.eventType === "Started" && !dropped) {
          dropped = true;
          void client.close({ force: true });
          await new Promise(() => {});
        }
      },
    });
    const charger = await p.charger();
    let closed = false;
    charger.once("close", () => {
      closed = true;
    });
    void charger.call("StartTransaction", START).catch(() => {});
    await until(() => closed, 3000);

    const again = await p.charger();
    const { transactionId } = await again.call("StartTransaction", START);
    await stopTx(again, transactionId);

    const uuid = p.events[0]?.transactionInfo.transactionId;
    expect(ids(p.events)).toEqual([
      ["Started", uuid, 0],
      ["Started", uuid, 0],
      ["Ended", uuid, 1],
    ]);
  });

  test("a start resent after its answer was lost gets the same ids, and its stop leaves nothing open", async () => {
    const p = await proxiedCsms("X16-LOST");
    const charger = await p.charger();
    charger.handle("Reset", () => ({ status: "Accepted" }));
    const first = await charger.call("StartTransaction", START);
    const resent = await charger.call("StartTransaction", START);
    expect(resent.transactionId).toBe(first.transactionId);
    await stopTx(charger, first.transactionId);

    const uuid = p.events[0]?.transactionInfo.transactionId;
    expect(ids(p.events)).toEqual([
      ["Started", uuid, 0],
      ["Started", uuid, 0],
      ["Ended", uuid, 1],
    ]);
    // Reset OnIdle is refused while a transaction is open (M10).
    await until(() => p.upstreams.length === 1);
    await expect(
      p.upstreams[0]?.call("Reset", { type: "OnIdle" }),
    ).resolves.toEqual({ status: "Accepted" });
  });

  test("a start that differs, or is on another connector, is a new transaction", async () => {
    const p = await proxiedCsms("X16-NEW");
    const charger = await p.charger();
    const a = await charger.call("StartTransaction", START);
    const b = await charger.call("StartTransaction", { ...START, connectorId: 2 });
    await stopTx(charger, a.transactionId);
    const c = await charger.call("StartTransaction", {
      ...START,
      timestamp: "2026-12-14T11:00:00.000Z",
    });

    expect(new Set([a, b, c].map((r) => r.transactionId)).size).toBe(3);
    const started = p.events.filter((e) => e.eventType === "Started");
    expect(
      new Set(started.map((e) => e.transactionInfo.transactionId)).size,
    ).toBe(3);
  });
});

describe("X18: a route never lists a version its server does not serve", () => {
  const servers: OCPPServer[] = [];
  afterEach(async () => {
    await Promise.all(
      servers.splice(0).map((s) => s.close({ force: true }).catch(() => {})),
    );
  });
  const serve = (protocols?: string[]) => {
    const server = new OCPPServer({
      ...(protocols ? { protocols } : {}),
      logging: false,
    });
    servers.push(server);
    return server;
  };

  test("attachRouters() refuses a route configured with another version", () => {
    const server = serve(["ocpp1.6"]);
    const route = createRouter("/ocpp/:identity").config({
      protocols: ["ocpp1.6", "ocpp2.0.1"],
    });
    expect(() => server.attachRouters(route)).toThrow(/"ocpp2\.0\.1"/);
  });

  test("config() on an attached route is checked the same way", () => {
    const server = serve(["ocpp1.6"]);
    const route = createRouter("/ocpp/:identity");
    server.attachRouters(route);
    expect(() => route.config({ protocols: ["ocpp2.1"] })).toThrow(
      /"ocpp2\.1"/,
    );
  });

  test("reconfigure() refuses to drop a version a route lists, and changes nothing", async () => {
    const server = serve(["ocpp1.6", "ocpp2.0.1"]);
    server.route("/ocpp/:identity");
    server.attachRouters(
      createRouter("/v201/:identity").config({ protocols: ["ocpp2.0.1"] }),
    );
    expect(() => server.reconfigure({ protocols: ["ocpp1.6"] })).toThrow(
      /"ocpp2\.0\.1"/,
    );
    const http = await server.listen(0);
    const port = (http.address() as AddressInfo).port;
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ocpp/CP1`, ["ocpp2.0.1"]);
    await new Promise((resolve, reject) => {
      ws.once("open", resolve);
      ws.once("error", reject);
    });
    expect(ws.protocol).toBe("ocpp2.0.1");
    ws.terminate();
  });

  test("a route narrowing the server's list, or a server with no list, is accepted", () => {
    serve(["ocpp1.6", "ocpp2.0.1"]).attachRouters(
      createRouter("/v16/:identity").config({ protocols: ["ocpp1.6"] }),
    );
    serve().attachRouters(
      createRouter("/any/:identity").config({ protocols: ["ocpp2.1"] }),
    );
  });
});
