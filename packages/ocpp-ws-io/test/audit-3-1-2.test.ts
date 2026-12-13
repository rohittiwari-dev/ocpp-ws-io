import type { AddressInfo } from "node:net";
import Fastify from "fastify";
import { afterEach, describe, expect, test, vi } from "vitest";
import WebSocket from "ws";
import { BrowserOCPPClient } from "../src/browser/client.js";
import { OCPPClient } from "../src/client/client.js";
import { unchecked } from "../src/core/unchecked.js";
import { ocppFastifyPlugin } from "../src/frameworks/fastify/index.js";
import {
  isQueuedOffline,
  replayBufferPlugin,
} from "../src/plugins/replay-buffer.js";
import type { OCPPServerClient } from "../src/server/server-client.js";
import { OCPPServer } from "../src/server/server.js";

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
/** Browser clients are generic over their protocols, so keep their force-close. */
const browserClosers: Array<() => Promise<{ code: number; reason: string }>> =
  [];

afterEach(async () => {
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
