import { type AddressInfo, connect as tcpConnect } from "node:net";
import { afterEach, describe, expect, test, vi } from "vitest";
import WebSocket, { WebSocketServer } from "ws";
import { BrowserOCPPClient } from "../src/browser/client.js";
import { OCPPClient } from "../src/client/client.js";
import { TimeoutError } from "../src/core/errors.js";
import { OCPPServer } from "../src/server/server.js";
import { ConnectionState, SecurityProfile } from "../src/types/protocol.js";

// Regressions for the 3.1.0 audit (artifacts/duet-audit/REPORT.md), each
// named by its finding ID.

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const servers: OCPPServer[] = [];
const clients: OCPPClient[] = [];
const cleanups: Array<() => Promise<void> | void> = [];

afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(
    clients.splice(0).map((c) => c.close({ force: true }).catch(() => {})),
  );
  await Promise.all(
    servers.splice(0).map((s) => s.close({ force: true }).catch(() => {})),
  );
  for (const cleanup of cleanups.splice(0)) await cleanup();
  vi.unstubAllGlobals();
});

async function startServer(): Promise<{ server: OCPPServer; port: number }> {
  const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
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
    identity: "CP-AUDIT",
    protocols: ["ocpp1.6"],
    pingIntervalMs: 0,
    logging: false,
    ...options,
  });
  client.on("error", () => {});
  clients.push(client);
  return client;
}

describe("B1, N1: a buffered call that settled is never sent", () => {
  // The Heartbeat handler drops the socket, so the DataTransfer queued behind
  // it is buffered while the client reconnects.
  async function reconnectingServer() {
    const { server, port } = await startServer();
    const ran: string[] = [];
    server.on("client", (c) => {
      c.handle("ocpp1.6", "Heartbeat", () => {
        void c.close({ force: true });
        return new Promise(() => {});
      });
      c.handle("ocpp1.6", "DataTransfer", ({ params }) => {
        ran.push(params.messageId ?? "");
        return { status: "Accepted" };
      });
    });
    return { port, ran };
  }

  test("B1: a call that timed out while buffered is not sent on open", async () => {
    const { port, ran } = await reconnectingServer();
    const client = makeClient(port, {
      backoffMin: 300,
      backoffMax: 300,
      callTimeoutMs: 100,
    });
    await client.connect();
    const reopened = new Promise((r) => client.once("open", r));

    const a = client.call("ocpp1.6", "Heartbeat", {}).catch(() => {});
    const b = client.call("ocpp1.6", "DataTransfer", {
      vendorId: "x",
      messageId: "B",
    });
    await expect(b).rejects.toBeInstanceOf(TimeoutError);
    await a;
    await reopened;
    await sleep(200);

    expect(ran).toEqual([]);
  });

  test("B1: a buffered call still pending is sent on open and answered", async () => {
    const { port, ran } = await reconnectingServer();
    const client = makeClient(port, {
      backoffMin: 100,
      backoffMax: 100,
      callTimeoutMs: 3000,
    });
    await client.connect();

    const a = client.call("ocpp1.6", "Heartbeat", {}).catch(() => {});
    const b = client.call("ocpp1.6", "DataTransfer", {
      vendorId: "x",
      messageId: "B",
    });
    await a;

    await expect(b).resolves.toEqual({ status: "Accepted" });
    expect(ran).toEqual(["B"]);
  });

  test("N1: a call aborted while buffered is not sent on open", async () => {
    const { port, ran } = await reconnectingServer();
    const client = makeClient(port, {
      backoffMin: 300,
      backoffMax: 300,
      callTimeoutMs: 3000,
    });
    await client.connect();
    const reopened = new Promise((r) => client.once("open", r));

    const abort = new AbortController();
    const a = client.call("ocpp1.6", "Heartbeat", {}).catch(() => {});
    const b = client.call(
      "ocpp1.6",
      "DataTransfer",
      { vendorId: "x", messageId: "B" },
      { signal: abort.signal },
    );
    await a;
    await sleep(50);
    abort.abort(new Error("caller gave up"));
    await expect(b).rejects.toThrow("caller gave up");
    await reopened;
    await sleep(200);

    expect(ran).toEqual([]);
  });
});

