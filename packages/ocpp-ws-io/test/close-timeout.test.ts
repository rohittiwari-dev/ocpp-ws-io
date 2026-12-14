import { connect as tcpConnect } from "node:net";
import type { AddressInfo, Socket } from "node:net";
import { afterEach, describe, expect, test, vi } from "vitest";
import WebSocket from "ws";
import { BrowserOCPPClient } from "../src/browser/client.js";
import { OCPPClient } from "../src/client/client.js";
import { OCPPServer } from "../src/server/server.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const servers: OCPPServer[] = [];
const cleanups: Array<() => unknown> = [];

afterEach(async () => {
  for (const c of cleanups.splice(0)) await Promise.resolve(c()).catch(() => {});
  await Promise.all(
    servers.splice(0).map((s) => s.close({ force: true }).catch(() => {})),
  );
  vi.unstubAllGlobals();
});

async function startServer(): Promise<{ server: OCPPServer; port: number }> {
  const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
  servers.push(server);
  // A CSMS that never answers DataTransfer.
  server.on("client", (c) => {
    c.handle("ocpp1.6", "DataTransfer", () => new Promise(() => {}));
  });
  const http = await server.listen(0);
  return { server, port: (http.address() as AddressInfo).port };
}

/** How long `close` took, or null when it was still running after 3 s. */
async function timed(close: () => Promise<unknown>): Promise<number | null> {
  const started = Date.now();
  const done = await Promise.race([
    close().then(() => true),
    sleep(3000).then(() => false),
  ]);
  return done ? Date.now() - started : null;
}

describe("close({ timeoutMs }) (F4)", () => {
  test("OCPPClient stops waiting for a call at the deadline", async () => {
    const { port } = await startServer();
    const client = new OCPPClient({
      endpoint: `ws://localhost:${port}`,
      identity: "CP-F4",
      protocols: ["ocpp1.6"],
      callTimeoutMs: 30_000,
      pingIntervalMs: 0,
      logging: false,
    });
    client.on("error", () => {});
    cleanups.push(() => client.close({ force: true }));
    await client.connect();
    const call = client
      .call("ocpp1.6", "DataTransfer", { vendorId: "x" })
      .catch((err: Error) => err);

    const took = await timed(() => client.close({ timeoutMs: 200 }));

    expect(took).not.toBeNull();
    expect(took).toBeLessThan(2000);
    expect(await call).toBeInstanceOf(Error);
  });

  test("BrowserOCPPClient stops waiting for a call at the deadline", async () => {
    vi.stubGlobal("WebSocket", WebSocket);
    const { port } = await startServer();
    const client = new BrowserOCPPClient({
      endpoint: `ws://localhost:${port}`,
      identity: "CP-F4B",
      protocols: ["ocpp1.6"],
      callTimeoutMs: 30_000,
    });
    client.on("error", () => {});
    cleanups.push(() => client.close({ force: true }));
    await client.connect();
    void client
      .call("ocpp1.6", "DataTransfer", { vendorId: "x" })
      .catch(() => {});

    const took = await timed(() => client.close({ timeoutMs: 200 }));

    expect(took).not.toBeNull();
    expect(took).toBeLessThan(2000);
  });

  test("OCPPServer drops a charger that never answers its close frame at the deadline", async () => {
    const { server, port } = await startServer();
    const registered = new Promise((r) => server.once("client", r));
    // A charger whose link died: it completed the upgrade and never answers.
    const dead: Socket = tcpConnect(port, "127.0.0.1");
    cleanups.push(() => dead.destroy());
    dead.write(
      [
        "GET /CP-F4S HTTP/1.1",
        "Host: localhost",
        "Upgrade: websocket",
        "Connection: Upgrade",
        "Sec-WebSocket-Version: 13",
        "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==",
        "Sec-WebSocket-Protocol: ocpp1.6",
        "",
        "",
      ].join("\r\n"),
    );
    await registered;

    const took = await timed(() => server.close({ timeoutMs: 300 }));

    expect(took).not.toBeNull();
    expect(took).toBeLessThan(2000);
  });

  test("timeoutMs must be a whole number, 0 or more", async () => {
    const { server } = await startServer();
    await expect(server.close({ timeoutMs: -1 })).rejects.toThrow(RangeError);
    const client = new OCPPClient({
      endpoint: "ws://localhost:1",
      identity: "CP-F4V",
      protocols: ["ocpp1.6"],
      logging: false,
    });
    await expect(client.close({ timeoutMs: 1.5 })).rejects.toThrow(RangeError);
  });
});
