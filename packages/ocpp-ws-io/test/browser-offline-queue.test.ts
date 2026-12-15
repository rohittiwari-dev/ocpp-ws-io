import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import WebSocket from "ws";
import { BrowserOCPPClient } from "../src/browser/client.js";
import type { BrowserClientOptions } from "../src/browser/types.js";
import { OCPPServer } from "../src/server/server.js";

const servers: OCPPServer[] = [];
const clients: BrowserOCPPClient[] = [];

beforeEach(() => {
  vi.stubGlobal("WebSocket", WebSocket);
});

afterEach(async () => {
  await Promise.all(
    clients.splice(0).map((c) => c.close({ force: true }).catch(() => {})),
  );
  await Promise.all(
    servers.splice(0).map((s) => s.close({ force: true }).catch(() => {})),
  );
  vi.unstubAllGlobals();
});

async function csms() {
  const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
  servers.push(server);
  const heartbeats: number[] = [];
  server.on("client", (client) => {
    client.handle("Heartbeat", () => {
      heartbeats.push(Date.now());
      return { currentTime: new Date().toISOString() };
    });
  });
  const port = ((await server.listen(0)).address() as AddressInfo).port;
  return { server, port, heartbeats };
}

function browser(port: number, options: Partial<BrowserClientOptions> = {}) {
  const client = new BrowserOCPPClient({
    endpoint: `ws://localhost:${port}`,
    identity: "CP-B",
    protocols: ["ocpp1.6"],
    logging: false,
    ...options,
  });
  client.on("error", () => {});
  clients.push(client);
  return client;
}

describe("BrowserOCPPClient offlineQueue (F8)", () => {
  test("a call made before the connection opens is sent once it does", async () => {
    const { port, heartbeats } = await csms();
    const client = browser(port, { offlineQueue: true });
    const answer = client.call("Heartbeat", {});
    await client.connect();
    await expect(answer).resolves.toHaveProperty("currentTime");
    expect(heartbeats).toHaveLength(1);
  });

  test("a call made while reconnecting is sent on the new connection", async () => {
    const { server, port, heartbeats } = await csms();
    const client = browser(port, {
      offlineQueue: true,
      backoffMin: 20,
      backoffMax: 40,
    });
    await client.connect();
    const dropped = new Promise((r) => client.once("disconnect", r));
    for (const peer of server.clients) await peer.close({ force: true });
    await dropped;
    const answer = client.call("Heartbeat", {});
    await expect(answer).resolves.toHaveProperty("currentTime");
    expect(heartbeats).toHaveLength(1);
  });

  test("past offlineQueueMaxSize, the oldest queued call is dropped", async () => {
    const { port, heartbeats } = await csms();
    const client = browser(port, { offlineQueue: true, offlineQueueMaxSize: 2 });
    const first = client.call("Heartbeat", {});
    const second = client.call("Heartbeat", {});
    const third = client.call("Heartbeat", {});
    await expect(first).rejects.toThrow(/overflow/i);
    await client.connect();
    await expect(Promise.all([second, third])).resolves.toHaveLength(2);
    expect(heartbeats).toHaveLength(2);
  });

  test("close() rejects what is still queued", async () => {
    const { port } = await csms();
    const client = browser(port, { offlineQueue: true });
    const queued = client.call("Heartbeat", {});
    await client.close();
    await expect(queued).rejects.toThrow(/closed/i);
  });

  test("off by default: a call while not open throws", async () => {
    const { port } = await csms();
    const client = browser(port);
    await expect(client.call("Heartbeat", {})).rejects.toThrow(
      /Cannot call/,
    );
  });

  test("offlineQueueMaxSize must be a whole number of at least 1", () => {
    expect(() =>
      browser(1, { offlineQueue: true, offlineQueueMaxSize: 0 }),
    ).toThrow(/offlineQueueMaxSize/);
  });
});