describe("N2: a full outbound buffer", () => {
  test("rejects the call whose frame it dropped at once, not at its timeout", async () => {
    const { server, port } = await startServer();
    server.on("client", (c) => {
      c.handle("ocpp1.6", "Heartbeat", () => {
        void c.close({ force: true });
        return new Promise(() => {});
      });
    });
    const client = makeClient(port, {
      backoffMin: 2000,
      backoffMax: 2000,
      callTimeoutMs: 30_000,
    });
    await client.connect();

    const a = client.call("ocpp1.6", "Heartbeat", {}).catch(() => {});
    const b = client.call("ocpp1.6", "Heartbeat", {});
    await a;
    await sleep(50);
    // While reconnecting, raw frames push b's buffered frame out.
    for (let i = 0; i < 1000; i++) client.sendRaw(`[6,"raw-${i}","X",{}]`);

    await expect(b).rejects.toThrow("Outbound buffer full");
  });
});

describe("B2, B2b: one handler run per message ID", () => {
  test("B2: a third CALL with an ID still being handled is refused (server)", async () => {
    const { server, port } = await startServer();
    let runs = 0;
    server.on("client", (c) => {
      c.handle("ocpp1.6", "Heartbeat", async () => {
        runs++;
        await sleep(300);
        return { currentTime: new Date().toISOString() };
      });
    });
    const ws = new WebSocket(`ws://localhost:${port}/CP-B2`, ["ocpp1.6"]);
    cleanups.push(() => ws.terminate());
    const got: string[] = [];
    ws.on("message", (m) => got.push(m.toString()));
    await new Promise((r) => ws.once("open", r));

    for (let i = 0; i < 3; i++) {
      ws.send(JSON.stringify([2, "same", "Heartbeat", {}]));
      await sleep(30);
    }
    await sleep(500);

    expect(runs).toBe(1);
    expect(got.filter((m) => m.startsWith('[4,"same"'))).toHaveLength(2);
    expect(got.filter((m) => m.startsWith('[3,"same"'))).toHaveLength(1);
  });

  test("B2: the browser client refuses it too", async () => {
    const wss = new WebSocketServer({
      port: 0,
      handleProtocols: () => "ocpp1.6",
    });
    cleanups.push(
      () =>
        new Promise<void>((r) => {
          for (const c of wss.clients) c.terminate();
          wss.close(() => r());
        }),
    );
    await new Promise((r) => wss.once("listening", r));
    const got: string[] = [];
    wss.on("connection", async (sock) => {
      sock.on("message", (m) => got.push(m.toString()));
      for (let i = 0; i < 3; i++) {
        sock.send(JSON.stringify([2, "same", "Reset", { type: "Soft" }]));
        await sleep(30);
      }
    });

    // Node 20 has no global WebSocket (Node 22 added one); the browser client
    // needs it, so give it the ws class, as browser-client.test.ts does.
    vi.stubGlobal("WebSocket", WebSocket);
    const browser = new BrowserOCPPClient({
      endpoint: `ws://localhost:${(wss.address() as AddressInfo).port}`,
      identity: "CP-B2-BROWSER",
      protocols: ["ocpp1.6"],
      reconnect: false,
    });
    cleanups.push(() => browser.close({ force: true }).then(() => {}));
    let runs = 0;
    browser.handle("ocpp1.6", "Reset", async () => {
      runs++;
      await sleep(300);
      return { status: "Accepted" };
    });
    await browser.connect();
    await sleep(600);

    expect(runs).toBe(1);
    expect(got.filter((m) => m.startsWith('[4,"same"'))).toHaveLength(2);
    expect(got.filter((m) => m.startsWith('[3,"same"'))).toHaveLength(1);
  });
});

