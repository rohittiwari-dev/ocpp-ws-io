import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, test, vi } from "vitest";
import WebSocket from "ws";
import { BrowserOCPPClient } from "../src/browser/client.js";
import { OCPPClient } from "../src/client/client.js";
import { OCPPServer } from "../src/server/server.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const servers: OCPPServer[] = [];
const closers: Array<() => Promise<unknown>> = [];

afterEach(async () => {
  await Promise.all(closers.splice(0).map((c) => c().catch(() => {})));
  await Promise.all(
    servers.splice(0).map((s) => s.close({ force: true }).catch(() => {})),
  );
  vi.unstubAllGlobals();
});

async function startServer(): Promise<{ server: OCPPServer; port: number }> {
  const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
  servers.push(server);
  const http = await server.listen(0);
  return { server, port: (http.address() as AddressInfo).port };
}

function nodeClient(
  port: number,
  options: Partial<ConstructorParameters<typeof OCPPClient>[0]> = {},
): OCPPClient {
  const client = new OCPPClient({
    endpoint: `ws://localhost:${port}`,
    identity: "CP-TUNE",
    protocols: ["ocpp1.6"],
    pingIntervalMs: 0,
    logging: false,
    ...options,
  });
  client.on("error", () => {});
  closers.push(() => client.close({ force: true }));
  return client;
}

/** A CSMS that closes every connection after 100 ms. */
async function shortLivedServer(): Promise<{ port: number; opens: () => number }> {
  const { server, port } = await startServer();
  let opens = 0;
  server.on("client", (c) => {
    opens++;
    setTimeout(() => void c.close({ code: 1001, reason: "restart" }), 100);
  });
  return { port, opens: () => opens };
}

describe("stableConnectionMs (F2)", () => {
  test("a connection up for stableConnectionMs starts a new reconnect count (Node)", async () => {
    const { port, opens } = await shortLivedServer();
    const client = nodeClient(port, {
      maxReconnects: 2,
      backoffMin: 50,
      backoffMax: 50,
      stableConnectionMs: 50,
    });
    let closed = false;
    client.once("close", () => {
      closed = true;
    });
    await client.connect();
    await sleep(1500);
    // With the default 10 s, the third 100 ms connection is the last.
    expect(opens()).toBeGreaterThan(3);
    expect(closed).toBe(false);
  });

  test("a connection up for stableConnectionMs starts a new reconnect count (browser)", async () => {
    vi.stubGlobal("WebSocket", WebSocket);
    const { port, opens } = await shortLivedServer();
    const client = new BrowserOCPPClient({
      endpoint: `ws://localhost:${port}`,
      identity: "CP-TUNE-B",
      protocols: ["ocpp1.6"],
      maxReconnects: 2,
      backoffMin: 50,
      backoffMax: 50,
      stableConnectionMs: 50,
    });
    client.on("error", () => {});
    closers.push(() => client.close({ force: true }));
    await client.connect();
    await sleep(1500);
    expect(opens()).toBeGreaterThan(3);
  });
});

describe("outboundBufferMax (F2)", () => {
  test("caps the frames held while reconnecting", async () => {
    const { server, port } = await startServer();
    server.on("client", (c) => {
      c.handle("ocpp1.6", "Heartbeat", () => {
        void c.close({ force: true });
        return new Promise(() => {});
      });
    });
    const client = nodeClient(port, {
      backoffMin: 2000,
      backoffMax: 2000,
      callTimeoutMs: 30_000,
      outboundBufferMax: 2,
    });
    await client.connect();

    const a = client.call("ocpp1.6", "Heartbeat", {}).catch(() => {});
    const b = client.call("ocpp1.6", "Heartbeat", {});
    await a;
    await sleep(50);
    client.sendRaw('[6,"raw-1","X",{}]');
    client.sendRaw('[6,"raw-2","X",{}]');

    await expect(b).rejects.toThrow("Outbound buffer full");
  });
});

describe("validation (F2)", () => {
  const base = {
    endpoint: "ws://localhost:1",
    identity: "CP-V",
    protocols: ["ocpp1.6"] as const,
    logging: false as const,
  };

  test("the clients refuse values that are not whole numbers in range", () => {
    expect(() => new OCPPClient({ ...base, outboundBufferMax: 0 })).toThrow(
      RangeError,
    );
    expect(() => new OCPPClient({ ...base, stableConnectionMs: -1 })).toThrow(
      RangeError,
    );
    expect(
      () => new BrowserOCPPClient({ ...base, stableConnectionMs: Number.NaN }),
    ).toThrow(RangeError);
    const client = new OCPPClient(base);
    expect(() => client.reconfigure({ outboundBufferMax: 1.5 })).toThrow(
      RangeError,
    );
    expect(() => client.reconfigure({ stableConnectionMs: 0 })).not.toThrow();
  });
});