describe("B3, N3: giving up on reconnecting settles queued calls", () => {
  test("B3: an offline-queued call rejects once maxReconnects runs out", async () => {
    const { server, port } = await startServer();
    const client = makeClient(port, {
      maxReconnects: 2,
      backoffMin: 50,
      backoffMax: 100,
      offlineQueue: true,
    });
    await client.connect();
    const closed = new Promise<{ reason: string }>((r) =>
      client.once("close", r),
    );
    await server.close({ force: true });
    await sleep(20);

    const call = client.call("ocpp1.6", "Heartbeat", {});

    await expect(call).rejects.toThrow("Connection closed permanently");
    expect((await closed).reason).toBe("Max reconnection attempts exhausted");
  });
});

describe("B4: reconnect backoff across short-lived connections", () => {
  test("a CSMS that closes every connection at once exhausts maxReconnects", async () => {
    const { server, port } = await startServer();
    let opens = 0;
    server.on("client", (c) => {
      opens++;
      void c.close({ code: 1008, reason: "go away" });
    });
    const client = makeClient(port, {
      maxReconnects: 3,
      backoffMin: 50,
      backoffMax: 1000,
    });
    const delays: number[] = [];
    client.on("reconnect", (e) => delays.push(e.delay));
    const closed = new Promise<{ reason: string }>((r) =>
      client.once("close", r),
    );

    await client.connect();
    const outcome = await Promise.race([closed, sleep(3000).then(() => null)]);

    expect(outcome?.reason).toBe("go away");
    expect(opens).toBe(4);
    // Doubled after each failed attempt instead of restarting at backoffMin.
    expect(delays[2]).toBeGreaterThanOrEqual(200);
  });

  test("a connection that stayed up starts the next incident at attempt 1", async () => {
    const { server, port } = await startServer();
    const live: Array<{ close(): Promise<unknown> }> = [];
    server.on("client", (c) => {
      if (live.length === 0) void c.close({ code: 1001, reason: "restart" });
      live.push(c);
    });
    const client = makeClient(port, { backoffMin: 50, backoffMax: 1000 });
    const attempts: number[] = [];
    client.on("reconnect", (e) => attempts.push(e.attempt));

    vi.useFakeTimers({ toFake: ["Date"] });
    await client.connect();
    await vi.waitFor(() => expect(live).toHaveLength(2), { timeout: 2000 });
    // The client records when it opened in its own open handler, which under
    // load runs after the server has seen the connection.
    await vi.waitFor(() => expect(client.state).toBe(ConnectionState.OPEN), {
      timeout: 2000,
    });
    // The second connection has now been up for longer than an incident.
    vi.setSystemTime(Date.now() + 11_000);
    await live[1]?.close();
    await vi.waitFor(() => expect(live).toHaveLength(3), { timeout: 2000 });

    expect(attempts).toEqual([1, 1]);
  });
});

describe("C1: the client enforces its security profile", () => {
  const base = { identity: "CP-C1", protocols: ["ocpp1.6"] as const };

  test.each([
    [
      "profile 2 over ws://",
      {
        endpoint: "ws://csms",
        securityProfile: SecurityProfile.TLS_BASIC_AUTH,
        password: "secret",
      },
      "requires a wss:// endpoint",
    ],
    [
      "profile 3 over ws://",
      {
        endpoint: "ws://csms",
        securityProfile: SecurityProfile.TLS_CLIENT_CERT,
        tls: { cert: "c", key: "k" },
      },
      "requires a wss:// endpoint",
    ],
    [
      "profile 1 without a password",
      { endpoint: "ws://csms", securityProfile: SecurityProfile.BASIC_AUTH },
      "requires a password",
    ],
    [
      "profile 2 with an empty password",
      {
        endpoint: "wss://csms",
        securityProfile: SecurityProfile.TLS_BASIC_AUTH,
        password: "",
      },
      "requires a password",
    ],
    [
      "profile 3 without a client certificate",
      {
        endpoint: "wss://csms",
        securityProfile: SecurityProfile.TLS_CLIENT_CERT,
      },
      "requires tls.cert and tls.key",
    ],
  ] as const)("refuses %s", (_name, options, message) => {
    expect(() => new OCPPClient({ ...base, ...options })).toThrow(message);
  });

  test.each([
    ["profile 0 over ws://", { endpoint: "ws://csms" }],
    [
      "profile 1 over ws:// with a password",
      {
        endpoint: "ws://csms",
        securityProfile: SecurityProfile.BASIC_AUTH,
        password: "secret",
      },
    ],
    [
      "profile 2 over wss:// with a password",
      {
        endpoint: "wss://csms",
        securityProfile: SecurityProfile.TLS_BASIC_AUTH,
        password: Buffer.from("secret"),
      },
    ],
    [
      "profile 3 over wss:// with a certificate",
      {
        endpoint: "wss://csms",
        securityProfile: SecurityProfile.TLS_CLIENT_CERT,
        tls: { cert: "c", key: "k" },
      },
    ],
  ] as const)("accepts %s", (_name, options) => {
    expect(() => new OCPPClient({ ...base, ...options })).not.toThrow();
  });

  test("reconfigure() refuses a change that breaks the profile and keeps the old options", () => {
    const client = new OCPPClient({
      ...base,
      endpoint: "wss://csms",
      securityProfile: SecurityProfile.TLS_BASIC_AUTH,
      password: "secret",
    });

    expect(() => client.reconfigure({ endpoint: "ws://csms" })).toThrow(
      "requires a wss:// endpoint",
    );
    expect(client.endpoint).toBe("wss://csms");
  });
});

describe("X1: server shutdown with a half-open evicted connection", () => {
  test("close({ force: true }) does not wait out the evicted socket's closeTimeout", async () => {
    const { server, port } = await startServer();
    const registered = new Promise((r) => server.once("client", r));
    // A charger whose link died: it completed the upgrade and never answers.
    const dead = tcpConnect(port, "127.0.0.1");
    cleanups.push(() => void dead.destroy());
    dead.write(
      [
        "GET /CP-X1 HTTP/1.1",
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
    // The charger reconnects; the dead connection is evicted with a close
    // frame it will never answer.
    const fresh = new WebSocket(`ws://localhost:${port}/CP-X1`, ["ocpp1.6"]);
    cleanups.push(() => fresh.terminate());
    await new Promise((r) => fresh.once("open", r));

    const started = Date.now();
    await server.close({ force: true });

    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe("X2: two connections for one identity, auth settling out of order", () => {
  test("the newer connection stays up when the older one's auth finishes last", async () => {
    const { server, port } = await startServer();
    let arrivals = 0;
    // The first handshake's auth is slow (a busy database); the second,
    // opened later by the same charger, is fast.
    server.auth(async (ctx) => {
      const delayMs = arrivals++ === 0 ? 300 : 20;
      await sleep(delayMs);
      ctx.accept({ protocol: "ocpp1.6" });
    });
    const older = new WebSocket(`ws://localhost:${port}/CP-X2`, ["ocpp1.6"]);
    older.on("error", () => {});
    cleanups.push(() => older.terminate());
    await sleep(20);
    const newer = new WebSocket(`ws://localhost:${port}/CP-X2`, ["ocpp1.6"]);
    newer.on("error", () => {});
    cleanups.push(() => newer.terminate());
    const olderRefused = new Promise<number>((resolve) =>
      older.once("unexpected-response", (_req, res) =>
        resolve(res.statusCode ?? 0),
      ),
    );

    expect(await olderRefused).toBe(409);
    expect(newer.readyState).toBe(WebSocket.OPEN);
  });
});
