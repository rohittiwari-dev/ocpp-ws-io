import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { once } from "node:events";
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { createServer } from "node:http";
import { createRequire, syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { gunzipSync, gzipSync } from "node:zlib";
import { Hono } from "hono";
import { InMemoryAdapter, OCPPClient, OCPPServer } from "ocpp-ws-io";
import { replayBufferPlugin } from "ocpp-ws-io/plugins";
import { OCPPProtocolProxy, OcppWsIoAdapter, presets } from "ocpp-ws-io/proxy";
import { SmartChargingEngine } from "ocpp-ws-io/smart-charge";
import {
  CompressedMemoryStore,
  createAuthLayer,
  createBoard,
  expressAdapter,
  fileSnapshot,
} from "../dist/index.js";

const waitFor = async (predicate) => {
  for (let i = 0; i < 100; i++) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  throw new Error("Condition did not become true");
};
const jsonRequest = (board, path, body, cookie) =>
  board.app.request(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });
async function pair(t, protocol = "ocpp1.6", options = {}) {
  const board = createBoard({ auth: { mode: "none" }, ...options });
  const server = new OCPPServer({
    protocols: [protocol],
    logging: false,
    pingIntervalMs: 0,
  });
  server.plugin(board.plugin);
  const http = await server.listen(0);
  const endpoint = `ws://127.0.0.1:${http.address().port}`;
  const client = new OCPPClient({
    endpoint,
    identity: "CP-BOARD",
    protocols: [protocol],
    reconnect: false,
    logging: false,
  });
  t.after(async () => {
    await client.close({ force: true }).catch(() => {});
    await server.close({ force: true });
    board.cleanup();
  });
  await client.connect();
  await waitFor(() => server.getLocalClient("CP-BOARD"));
  await board.plugin.flush();
  return {
    board,
    server,
    client,
    endpoint,
    connection: server.getLocalClient("CP-BOARD"),
  };
}

test("package supports both ESM and CJS entry points", async () => {
  const esm = await import("ocpp-ws-board");
  const cjs = createRequire(import.meta.url)("ocpp-ws-board");
  assert.equal(typeof esm.createBoard, "function");
  assert.equal(typeof cjs.createBoard, "function");
});

for (const protocol of ["ocpp1.6", "ocpp2.0.1", "ocpp2.1"])
  test(`real core traffic, commands, and disconnect: ${protocol}`, async (t) => {
    const { board, client, connection } = await pair(t, protocol);
    connection.handle("Heartbeat", () => ({
      currentTime: new Date().toISOString(),
    }));
    client.handle("TriggerMessage", () => ({ status: "Accepted" }));
    await client.call("Heartbeat", {});
    await board.plugin.flush();
    const messages = await board.store.getMessages();
    assert.ok(
      messages.some(
        (message) => message.type === "CALL" && message.direction === "IN",
      ),
    );
    assert.ok(
      messages.some(
        (message) =>
          message.type === "CALLRESULT" && message.direction === "OUT",
      ),
    );
    assert.ok(messages.every((message) => message.protocol === protocol));
    const response = await jsonRequest(board, "/api/commands", {
      identity: "CP-BOARD",
      protocol,
      method: "TriggerMessage",
      params: { requestedMessage: "Heartbeat" },
      timeoutMs: 1000,
    });
    assert.equal(response.status, 200);
    const command = await response.json();
    assert.equal(command.status, "succeeded");
    assert.equal(command.result.status, "Accepted");
    assert.equal(
      (await (await board.app.request("/api/commands")).json()).length,
      1,
    );
    assert.equal(
      (await jsonRequest(board, "/api/connections/CP-BOARD/disconnect", {}))
        .status,
      200,
    );
    assert.equal(
      (await board.store.getConnection("CP-BOARD")).status,
      "offline",
    );
  });

test("real CALLERROR retains error description and details", async (t) => {
  const { board, client } = await pair(t);
  await assert.rejects(client.call("VendorMissing", {}));
  await board.plugin.flush();
  const message = (await board.store.getMessages()).find(
    (entry) => entry.type === "CALLERROR",
  );
  assert.ok(message.payload.errorCode);
  assert.equal(typeof message.payload.errorDescription, "string");
  assert.equal(typeof message.payload.errorDetails, "object");
});

test("public hook argument compatibility and OCPP 2.1 frame classification", async (t) => {
  const { board, connection } = await pair(t, "ocpp2.1");
  await board.plugin.onError(connection, new Error("socket issue"));
  await board.plugin.onBadMessage(
    connection,
    "bad-json",
    new Error("bad frame"),
  );
  await board.plugin.onValidationFailure(
    connection,
    {},
    new Error("invalid schema"),
  );
  await board.plugin.onHandlerError(
    connection,
    "Heartbeat",
    new Error("handler failed"),
  );
  await board.plugin.onBackpressure(connection, 2048);
  await board.plugin.onTLSUpdate({});
  for (const kind of [5, 6])
    await board.plugin.onMessage(connection, {
      direction: "IN",
      message:
        kind === 5
          ? [5, "r1", "GenericError", "Invalid response", { reason: "test" }]
          : [6, "s1", "NotifyPeriodicEventStream", {}],
      ctx: {
        type: "incoming_call",
        timestamp: new Date().toISOString(),
        messageId: "id",
        method: "NotifyPeriodicEventStream",
        params: {},
      },
    });
  const errors = await board.store.getErrors();
  assert.deepEqual(
    errors.map((error) => error.message),
    ["handler failed", "invalid schema", "bad frame", "socket issue"],
  );
  assert.ok(errors.every((error) => error.identity === "CP-BOARD"));
  assert.equal(
    (await board.store.getSystemEvents()).find(
      (event) => event.type === "BACKPRESSURE",
    ).details.bufferedAmount,
    2048,
  );
  assert.ok(
    (await board.store.getMessages()).some(
      (message) => message.type === "SEND",
    ),
  );
  assert.ok(
    (await board.store.getMessages()).some(
      (message) => message.type === "CALLRESULTERROR",
    ),
  );
});

test("late disconnect of evicted socket does not overwrite replacement", async (t) => {
  const { board, connection, server, endpoint } = await pair(t);
  const replacement = new OCPPClient({
    endpoint,
    identity: "CP-BOARD",
    protocols: ["ocpp1.6"],
    reconnect: false,
    logging: false,
  });
  t.after(() => replacement.close({ force: true }).catch(() => {}));
  await replacement.connect();
  await waitFor(() => server.getLocalClient("CP-BOARD") !== connection);
  board.plugin.onDisconnect(connection, 1000, "old connection");
  await board.plugin.flush();
  assert.equal((await board.store.getConnection("CP-BOARD")).status, "online");
});

test("commands validate input, protocol, offline stations and read-only mode", async (t) => {
  const { board } = await pair(t);
  const good = {
    identity: "CP-BOARD",
    protocol: "ocpp1.6",
    method: "TriggerMessage",
    params: {},
    timeoutMs: 1000,
  };
  for (const body of [
    null,
    {},
    { ...good, params: [] },
    { ...good, timeoutMs: -1 },
    { ...good, method: "bad action" },
  ])
    assert.equal((await jsonRequest(board, "/api/commands", body)).status, 400);
  assert.equal(
    (
      await jsonRequest(board, "/api/commands", {
        ...good,
        protocol: "ocpp2.1",
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await jsonRequest(board, "/api/commands", {
        ...good,
        identity: "OFFLINE",
      })
    ).status,
    409,
  );
  const readonly = createBoard({
    auth: { mode: "none" },
    commandsEnabled: false,
  });
  t.after(readonly.cleanup);
  assert.equal(
    (await jsonRequest(readonly, "/api/commands", good)).status,
    403,
  );
  assert.equal(
    (await jsonRequest(board, "/api/connections/OFFLINE/reconnect", {})).status,
    409,
  );
});

test("failed RPC is a recorded failure, not reported as success", async (t) => {
  const { board } = await pair(t);
  const response = await jsonRequest(board, "/api/commands", {
    identity: "CP-BOARD",
    protocol: "ocpp1.6",
    method: "NotImplementedByStation",
    params: {},
    timeoutMs: 1000,
  });
  const command = await response.json();
  assert.equal(command.status, "failed");
  assert.ok(command.error);
});

test("auth is isolated per board, protects reads and writes, and rejects cross-origin mutation", async (t) => {
  const first = createBoard({ auth: { mode: "token", token: "first-secret" } });
  const second = createBoard({
    auth: { mode: "token", token: "second-secret" },
  });
  t.after(() => {
    first.cleanup();
    second.cleanup();
  });
  assert.equal((await first.app.request("/api/connections")).status, 401);
  assert.equal((await jsonRequest(first, "/api/commands", {})).status, 401);
  assert.equal(
    (await jsonRequest(first, "/api/auth/login", { token: "wrong" })).status,
    401,
  );
  const login = await jsonRequest(first, "/api/auth/login", {
    token: "first-secret",
  });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  assert.equal(
    (await first.app.request("/api/connections", { headers: { cookie } }))
      .status,
    200,
  );
  assert.equal(
    (await second.app.request("/api/connections", { headers: { cookie } }))
      .status,
    401,
  );
  assert.equal(
    (
      await first.app.request("/api/auth/logout", {
        method: "POST",
        headers: { origin: "https://other.example", cookie },
      })
    ).status,
    403,
  );
  await jsonRequest(first, "/api/auth/logout", {}, cookie);
  assert.equal(
    (await first.app.request("/api/connections", { headers: { cookie } }))
      .status,
    401,
  );
});

test("expired authentication sessions are rejected", () => {
  const auth = createAuthLayer({ mode: "token", token: "x", sessionTtlMs: -1 });
  assert.equal(auth.getSession(auth.createSession({ name: "test" })), null);
});

test("SSE cancels subscriptions immediately", async (t) => {
  const board = createBoard({ auth: { mode: "none" } });
  t.after(board.cleanup);
  const response = await board.app.request("/api/messages/stream");
  const reader = response.body.getReader();
  await reader.read();
  assert.equal(board.messageBroker.clientCount, 1);
  await reader.cancel();
  assert.equal(board.messageBroker.clientCount, 0);
});

test("prefix-aware HTML, nested routes, assets and API fallbacks", async (t) => {
  const board = createBoard({ basePath: "/ops/board", auth: { mode: "none" } });
  t.after(board.cleanup);
  const app = new Hono();
  app.route("/ops/board", board.app);
  const response = await app.request("/ops/board/connection/view/CP-1");
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.match(html, /<base href="\/ops\/board\/">/);
  const asset = html.match(/src="([^"]+\.js)"/)[1];
  assert.equal(
    (await app.request(`/ops/board/${asset.replace(/^\.\//, "")}`)).status,
    200,
  );
  assert.equal((await app.request("/ops/board/api/not-found")).status, 404);
  assert.equal((await app.request("/ops/board/missing.js")).status, 404);
});

test("the favicon, app icons and manifest are linked relatively and served under the mount path", async (t) => {
  const board = createBoard({ basePath: "/ops/board", auth: { mode: "none" } });
  t.after(board.cleanup);
  const app = new Hono();
  app.route("/ops/board", board.app);
  const html = await (await app.request("/ops/board/connections")).text();
  const links = [
    ...html.matchAll(
      /<link rel="(icon|apple-touch-icon|manifest)"[^>]*href="([^"]+)"/g,
    ),
  ].map(([, rel, href]) => `${rel} ${href}`);
  assert.deepEqual(links, [
    "icon ./favicon.svg",
    "icon ./favicon-32.png",
    "apple-touch-icon ./apple-touch-icon.png",
    "manifest ./manifest.webmanifest",
  ]);
  const types = {};
  for (const file of [
    "favicon.svg",
    "favicon-32.png",
    "apple-touch-icon.png",
    "icon-192.png",
    "icon-512.png",
    "manifest.webmanifest",
  ]) {
    const response = await app.request(`/ops/board/${file}`);
    assert.equal(response.status, 200, file);
    types[file] = response.headers.get("content-type");
  }
  assert.equal(types["manifest.webmanifest"], "application/manifest+json");
  assert.equal(types["icon-512.png"], "image/png");
  const manifest = await (
    await app.request("/ops/board/manifest.webmanifest")
  ).json();
  assert.equal(
    manifest.start_url,
    "./",
    "the installed app opens the board, not the host's root",
  );
  assert.equal(
    (await app.request("/ops/board/missing.webmanifest")).status,
    404,
  );
});

test("Express-compatible adapter accepts POST bodies and cancels SSE", async (t) => {
  const adapter = expressAdapter({ auth: { mode: "token", token: "test" } });
  const http = createServer(adapter.handler);
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  t.after(async () => {
    adapter.cleanup();
    http.closeAllConnections();
    await new Promise((resolve) => http.close(resolve));
  });
  const base = `http://127.0.0.1:${http.address().port}`;
  const login = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: "test" }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const response = await fetch(`${base}/api/messages/stream`, {
    headers: { cookie },
  });
  const reader = response.body.getReader();
  await reader.read();
  await reader.cancel();
  await waitFor(() => adapter.messageBroker.clientCount === 0);
});

// N3: on a plain node:http server the handler gets the URL with basePath, and
// it answered every API call with the UI's HTML.
test("Express adapter serves its API under basePath, mounted or not", async (t) => {
  const listen = async (handler) => {
    const http = createServer(handler);
    http.listen(0, "127.0.0.1");
    await once(http, "listening");
    t.after(async () => {
      http.closeAllConnections();
      await new Promise((resolve) => http.close(resolve));
    });
    return `http://127.0.0.1:${http.address().port}`;
  };
  // What Express does for app.use(basePath, handler).
  const mountedAt = (basePath, handler) => (req, res) => {
    req.baseUrl = basePath;
    req.url = req.url.slice(basePath.length) || "/";
    return handler(req, res);
  };
  const login = (url) =>
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: "test" }),
    });

  const board = expressAdapter({
    basePath: "/board",
    auth: { mode: "token", token: "test" },
  });
  // "/api" as basePath: Express leaves "/api/auth/login", which keeps its "/api".
  const api = expressAdapter({
    basePath: "/api",
    auth: { mode: "token", token: "test" },
  });
  // Express removes "/ops" for app.use("/ops", router); the rest is left.
  const nested = expressAdapter({
    basePath: "/ops/board",
    auth: { mode: "token", token: "test" },
  });
  t.after(() => {
    board.cleanup();
    api.cleanup();
    nested.cleanup();
  });
  const plain = await listen(board.handler);
  const mounted = await listen(mountedAt("/board", board.handler));
  const apiMounted = await listen(mountedAt("/api", api.handler));
  const nestedMounted = await listen(mountedAt("/ops", nested.handler));

  for (const base of [plain, mounted]) {
    const overview = await fetch(`${base}/board/api/overview`);
    assert.equal(overview.status, 401, base);
    assert.match(overview.headers.get("content-type"), /json/);
    assert.equal((await login(`${base}/board/api/auth/login`)).status, 200);
    const page = await fetch(`${base}/board/?tab=messages`);
    assert.match(page.headers.get("content-type") ?? "", /html|text/);
  }
  assert.equal((await login(`${apiMounted}/api/api/auth/login`)).status, 200);
  assert.equal(
    (await login(`${nestedMounted}/ops/board/api/auth/login`)).status,
    200,
  );
});

test("smart-charge binding observes initial sessions, updates, allocations and cleanup", async (t) => {
  const board = createBoard({ auth: { mode: "none" } });
  t.after(board.cleanup);
  const engine = new SmartChargingEngine({
    siteId: "test",
    maxGridPowerKw: 20,
    algorithm: "EQUAL_SHARE",
    dispatcher: async () => {},
  });
  engine.addSession({ transactionId: 1, clientId: "CP-1", connectorId: 1 });
  const detach = board.connectSmartCharge(engine);
  assert.equal(board.store.smartChargeSessions.size, 1);
  engine.optimize();
  assert.ok(board.store.smartChargeSessions.get("1").allocatedKw > 0);
  engine.removeSession(1);
  assert.equal(board.store.smartChargeSessions.size, 0);
  detach();
  assert.equal(board.store.smartChargeConnected, false);
  assert.equal(engine.listenerCount("optimized"), 0);
});

test("proxy middleware and error binding record events without modifying frames", async (t) => {
  const board = createBoard({ auth: { mode: "none" } });
  t.after(board.cleanup);
  const proxy = new OCPPProtocolProxy({
    upstreamEndpoint: "ws://localhost:9999",
    upstreamProtocol: "ocpp2.0.1",
  });
  const detach = board.connectProxy(proxy);
  const message = { type: 2, messageId: "1", action: "Heartbeat", payload: {} };
  const context = {
    identity: "CP-PROXY",
    sourceProtocol: "ocpp1.6",
    targetProtocol: "ocpp2.0.1",
  };
  assert.equal(
    await board.proxyMiddleware(message, context, "upstream", "pre"),
    undefined,
  );
  await board.proxyMiddleware(message, context, "upstream", "post");
  proxy.emit("translationError", new Error("mapping failed"), message, context);
  await waitFor(async () => (await board.store.getProxyEvents()).length === 2);
  assert.equal((await board.store.getProxyEvents())[0].error, "mapping failed");
  detach();
  assert.equal(proxy.listenerCount("translationError"), 0);
});

test("asynchronous storage preserves connection/message/disconnect order", async (t) => {
  class DelayedStore extends CompressedMemoryStore {
    async addConnection(connection) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      await super.addConnection(connection);
    }
  }
  const { board, client } = await pair(t, "ocpp1.6", {
    store: new DelayedStore(),
  });
  await client.close({ force: true });
  await board.plugin.flush();
  assert.equal((await board.store.getConnection("CP-BOARD")).status, "offline");
});

test("telemetry error ratio counts frames once and history does not grow on every read", async () => {
  const store = new CompressedMemoryStore();
  await store.addMessage({
    id: "1",
    identity: "CP",
    direction: "IN",
    type: "CALLERROR",
    method: "Test",
    messageId: "1",
    timestamp: new Date().toISOString(),
    protocol: "ocpp1.6",
    source: "ocpp-ws-io",
  });
  await store.addError({
    id: "2",
    identity: "CP",
    category: "PROTOCOL_ERROR",
    message: "error",
    timestamp: new Date().toISOString(),
  });
  assert.equal((await store.getTelemetry()).errorRate, 100);
  await store.getTelemetry();
  assert.equal((await store.getTelemetryHistory()).length, 1);
});

test("store options can be passed as ring buffer bounds in BoardOptions", async () => {
  const board = createBoard({
    auth: { mode: "none" },
    store: {
      maxMessages: 2,
      maxProxyEvents: 5,
      maxSmartChargeHistory: 3,
    },
  });

  for (let i = 1; i <= 5; i++) {
    await board.store.addMessage({
      id: String(i),
      identity: "CP-1",
      direction: "IN",
      type: "CALL",
      method: "Heartbeat",
      messageId: String(i),
      timestamp: new Date().toISOString(),
      protocol: "ocpp1.6",
      source: "ocpp-ws-io",
    });
  }

  const messages = await board.store.getMessages();
  assert.equal(messages.length, 2, "ring buffer bounds maxMessages to 2");
  assert.equal(messages[0].id, "5");
  assert.equal(messages[1].id, "4");
  board.cleanup();
});

test("messages and security events export as CSV and NDJSON with filters (P2)", async (t) => {
  const board = createBoard({ auth: { mode: "none" } });
  t.after(() => board.cleanup());
  const message = (id, identity, payload) => ({
    id,
    identity,
    direction: "IN",
    type: "CALL",
    method: "DataTransfer",
    messageId: id,
    payload,
    timestamp: "2026-12-16T10:00:00.000Z",
    protocol: "ocpp1.6",
    source: "ocpp-ws-io",
  });
  await board.store.addMessage(message("1", "CP-1", { data: 'a,"b"' }));
  await board.store.addMessage(message("2", "=HYPERLINK(1)", { data: "x" }));
  await board.store.addSecurityEvent({
    id: "s1",
    category: "AUTH_FAILED",
    identity: "CP-1",
    message: "Bad password",
    severity: "high",
    timestamp: "2026-12-16T10:00:00.000Z",
  });

  const csv = await board.app.request("/api/messages/export?format=csv");
  assert.equal(csv.status, 200);
  assert.equal(csv.headers.get("content-type"), "text/csv; charset=utf-8");
  assert.match(
    csv.headers.get("content-disposition"),
    /^attachment; filename="messages-\d{4}-\d{2}-\d{2}\.csv"$/,
  );
  const text = await csv.text();
  const lines = text.replace(/^\uFEFF/, "").split("\r\n");
  assert.equal(
    lines[0],
    "timestamp,identity,direction,type,action,messageId,protocol,latencyMs,source,params,payload",
  );
  assert.ok(
    lines.some((line) => line.includes('"{""data"":""a,\\""b\\""""}"')),
    "a payload with commas and quotes is quoted, quotes doubled",
  );
  assert.ok(
    lines.some((line) => line.includes(",'=HYPERLINK(1),")),
    "an identity a spreadsheet would run as a formula is defused",
  );

  const ndjson = await board.app.request(
    "/api/messages/export?format=ndjson&identity=CP-1",
  );
  assert.equal(ndjson.headers.get("content-type"), "application/x-ndjson");
  const rows = (await ndjson.text())
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.deepEqual(
    rows.map((row) => row.identity),
    ["CP-1"],
    "the identity filter applies",
  );

  const events = await board.app.request(
    "/api/security-events/export?format=csv&category=AUTH_FAILED",
  );
  assert.match(
    (await events.text()).replace(/^\uFEFF/, ""),
    /^timestamp,identity,category,severity,message,details\r\n2026-12-16T10:00:00.000Z,CP-1,AUTH_FAILED,high,Bad password,\r\n$/,
  );

  assert.equal(
    (await board.app.request("/api/messages/export?format=xml")).status,
    400,
  );

  const locked = createBoard({ auth: { mode: "token", token: "secret" } });
  t.after(() => locked.cleanup());
  assert.equal(
    (await locked.app.request("/api/messages/export?format=csv")).status,
    401,
    "exports need the same login as every other read",
  );
});

test("adapter health reports the cluster adapter's counters, samples and warnings (P3)", async (t) => {
  const board = createBoard({ auth: { mode: "none" } });
  const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
  t.after(async () => {
    board.cleanup();
    await server.close({ force: true }).catch(() => {});
  });
  server.plugin(board.plugin);

  assert.deepEqual(
    await (await board.app.request("/api/adapter-health")).json(),
    { available: false, latest: null, samples: [], warnings: [] },
    "without an adapter there is nothing to report and nothing invented",
  );

  const metrics = {
    pendingMessages: 4,
    activeStreams: 2,
    streamDetails: { "ocpp:node:a": 4, "ocpp:node:b": -1 },
    pollErrors: 2,
    lastPollError: "ECONNRESET",
    streamOverruns: 1,
  };
  await server.setAdapter({
    publish: async () => {},
    subscribe: async () => {},
    unsubscribe: async () => {},
    disconnect: async () => {},
    metrics: async () => metrics,
  });

  const report = await (await board.app.request("/api/adapter-health")).json();
  assert.equal(report.available, true);
  assert.deepEqual(report.latest, metrics);
  assert.equal(report.samples.length, 1);
  assert.deepEqual(
    {
      pendingMessages: report.samples[0].pendingMessages,
      pollErrors: report.samples[0].pollErrors,
      streamOverruns: report.samples[0].streamOverruns,
    },
    { pendingMessages: 4, pollErrors: 2, streamOverruns: 1 },
  );
  assert.deepEqual(
    report.warnings.map((warning) => warning.kind),
    ["pollErrors", "streamOverruns", "lastPollError", "streamLength"],
  );
  assert.match(report.warnings[0].message, /^2 stream read failures/);
  assert.match(report.warnings[2].message, /ECONNRESET/);

  metrics.pollErrors = 0;
  metrics.streamOverruns = 0;
  delete metrics.lastPollError;
  metrics.streamDetails = { "ocpp:node:a": 0 };
  const again = await (await board.app.request("/api/adapter-health")).json();
  assert.equal(
    again.samples.length,
    1,
    "a report inside the 10-second interval reuses the last sample",
  );
});

test("the Command Center checks params against the OCA schema and offers the required fields (P5)", async (t) => {
  const board = createBoard({ auth: { mode: "token", token: "secret" } });
  t.after(board.cleanup);
  const login = await jsonRequest(board, "/api/auth/login", {
    token: "secret",
  });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const validate = async (body) =>
    (await jsonRequest(board, "/api/commands/validate", body, cookie)).json();
  const template = async (protocol, method) =>
    (
      await board.app.request(
        `/api/commands/template?protocol=${protocol}&method=${method}`,
        {
          headers: { cookie },
        },
      )
    ).json();

  assert.deepEqual(
    await validate({
      protocol: "ocpp1.6",
      method: "Reset",
      params: { type: "Now" },
    }),
    {
      known: true,
      issues: [
        {
          path: "/type",
          keyword: "enum",
          message: 'must be one of "Hard", "Soft"',
          errorCode: "PropertyConstraintViolation",
        },
      ],
    },
  );
  assert.deepEqual(
    await validate({
      protocol: "ocpp1.6",
      method: "Reset",
      params: { type: "Soft" },
    }),
    {
      known: true,
      issues: [],
    },
  );
  assert.deepEqual(
    (
      await validate({
        protocol: "ocpp2.0.1",
        method: "SetChargingProfile",
        params: {},
      })
    ).issues.map((issue) => issue.path),
    ["/evseId", "/chargingProfile"],
    "a missing required field is named by its own path",
  );
  assert.deepEqual(
    await validate({ protocol: "ocpp1.6", method: "VendorThing", params: {} }),
    { known: false, issues: [] },
  );
  assert.deepEqual(
    await validate({ protocol: "vendor-proto", method: "Reset", params: {} }),
    { known: false, issues: [] },
  );

  assert.deepEqual(await template("ocpp1.6", "Reset"), {
    known: true,
    template: { type: "Hard" },
  });
  const start = await template("ocpp2.0.1", "RequestStartTransaction");
  assert.deepEqual(
    start.template,
    { remoteStartId: 0, idToken: { idToken: "", type: "Central" } },
    "a $ref to IdTokenType is followed",
  );
  // Every request schema the library ships, read from its source in this
  // repository: each template passes the schema it was built from.
  const schemas = new URL(
    "../../ocpp-ws-io/src/core/validation/schemas/",
    import.meta.url,
  );
  const actions = [
    ["ocpp1_6.json", "ocpp1.6"],
    ["ocpp2_0_1.json", "ocpp2.0.1"],
    ["ocpp2_1.json", "ocpp2.1"],
  ].flatMap(([file, protocol]) =>
    JSON.parse(readFileSync(new URL(file, schemas), "utf8")).flatMap(
      (schema) => {
        const method = /^urn:(.+?)(?:\.req|Request)$/.exec(schema.$id)?.[1];
        return method ? [[protocol, method]] : [];
      },
    ),
  );
  assert.ok(actions.length > 150, `found ${actions.length} request schemas`);
  for (const [protocol, method] of actions) {
    const { known, template: params } = await template(protocol, method);
    assert.equal(known, true, `${protocol} ${method} has a template`);
    assert.deepEqual(
      (await validate({ protocol, method, params })).issues,
      [],
      `the ${protocol} ${method} template passes its own schema`,
    );
  }
  assert.deepEqual(await template("ocpp1.6", "VendorThing"), {
    known: false,
    template: {},
  });

  assert.equal(
    (await jsonRequest(board, "/api/commands/validate", {})).status,
    401,
  );
  assert.equal(
    (
      await jsonRequest(
        board,
        "/api/commands/validate",
        { method: "Reset" },
        cookie,
      )
    ).status,
    400,
  );
});

test("proxy sessions pair each 1.6 transaction id with its 2.x id, last seqNo and errors, from real proxy traffic (P7)", async (t) => {
  const board = createBoard({ auth: { mode: "none" } });
  const received = [];
  const csms = new OCPPServer({
    protocols: ["ocpp2.1"],
    logging: false,
    pingIntervalMs: 0,
  });
  csms.on("client", (client) => {
    client.handle("TransactionEvent", ({ params }) => {
      received.push(params);
      return { idTokenInfo: { status: "Accepted" } };
    });
  });
  const csmsHttp = await csms.listen(0);
  const proxy = new OCPPProtocolProxy({
    upstreamEndpoint: `ws://127.0.0.1:${csmsHttp.address().port}`,
    upstreamProtocol: "ocpp2.1",
    middlewares: [board.proxyMiddleware],
  });
  proxy.translate(presets.ocpp16_to_ocpp21);
  const detach = board.connectProxy(proxy);
  const adapter = new OcppWsIoAdapter({ port: 0, protocols: ["ocpp1.6"] });
  await proxy.listenOnAdapter(adapter);
  const charger = new OCPPClient({
    identity: "CP-PROXY-16",
    endpoint: `ws://127.0.0.1:${adapter.httpServer.address().port}`,
    protocols: ["ocpp1.6"],
    reconnect: false,
    logging: false,
  });
  t.after(async () => {
    await charger.close({ force: true }).catch(() => {});
    detach();
    await proxy.close();
    await csms.close({ force: true });
    board.cleanup();
  });
  await charger.connect();
  const sessions = async () =>
    (await (await board.app.request("/api/proxy")).json()).sessions;

  const started = await charger.call("StartTransaction", {
    connectorId: 1,
    idTag: "TAG-1",
    meterStart: 1000,
    timestamp: new Date().toISOString(),
  });
  assert.equal(typeof started.transactionId, "number");
  const uuid = received[0].transactionInfo.transactionId;
  const [afterStart] = await sessions();
  assert.deepEqual(
    {
      identity: afterStart.identity,
      sourceProtocol: afterStart.sourceProtocol,
      targetProtocol: afterStart.targetProtocol,
      transactions: afterStart.transactions.map(
        ({ updatedAt, ...rest }) => rest,
      ),
    },
    {
      identity: "CP-PROXY-16",
      sourceProtocol: "ocpp1.6",
      targetProtocol: "ocpp2.1",
      transactions: [
        {
          transactionId: uuid,
          legacyId: started.transactionId,
          lastSeqNo: 0,
          eventType: "Started",
        },
      ],
    },
    "the 1.6 id comes from the StartTransaction answer, the 2.x id from the TransactionEvent the CSMS got",
  );

  await charger.call("MeterValues", {
    connectorId: 1,
    transactionId: started.transactionId,
    meterValue: [
      {
        timestamp: new Date().toISOString(),
        sampledValue: [{ value: "1500" }],
      },
    ],
  });
  await charger.call("StopTransaction", {
    transactionId: started.transactionId,
    meterStop: 2000,
    timestamp: new Date().toISOString(),
    reason: "Local",
  });
  assert.deepEqual(
    received.map((event) => [
      event.eventType,
      event.seqNo,
      event.transactionInfo.transactionId,
    ]),
    [
      ["Started", 0, uuid],
      ["Updated", 1, uuid],
      ["Ended", 2, uuid],
    ],
  );
  const [afterStop] = await sessions();
  assert.deepEqual(
    afterStop.transactions.map(({ updatedAt, ...rest }) => rest),
    [
      {
        transactionId: uuid,
        legacyId: started.transactionId,
        lastSeqNo: 2,
        eventType: "Ended",
      },
    ],
  );
  assert.equal(afterStop.errors, 0);
  assert.ok(
    afterStop.translations >= 6,
    "each call and its answer are recorded",
  );

  proxy.emit(
    "translationError",
    new Error("no mapper for ocpp1.6:Mystery"),
    { type: 2, messageId: "x", action: "Mystery", payload: {} },
    {
      identity: "CP-PROXY-16",
      sourceProtocol: "ocpp1.6",
      targetProtocol: "ocpp2.1",
    },
  );
  await waitFor(async () => (await sessions())[0].errors === 1);
  const [withError] = await sessions();
  assert.deepEqual(
    withError.recentErrors.map((item) => item.error),
    ["no mapper for ocpp1.6:Mystery"],
  );
});

test("roles: a viewer reads everything and changes nothing; validate without a role keeps full access (P6)", async () => {
  const board = createBoard({
    auth: {
      mode: "custom",
      validate: ({ username }) =>
        ({
          viewer: { name: "Viewer", role: "viewer" },
          operator: { name: "Operator", role: "operator" },
          legacy: { name: "Legacy" },
          typo: { name: "Typo", role: "admin" },
        })[username] ?? false,
    },
  });
  const signIn = async (username) => {
    const response = await jsonRequest(board, "/api/auth/login", { username });
    assert.equal(response.status, 200, `${username} signs in`);
    return {
      cookie: response.headers.get("set-cookie").split(";")[0],
      user: (await response.json()).user,
    };
  };
  const viewer = await signIn("viewer");
  const operator = await signIn("operator");
  const legacy = await signIn("legacy");
  const typo = await signIn("typo");
  assert.deepEqual(
    [viewer.user, operator.user, legacy.user, typo.user].map(
      (user) => user.role,
    ),
    ["viewer", "operator", "operator", "viewer"],
    "no role means operator; an unexpected role means viewer",
  );
  const session = await (
    await board.app.request("/api/auth/session", {
      headers: { cookie: viewer.cookie },
    })
  ).json();
  assert.deepEqual(session.user, { name: "Viewer", role: "viewer" });

  const call = (cookie, method, path, body) =>
    board.app.request(path, {
      method,
      headers: { cookie, "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  for (const path of [
    "/api/overview",
    "/api/connections",
    "/api/messages",
    "/api/messages/export?format=csv",
    "/api/commands",
    "/api/server",
  ])
    assert.equal(
      (await call(viewer.cookie, "GET", path)).status,
      200,
      `viewer reads ${path}`,
    );
  const validate = await call(viewer.cookie, "POST", "/api/commands/validate", {
    method: "Heartbeat",
    protocol: "ocpp1.6",
    params: {},
  });
  assert.equal(
    validate.status,
    200,
    "checking a payload changes nothing, so a viewer may",
  );

  // Every route that is not a read must refuse a viewer, including routes added later.
  const readOnlyWrites = new Set([
    "/api/auth/login",
    "/api/auth/logout",
    "/api/commands/validate",
  ]);
  const writes = board.app.routes.filter(
    (route) =>
      ["POST", "PUT", "PATCH", "DELETE"].includes(route.method) &&
      !readOnlyWrites.has(route.path),
  );
  const seen = new Set(writes.map((route) => `${route.method} ${route.path}`));
  for (const expected of [
    "POST /api/connections/:identity/disconnect",
    "POST /api/connections/:identity/reconnect",
    "POST /api/connections/:identity/purge",
    "DELETE /api/connections/:identity",
    "POST /api/commands",
  ])
    assert.ok(seen.has(expected), `${expected} is a guarded route`);
  for (const route of writes) {
    const path = route.path.replace(":identity", "CP-1");
    const body = {
      identity: "CP-1",
      method: "Reset",
      params: { type: "Soft" },
    };
    const refused = await call(viewer.cookie, route.method, path, body);
    assert.equal(
      refused.status,
      403,
      `viewer refused on ${route.method} ${route.path}`,
    );
    assert.deepEqual(await refused.json(), {
      error: "Viewers can only read. Sign in as an operator to do this.",
    });
    assert.equal(
      (await call(typo.cookie, route.method, path, body)).status,
      403,
    );
    for (const allowed of [operator, legacy])
      assert.notEqual(
        (await call(allowed.cookie, route.method, path, body)).status,
        403,
        `operator passes the guard on ${route.method} ${route.path}`,
      );
  }

  const open = createBoard({ auth: { mode: "none" } });
  assert.deepEqual(
    (await (await open.app.request("/api/auth/session")).json()).user,
    {
      name: "Local operator",
      role: "operator",
    },
  );
});

test("meters: connectors, power, sessions and energy per hour from a charger's stored messages (P12)", async (t) => {
  const board = createBoard({ auth: { mode: "none" } });
  t.after(board.cleanup);
  const T0 = Date.now() - 70 * 60_000;
  const at = (minutes) => new Date(T0 + minutes * 60_000).toISOString();
  let n = 0;
  const add = (identity, protocol, method, params, minutes, extra = {}) =>
    board.store.addMessage({
      id: `m-${++n}`,
      identity,
      direction: "IN",
      type: "CALL",
      method,
      messageId: `mid-${n}`,
      timestamp: at(minutes),
      params,
      protocol,
      source: "ocpp-ws-io",
      ...extra,
    });
  const v16 = (method, params, minutes, extra) =>
    add("CP16", "ocpp1.6", method, params, minutes, extra);
  await v16(
    "BootNotification",
    {
      chargePointVendor: "Acme",
      chargePointModel: "AC22",
      firmwareVersion: "1.2.3",
    },
    -5,
  );
  await v16(
    "StatusNotification",
    { connectorId: 0, status: "Available", errorCode: "NoError" },
    -4,
  );
  await v16(
    "StatusNotification",
    { connectorId: 2, status: "Faulted", errorCode: "GroundFailure" },
    -3,
  );
  await v16(
    "StatusNotification",
    { connectorId: 1, status: "Charging", errorCode: "NoError" },
    1,
  );
  await v16(
    "StartTransaction",
    { connectorId: 1, idTag: "TAG1", meterStart: 1000, timestamp: at(0) },
    0,
    { messageId: "start-1" },
  );
  await v16(
    "StartTransaction",
    { transactionId: 42, idTagInfo: { status: "Accepted" } },
    0,
    {
      direction: "OUT",
      type: "CALLRESULT",
      messageId: "start-1",
    },
  );
  await v16(
    "MeterValues",
    {
      connectorId: 1,
      transactionId: 42,
      meterValue: [
        {
          timestamp: at(10),
          sampledValue: [
            { value: "1500" },
            {
              value: "2300",
              measurand: "Power.Active.Import",
              phase: "L1",
              unit: "W",
            },
            {
              value: "2300",
              measurand: "Power.Active.Import",
              phase: "L2",
              unit: "W",
            },
            {
              value: "2400",
              measurand: "Power.Active.Import",
              phase: "L3",
              unit: "W",
            },
            {
              value: "10",
              measurand: "Current.Import",
              phase: "L1",
              unit: "A",
            },
            {
              value: "11",
              measurand: "Current.Import",
              phase: "L2",
              unit: "A",
            },
            { value: "2", measurand: "Current.Import", phase: "N", unit: "A" },
            { value: "230", measurand: "Voltage", phase: "L1-N", unit: "V" },
            { value: "232", measurand: "Voltage", phase: "L2-N", unit: "V" },
            { value: "400", measurand: "Voltage", phase: "L1-L2", unit: "V" },
            {
              value: "c2lnbmVk",
              format: "SignedData",
              measurand: "Power.Active.Import",
            },
          ],
        },
      ],
    },
    10,
  );
  await v16(
    "MeterValues",
    {
      connectorId: 1,
      transactionId: 42,
      meterValue: [
        {
          timestamp: at(40),
          sampledValue: [
            { value: "3.5", unit: "kWh" },
            { value: "7", measurand: "Power.Active.Import", unit: "kW" },
          ],
        },
      ],
    },
    40,
  );
  await v16(
    "StopTransaction",
    {
      transactionId: 42,
      meterStop: 4000,
      timestamp: at(60),
      reason: "EVDisconnected",
      transactionData: [
        {
          timestamp: at(60),
          sampledValue: [{ value: "4000", context: "Transaction.End" }],
        },
      ],
    },
    60,
  );
  await v16(
    "MeterValues",
    {
      connectorId: 2,
      meterValue: [{ timestamp: at(0), sampledValue: [{ value: "10000" }] }],
    },
    0,
  );
  await v16(
    "MeterValues",
    {
      connectorId: 2,
      meterValue: [{ timestamp: at(30), sampledValue: [{ value: "12000" }] }],
    },
    30,
  );

  const meters = await (
    await board.app.request("/api/connections/CP16/meters?offset=330")
  ).json();
  assert.equal(meters.unit, "connector");
  assert.deepEqual(meters.station, {
    vendor: "Acme",
    model: "AC22",
    serialNumber: null,
    firmwareVersion: "1.2.3",
    bootedAt: at(-5),
  });
  assert.deepEqual(
    meters.connectors.map((c) => c.id),
    [0, 1, 2],
  );
  const [main, one, two] = meters.connectors;
  assert.equal(main.status, "Available");
  assert.equal(main.errorCode, null, "NoError is not an error");
  assert.deepEqual(
    {
      status: one.status,
      powerKw: one.powerKw,
      powerSource: one.powerSource,
      energyKwh: one.energyKwh,
      currentA: one.currentA,
      voltageV: one.voltageV,
      readAt: one.readAt,
      activeTransaction: one.activeTransaction,
    },
    {
      status: "Charging",
      powerKw: 7,
      powerSource: "measured",
      energyKwh: 4,
      currentA: 11,
      voltageV: 231,
      readAt: at(60),
      activeTransaction: null,
    },
    "string values, the default measurand and unit, phases summed or maxed or averaged, N and L1-L2 and SignedData left out",
  );
  assert.deepEqual(
    {
      status: two.status,
      errorCode: two.errorCode,
      powerKw: two.powerKw,
      powerSource: two.powerSource,
      energyKwh: two.energyKwh,
    },
    {
      status: "Faulted",
      errorCode: "GroundFailure",
      powerKw: 4,
      powerSource: "derived",
      energyKwh: 12,
    },
    "2 kWh in 30 minutes is 4 kW",
  );
  assert.deepEqual(meters.sessions, [
    {
      transactionId: "42",
      connector: 1,
      startedAt: at(0),
      endedAt: at(60),
      energyKwh: 3,
      stopReason: "EVDisconnected",
      idTag: "TAG1",
    },
  ]);
  assert.deepEqual(
    meters.power.map((s) => [s.connector, s.points.map((p) => p.kw)]),
    [
      [1, [7, 7]],
      [2, [4]],
    ],
  );
  assert.equal(meters.heatmap.hours.length, 24);
  assert.equal(
    new Date(meters.heatmap.hours[0]).getUTCMinutes(),
    30,
    "hours start on the viewer's local hour (UTC+5:30)",
  );
  const total = (connector) =>
    meters.heatmap.rows
      .find((row) => row.connector === connector)
      .kwh.reduce((sum, kwh) => sum + (kwh ?? 0), 0);
  assert.ok(
    Math.abs(total(1) - 2.5) < 0.01,
    `connector 1 delivered 2.5 kWh across its readings, got ${total(1)}`,
  );
  assert.ok(
    Math.abs(total(2) - 2) < 0.01,
    `connector 2 delivered 2 kWh, got ${total(2)}`,
  );
  assert.ok(
    meters.heatmap.rows[0].kwh.includes(null),
    "hours without readings are null, not 0",
  );
  assert.deepEqual(meters.coverage.readings, 5);

  const v201 = (method, params, minutes) =>
    add("CS201", "ocpp2.0.1", method, params, minutes);
  await v201(
    "BootNotification",
    {
      chargingStation: {
        vendorName: "Volt",
        model: "DC150",
        serialNumber: "SN1",
        firmwareVersion: "2.0",
      },
      reason: "PowerUp",
    },
    -2,
  );
  await v201(
    "StatusNotification",
    {
      timestamp: at(-1),
      connectorStatus: "Occupied",
      evseId: 1,
      connectorId: 1,
    },
    -1,
  );
  await v201(
    "TransactionEvent",
    {
      eventType: "Started",
      timestamp: at(0),
      triggerReason: "Authorized",
      seqNo: 0,
      transactionInfo: { transactionId: "tx-1" },
      evse: { id: 1, connectorId: 1 },
      idToken: { idToken: "RFID9", type: "ISO14443" },
      meterValue: [
        {
          timestamp: at(0),
          sampledValue: [
            {
              value: 100,
              unitOfMeasure: { unit: "kWh" },
              context: "Transaction.Begin",
            },
          ],
        },
      ],
    },
    0,
  );
  await v201(
    "TransactionEvent",
    {
      eventType: "Updated",
      timestamp: at(15),
      triggerReason: "MeterValuePeriodic",
      seqNo: 1,
      transactionInfo: { transactionId: "tx-1" },
      meterValue: [
        {
          timestamp: at(15),
          sampledValue: [
            {
              value: 12.5,
              measurand: "Power.Active.Import",
              unitOfMeasure: { unit: "W", multiplier: 3 },
            },
            { value: 112, unitOfMeasure: { unit: "kWh" } },
          ],
        },
      ],
    },
    15,
  );
  await v201(
    "MeterValues",
    {
      evseId: 1,
      meterValue: [
        {
          timestamp: at(20),
          sampledValue: [
            {
              value: 80,
              measurand: "SoC",
              unitOfMeasure: { unit: "Percent" },
              location: "EV",
            },
          ],
        },
      ],
    },
    20,
  );
  const evse = await (
    await board.app.request("/api/connections/CS201/meters")
  ).json();
  assert.equal(evse.unit, "evse");
  assert.equal(evse.station.vendor, "Volt");
  assert.deepEqual(
    {
      id: evse.connectors[0].id,
      status: evse.connectors[0].status,
      powerKw: evse.connectors[0].powerKw,
      energyKwh: evse.connectors[0].energyKwh,
      socPercent: evse.connectors[0].socPercent,
      activeTransaction: evse.connectors[0].activeTransaction,
    },
    {
      id: 1,
      status: "Occupied",
      powerKw: 12.5,
      energyKwh: 112,
      socPercent: 80,
      activeTransaction: "tx-1",
    },
    "a 2.x multiplier is a power of ten, and an event without evse keeps its transaction's EVSE",
  );
  assert.deepEqual(evse.sessions, [
    {
      transactionId: "tx-1",
      connector: 1,
      startedAt: at(0),
      endedAt: null,
      energyKwh: 12,
      stopReason: null,
      idTag: "RFID9",
    },
  ]);

  await add(
    "OLD16",
    "ocpp1.6",
    "MeterValues",
    {
      connectorId: 1,
      meterValue: [
        {
          timestamp: at(-120),
          sampledValue: [
            { value: "5000" },
            { value: "7000", measurand: "Power.Active.Import", unit: "W" },
            { value: "60", measurand: "SoC", unit: "Percent" },
          ],
        },
      ],
    },
    -120,
  );
  const [old] = (
    await (await board.app.request("/api/connections/OLD16/meters")).json()
  ).connectors;
  assert.deepEqual(
    {
      powerKw: old.powerKw,
      powerSource: old.powerSource,
      socPercent: old.socPercent,
      energyKwh: old.energyKwh,
      readAt: old.readAt,
    },
    {
      powerKw: null,
      powerSource: null,
      socPercent: null,
      energyKwh: 5,
      readAt: at(-120),
    },
    "a reading over an hour old shows no power or EV charge, but keeps the energy register",
  );

  const empty = await (
    await board.app.request("/api/connections/Nobody/meters")
  ).json();
  assert.deepEqual(
    [empty.connectors, empty.sessions, empty.station],
    [[], [], null],
  );
  assert.equal(
    (await board.app.request("/api/connections/CP16/meters?offset=900")).status,
    400,
  );
  assert.equal(
    (await board.app.request("/api/connections/CP16/meters?offset=abc")).status,
    400,
  );
});

const memorySnapshot = () => {
  const storage = {
    bytes: null,
    saves: 0,
    load: () => storage.bytes,
    save: (bytes) => {
      storage.bytes = bytes;
      storage.saves++;
    },
  };
  return storage;
};
const readSnapshot = (bytes) => JSON.parse(gunzipSync(bytes).toString("utf8"));
const snapshotOf = (document) => gzipSync(JSON.stringify(document));
const storedMessage = (id, identity) => ({
  id,
  identity,
  direction: "IN",
  type: "CALL",
  method: "Heartbeat",
  messageId: id,
  params: {},
  timestamp: new Date().toISOString(),
  protocol: "ocpp1.6",
  source: "ocpp-ws-io",
});
const charger = (identity, connectedAt) => ({
  identity,
  remoteAddress: "127.0.0.1",
  protocol: "ocpp1.6",
  connectedAt,
  status: "online",
  sessionData: {},
  securityProfile: 0,
});
const emptyDocument = (overrides) => ({
  format: "ocpp-ws-board",
  version: 1,
  savedAt: "2026-12-16T10:00:00.000Z",
  connections: [],
  messages: [],
  securityEvents: [],
  errors: [],
  systemEvents: [],
  proxyEvents: [],
  smartChargeHistory: [],
  commands: [],
  ...overrides,
});

test("persist: the store's records and the command history survive a restart, and chargers come back offline (P13)", async (t) => {
  const storage = memorySnapshot();
  const { board, client } = await pair(t, "ocpp1.6", {
    store: { persist: storage },
  });
  await board.ready;
  client.handle("TriggerMessage", () => ({ status: "Accepted" }));
  await board.store.addSecurityEvent({
    id: "s1",
    category: "AUTH_FAILED",
    identity: "CP-BOARD",
    message: "Bad password",
    severity: "high",
    timestamp: "2026-12-16T10:00:00.000Z",
  });
  await board.store.addError({
    id: "e1",
    identity: "CP-BOARD",
    category: "PROTOCOL_ERROR",
    message: "error",
    timestamp: "2026-12-16T10:00:00.000Z",
  });
  await board.store.addProxyEvent({
    identity: "CP-BOARD",
    direction: "IN",
    sourceProtocol: "ocpp1.6",
    targetProtocol: "ocpp2.1",
    timestamp: "2026-12-16T10:00:00.000Z",
  });
  const command = await (
    await jsonRequest(board, "/api/commands", {
      identity: "CP-BOARD",
      protocol: "ocpp1.6",
      method: "TriggerMessage",
      params: { requestedMessage: "Heartbeat" },
      timeoutMs: 1000,
    })
  ).json();
  assert.equal(command.status, "succeeded");
  await board.plugin.flush();
  const read = async (target, path) => (await target.app.request(path)).json();
  const before = await read(board, "/api/messages?limit=1000");
  assert.ok(
    before.length >= 2,
    "the TriggerMessage call and its answer are stored",
  );

  await board.cleanup();
  assert.equal(storage.saves, 1, "cleanup saves once");
  const document = readSnapshot(storage.bytes);
  assert.equal(document.format, "ocpp-ws-board");
  assert.equal(document.version, 1);

  const restarted = createBoard({
    auth: { mode: "none" },
    store: { persist: storage },
  });
  t.after(restarted.cleanup);
  await restarted.ready;
  const [restored] = await read(restarted, "/api/connections");
  assert.equal(restored.identity, "CP-BOARD");
  assert.equal(restored.status, "offline", "its socket did not survive");
  assert.equal(restored.disconnectedAt, document.savedAt);
  assert.deepEqual(
    (await read(restarted, "/api/messages?limit=1000")).map((m) => m.id),
    before.map((m) => m.id),
  );
  assert.deepEqual(
    (await read(restarted, "/api/security-events")).events.map((e) => e.id),
    ["s1"],
  );
  assert.ok(
    (await read(restarted, "/api/errors")).errors.some((e) => e.id === "e1"),
  );
  assert.equal((await read(restarted, "/api/proxy")).events.length, 1);
  const [history] = await read(restarted, "/api/commands");
  assert.equal(history.id, command.id);
  assert.equal(history.status, "succeeded");
});

test("persist: records made before the snapshot loads win, and saved records stay older (P13)", async (t) => {
  const saved = memorySnapshot();
  saved.bytes = snapshotOf(
    emptyDocument({
      connections: [charger("CP-A", "2026-12-16T09:00:00.000Z")],
      messages: [storedMessage("old-1", "CP-A")],
    }),
  );
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const board = createBoard({
    auth: { mode: "none" },
    store: {
      persist: {
        load: async () => {
          await gate;
          return saved.bytes;
        },
        save: saved.save,
      },
    },
  });
  t.after(board.cleanup);
  await board.store.addConnection(charger("CP-A", "2026-12-16T11:00:00.000Z"));
  await board.store.addMessage(storedMessage("new-1", "CP-A"));
  release();
  await board.ready;
  const live = await board.store.getConnection("CP-A");
  assert.equal(live.status, "online");
  assert.equal(live.connectedAt, "2026-12-16T11:00:00.000Z");
  assert.deepEqual(
    (await board.store.getMessages()).map((m) => m.id),
    ["new-1", "old-1"],
    "newest first",
  );
  await board.cleanup();
  assert.deepEqual(
    readSnapshot(saved.bytes).messages.map((m) => m.id),
    ["old-1", "new-1"],
    "a snapshot keeps each list oldest first",
  );
});

test("persist: a snapshot the board cannot read is reported and never overwritten (P13)", async (t) => {
  const cases = [
    [
      "not gzip",
      () => Buffer.from("not a snapshot"),
      /incorrect header check|unexpected end/i,
    ],
    [
      "another program's file",
      () => snapshotOf({ format: "other" }),
      /not an ocpp-ws-board snapshot/,
    ],
    [
      "a newer board's file",
      () => snapshotOf(emptyDocument({ version: 2 })),
      /version 2; this board reads version 1/,
    ],
    [
      "a broken list",
      () => snapshotOf(emptyDocument({ messages: "x" })),
      /messages is not a list of records/,
    ],
    [
      "load fails",
      () => {
        throw new Error("bucket unavailable");
      },
      /bucket unavailable/,
    ],
  ];
  for (const [name, load, reason] of cases) {
    const errors = [];
    let saves = 0;
    const board = createBoard({
      auth: { mode: "none" },
      store: {
        persist: {
          load,
          save: () => {
            saves++;
          },
          onError: (error) => errors.push(error.message),
        },
      },
    });
    t.after(board.cleanup);
    await board.ready;
    await board.store.addMessage(storedMessage("m1", "CP-A"));
    await board.cleanup();
    assert.equal(saves, 0, `${name}: nothing is saved over it`);
    assert.equal(errors.length, 1, name);
    assert.match(
      errors[0],
      /could not load its snapshot, so it will not save over it/,
      name,
    );
    assert.match(errors[0], reason, name);
  }
});

test("persist: a pending command comes back failed, save errors are reported, and options are checked (P13)", async (t) => {
  const pending = {
    id: "c1",
    identity: "CP-A",
    protocol: "ocpp1.6",
    method: "Reset",
    params: { type: "Soft" },
    timeoutMs: 30000,
    timestamp: "2026-12-16T10:00:00.000Z",
    status: "pending",
    operator: "Local operator",
  };
  const errors = [];
  const board = createBoard({
    auth: { mode: "none" },
    store: {
      persist: {
        load: () => snapshotOf(emptyDocument({ commands: [pending] })),
        save: () => {
          throw new Error("disk full");
        },
        onError: (error) => errors.push(error.message),
      },
    },
  });
  t.after(board.cleanup);
  await board.ready;
  const [command] = await (await board.app.request("/api/commands")).json();
  assert.equal(command.status, "failed");
  assert.equal(
    command.error,
    "The board restarted before the charger answered.",
  );
  await board.cleanup();
  assert.deepEqual(errors, [
    "ocpp-ws-board could not save its snapshot: disk full",
  ]);

  const storage = memorySnapshot();
  assert.throws(
    () => createBoard({ store: { persist: { ...storage, intervalMs: 999 } } }),
    /persist.intervalMs must be at least 1000 ms/,
  );
  assert.throws(
    () => createBoard({ store: { persist: { save: storage.save } } }),
    /persist needs load and save functions/,
  );
});

test("persist: the board saves every intervalMs without being asked (P13)", async (t) => {
  const storage = memorySnapshot();
  const board = createBoard({
    auth: { mode: "none" },
    store: { persist: { ...storage, intervalMs: 1000 } },
  });
  t.after(board.cleanup);
  await board.ready;
  await board.store.addMessage(storedMessage("m1", "CP-A"));
  const deadline = Date.now() + 3000;
  while (storage.saves === 0 && Date.now() < deadline)
    await new Promise((resolve) => setTimeout(resolve, 50));
  assert.ok(storage.saves >= 1, "a timed save ran within 3 s");
  assert.deepEqual(
    readSnapshot(storage.bytes).messages.map((m) => m.id),
    ["m1"],
  );
});

test("fileSnapshot: saves through a temporary file, loads it back, and reads a missing file as none (P13)", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "board-snapshot-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "nested", "board.snapshot");
  const storage = fileSnapshot(path);
  assert.equal(await storage.load(), null, "no file yet");

  const board = createBoard({
    auth: { mode: "none" },
    store: { persist: storage },
  });
  await board.ready;
  await board.store.addMessage(storedMessage("m1", "CP-A"));
  await board.cleanup();
  assert.deepEqual(
    readdirSync(join(directory, "nested")),
    ["board.snapshot"],
    "no temporary file is left",
  );
  if (process.platform !== "win32")
    assert.equal(statSync(path).mode & 0o777, 0o600, "owner only");

  const restarted = createBoard({
    auth: { mode: "none" },
    store: { persist: fileSnapshot(path) },
  });
  t.after(restarted.cleanup);
  await restarted.ready;
  assert.deepEqual(
    (await restarted.store.getMessages()).map((m) => m.id),
    ["m1"],
  );
});

test("sign-in compares secrets in constant time, checks both credentials, and refuses empty secrets (A1)", async (t) => {
  // Seam: response timing is too noisy to assert, so the test wraps
  // node:crypto's timingSafeEqual and syncs it into the board's ES import.
  const cryptoExports = createRequire(import.meta.url)("node:crypto");
  const original = cryptoExports.timingSafeEqual;
  const compared = [];
  cryptoExports.timingSafeEqual = (a, b) => {
    compared.push([a.length, b.length]);
    return original(a, b);
  };
  syncBuiltinESMExports();
  t.after(() => {
    cryptoExports.timingSafeEqual = original;
    syncBuiltinESMExports();
  });
  const login = (board, body) => jsonRequest(board, "/api/auth/login", body);

  const tokenBoard = createBoard({
    auth: { mode: "token", token: "a-long-board-token" },
  });
  t.after(tokenBoard.cleanup);
  assert.equal((await login(tokenBoard, { token: "x" })).status, 401);
  assert.deepEqual(
    compared,
    [[32, 32]],
    "a short guess is still compared over two 32-byte digests",
  );
  assert.equal((await login(tokenBoard, {})).status, 401);
  assert.equal(
    (await login(tokenBoard, { token: "a-long-board-token" })).status,
    200,
  );

  compared.length = 0;
  const credentialsBoard = createBoard({
    auth: { mode: "credentials", username: "ops", password: "pw-1" },
  });
  t.after(credentialsBoard.cleanup);
  assert.equal(
    (await login(credentialsBoard, { username: "nobody", password: "pw-1" }))
      .status,
    401,
  );
  assert.equal(
    compared.length,
    2,
    "a wrong username still compares the password",
  );
  assert.equal(
    (await login(credentialsBoard, { username: "ops", password: "wrong" }))
      .status,
    401,
  );
  const signedIn = await login(credentialsBoard, {
    username: "ops",
    password: "pw-1",
  });
  assert.equal(signedIn.status, 200);
  assert.equal((await signedIn.json()).user.name, "ops");

  assert.throws(
    () => createBoard({ auth: { mode: "token", token: "" } }),
    /auth\.token must be a non-empty string; an empty one lets anyone sign in/,
  );
  assert.throws(
    () =>
      createBoard({
        auth: { mode: "credentials", username: "ops", password: "" },
      }),
    /auth\.password must be a non-empty string/,
  );
  assert.throws(
    () => expressAdapter({ auth: { mode: "token", token: "" } }),
    /auth\.token must be a non-empty string/,
  );
});

test("/api/server reports the retention limits the store and the board apply", async () => {
  const configured = createBoard({
    auth: { mode: "none" },
    store: { maxMessages: 2, maxProxyEvents: 5, maxSmartChargeHistory: 3 },
  });
  const { retention } = await (
    await configured.app.request("/api/server")
  ).json();
  assert.deepEqual(retention, {
    commands: 200,
    store: {
      messages: 2,
      securityEvents: 1000,
      errors: 2000,
      systemEvents: 1000,
      proxyEvents: 5,
      smartChargeHistory: 3,
    },
  });
  configured.cleanup();

  const custom = createBoard({
    auth: { mode: "none" },
    store: Object.assign(Object.create(new CompressedMemoryStore()), {
      limits: undefined,
    }),
  });
  const reported = await (await custom.app.request("/api/server")).json();
  assert.equal(
    reported.retention.store,
    null,
    "a store without limits reports none instead of made-up numbers",
  );
  custom.cleanup();
});

test("the session cookie is Secure when the board is served over https (testing-3-2 BD1)", async (t) => {
  const secure = createBoard({
    auth: { mode: "token", token: "secret" },
    publicOrigin: "https://board.example.com",
  });
  const plain = createBoard({ auth: { mode: "token", token: "secret" } });
  t.after(() => {
    secure.cleanup();
    plain.cleanup();
  });
  const attributes = (response) =>
    response.headers
      .get("set-cookie")
      .split(";")
      .map((part) => part.trim());
  const login = await jsonRequest(secure, "/api/auth/login", {
    token: "secret",
  });
  assert.ok(attributes(login).includes("Secure"));
  const cookie = attributes(login)[0];
  const logout = await jsonRequest(secure, "/api/auth/logout", {}, cookie);
  assert.ok(attributes(logout).includes("Secure"));
  const plainLogin = await jsonRequest(plain, "/api/auth/login", {
    token: "secret",
  });
  assert.ok(!attributes(plainLogin).includes("Secure"));
  assert.ok(attributes(plainLogin).includes("HttpOnly"));
});

async function clusterNode(t, adapter, nodeName, extra = {}) {
  const board = createBoard({
    auth: { mode: "none" },
    cluster: { adapter, nodeName, heartbeatMs: 1000, ...extra },
  });
  const server = new OCPPServer({
    protocols: ["ocpp1.6"],
    logging: false,
    pingIntervalMs: 0,
  });
  await server.setAdapter(adapter);
  server.plugin(board.plugin);
  const http = await server.listen(0);
  await board.ready;
  t.after(async () => {
    await server.close({ force: true });
    await board.cleanup();
  });
  return { board, server, endpoint: `ws://127.0.0.1:${http.address().port}` };
}

async function chargerAt(t, endpoint, identity) {
  const client = new OCPPClient({
    endpoint,
    identity,
    protocols: ["ocpp1.6"],
    reconnect: false,
    logging: false,
  });
  t.after(() => client.close({ force: true }).catch(() => {}));
  await client.connect();
  return client;
}

const listed = async (board, identity) =>
  (await (await board.app.request("/api/connections")).json()).find(
    (record) => record.identity === identity,
  );

test("P8: each board lists the chargers of every node and commands reach them", async (t) => {
  const adapter = new InMemoryAdapter();
  const a = await clusterNode(t, adapter, "node-a");
  const b = await clusterNode(t, adapter, "node-b");
  await chargerAt(t, a.endpoint, "CP-A");
  const remote = await chargerAt(t, b.endpoint, "CP-B");
  remote.handle("TriggerMessage", ({ params }) => ({
    status: params.requestedMessage === "Heartbeat" ? "Accepted" : "Rejected",
  }));

  await waitFor(async () => (await listed(a.board, "CP-B"))?.remote === true);
  const onA = await listed(a.board, "CP-B");
  assert.equal(onA.node, "node-b");
  assert.equal(onA.status, "online");
  assert.equal(onA.protocol, "ocpp1.6");
  const localOnA = await listed(a.board, "CP-A");
  assert.equal(localOnA.node, "node-a");
  assert.equal(localOnA.remote, undefined);
  await waitFor(async () => (await listed(b.board, "CP-A"))?.node === "node-a");

  const detail = await a.board.app.request("/api/connections/CP-B");
  assert.equal(detail.status, 200);
  assert.equal((await detail.json()).node, "node-b");

  const sent = await jsonRequest(a.board, "/api/commands", {
    identity: "CP-B",
    protocol: "ocpp1.6",
    method: "TriggerMessage",
    params: { requestedMessage: "Heartbeat" },
    timeoutMs: 5000,
  });
  assert.equal(sent.status, 200);
  const record = await sent.json();
  assert.equal(record.status, "succeeded", record.error);
  assert.deepEqual(record.result, { status: "Accepted" });

  const wrongProtocol = await jsonRequest(a.board, "/api/commands", {
    identity: "CP-B",
    protocol: "ocpp2.0.1",
    method: "TriggerMessage",
    params: { requestedMessage: "Heartbeat" },
    timeoutMs: 5000,
  });
  assert.equal(wrongProtocol.status, 409);

  const info = await (await a.board.app.request("/api/server")).json();
  assert.equal(info.cluster.node, "node-a");
  assert.deepEqual(
    info.cluster.nodes.map((peer) => [peer.node, peer.chargers]),
    [["node-b", 1]],
  );

  await remote.close({ force: true });
  await waitFor(async () => (await listed(a.board, "CP-B")) === undefined);
  const gone = await jsonRequest(a.board, "/api/commands", {
    identity: "CP-B",
    protocol: "ocpp1.6",
    method: "TriggerMessage",
    params: { requestedMessage: "Heartbeat" },
    timeoutMs: 5000,
  });
  assert.equal(gone.status, 409);
  assert.match((await gone.json()).error, /not connected to any node/);
});

test("P8: roster messages are checked, a silent node expires and a leaving node is dropped", async (t) => {
  const adapter = new InMemoryAdapter();
  const a = await clusterNode(t, adapter, "node-a");
  const b = await clusterNode(t, adapter, "node-b");
  await chargerAt(t, b.endpoint, "CP-B");
  await waitFor(async () => (await listed(a.board, "CP-B"))?.remote === true);

  const charger = {
    identity: "GHOST-1",
    protocol: "ocpp1.6",
    remoteAddress: "",
    connectedAt: "2026-01-01T00:00:00.000Z",
    securityProfile: 0,
  };
  const roster = "ocpp-ws-board:roster";
  const ghost = { v: 1, node: "ghost", instance: "ghost-run" };
  await adapter.publish(roster, "not an object");
  await adapter.publish(roster, { ...ghost, v: 2, type: "up", charger });
  await adapter.publish(roster, { ...ghost, type: "__proto__" });
  await adapter.publish(roster, { ...ghost, type: "toString" });
  await adapter.publish(roster, {
    v: 1,
    node: "no-instance",
    type: "up",
    charger: { ...charger, identity: "NO-INSTANCE" },
  });
  await adapter.publish(roster, {
    ...ghost,
    type: "snapshot",
    chargers: [
      { ...charger, identity: "x".repeat(300) },
      { ...charger, identity: "BAD-PROFILE", securityProfile: 9 },
      { ...charger, identity: "NO-DATE", connectedAt: 7 },
      { ...charger, identity: "GHOST-1" },
    ],
  });
  await adapter.publish(roster, {
    ...ghost,
    node: "x".repeat(300),
    type: "up",
    charger: { ...charger, identity: "LONG-NODE" },
  });
  const all = await (await a.board.app.request("/api/connections")).json();
  assert.deepEqual(all.map((record) => record.identity).sort(), [
    "CP-B",
    "GHOST-1",
  ]);
  assert.equal(Object.hasOwn(Object.prototype, "node"), false);

  // Three missed 1000 ms beats.
  await new Promise((resolve) => setTimeout(resolve, 3100));
  assert.equal(await listed(a.board, "GHOST-1"), undefined);
  assert.equal((await listed(a.board, "CP-B"))?.node, "node-b");

  await b.board.cleanup();
  assert.equal(await listed(a.board, "CP-B"), undefined);
  const info = await (await a.board.app.request("/api/server")).json();
  assert.deepEqual(info.cluster.nodes, []);
});

test("P8b: boards sharing one adapter keep hearing the roster when one of them leaves", async (t) => {
  const adapter = new InMemoryAdapter();
  const a = await clusterNode(t, adapter, "node-a");
  const b = await clusterNode(t, adapter, "node-b");
  const c = await clusterNode(t, adapter, "node-c");
  await c.board.cleanup();
  await chargerAt(t, b.endpoint, "CP-LATE");
  await waitFor(
    async () => (await listed(a.board, "CP-LATE"))?.node === "node-b",
  );
  const info = await (await a.board.app.request("/api/server")).json();
  assert.deepEqual(
    info.cluster.nodes.map((peer) => peer.node),
    ["node-b"],
  );
});

test("P8c: two boards with one node name each report it once", async (t) => {
  const adapter = new InMemoryAdapter();
  const warnings = [[], []];
  const first = await clusterNode(t, adapter, "same", {
    onError: (error) => warnings[0].push(error.message),
  });
  const second = await clusterNode(t, adapter, "same", {
    onError: (error) => warnings[1].push(error.message),
  });
  await waitFor(() => warnings[0].length > 0 && warnings[1].length > 0);
  // More announcements arrive; each board still reports the clash once.
  await new Promise((resolve) => setTimeout(resolve, 1100));
  assert.deepEqual(
    warnings.map((list) => list.length),
    [1, 1],
  );
  assert.match(warnings[0][0], /another board also uses the node name "same"/);
  const clashing = await (await first.board.app.request("/api/server")).json();
  assert.equal(clashing.cluster.duplicateNodeName, true);
  await second.board.cleanup();
  const alone = await (await first.board.app.request("/api/server")).json();
  assert.equal(alone.cluster.duplicateNodeName, false);
});

test("P8: a board that leaves announces nothing after its goodbye", async (t) => {
  const adapter = new InMemoryAdapter();
  const a = await clusterNode(t, adapter, "node-a");
  const store = new CompressedMemoryStore();
  const listAll = store.getConnections.bind(store);
  let release = null;
  let calls = 0;
  // The first heartbeat after start lists its chargers only when released.
  store.getConnections = async () => {
    calls += 1;
    if (calls === 2) await new Promise((resolve) => (release = resolve));
    return listAll();
  };
  const leaving = createBoard({
    auth: { mode: "none" },
    store,
    cluster: { adapter, nodeName: "node-z", heartbeatMs: 1000 },
  });
  await leaving.ready;
  for (let attempt = 0; attempt < 60 && !release; attempt++)
    await new Promise((resolve) => setTimeout(resolve, 50));
  assert.ok(release, "a heartbeat is waiting for the charger list");
  await leaving.cleanup();
  release();
  await new Promise((resolve) => setTimeout(resolve, 50));
  const info = await (await a.board.app.request("/api/server")).json();
  assert.deepEqual(info.cluster.nodes, []);
});

/** Polls until the predicate holds, for up to `ms` (heartbeats take a second). */
async function until(predicate, ms) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error("Condition did not become true");
}

const clusterInfo = async (board) =>
  (await (await board.app.request("/api/server")).json()).cluster;

test("P8e: Disconnect reaches a charger on another node", async (t) => {
  const adapter = new InMemoryAdapter();
  const a = await clusterNode(t, adapter, "node-a");
  const b = await clusterNode(t, adapter, "node-b");
  const remote = await chargerAt(t, b.endpoint, "CP-B");
  const closed = new Promise((resolve) => remote.once("close", resolve));
  await waitFor(async () => (await listed(a.board, "CP-B"))?.remote === true);

  const disconnect = await jsonRequest(
    a.board,
    "/api/connections/CP-B/disconnect",
    {},
  );
  assert.equal(disconnect.status, 200);
  assert.deepEqual(await disconnect.json(), {
    success: true,
    disconnected: true,
  });
  assert.deepEqual(await closed, {
    code: 1000,
    reason: "Board operator disconnect",
  });
  await waitFor(
    async () => (await listed(b.board, "CP-B"))?.status === "offline",
  );
  await waitFor(async () => (await listed(a.board, "CP-B")) === undefined);

  const again = await jsonRequest(
    a.board,
    "/api/connections/CP-B/disconnect",
    {},
  );
  assert.equal(again.status, 409);
  assert.match((await again.json()).error, /not connected to any node/);
  const purge = await jsonRequest(a.board, "/api/connections/CP-B/purge", {});
  assert.equal(purge.status, 404);

  const stuck = await chargerAt(t, b.endpoint, "CP-STUCK");
  assert.ok(stuck);
  await waitFor(
    async () => (await listed(a.board, "CP-STUCK"))?.remote === true,
  );
  // Seam: the owning node failing to answer is the server's to report.
  a.server.disconnectClient = async () => {
    throw new Error("Remote disconnect timed out");
  };
  const failed = await jsonRequest(
    a.board,
    "/api/connections/CP-STUCK/disconnect",
    {},
  );
  assert.equal(failed.status, 502);
  assert.match(
    (await failed.json()).error,
    /did not close it: Remote disconnect timed out/,
  );
});

test("P8f: a cluster without an adapter follows the server's adapter", async (t) => {
  const nodes = await Promise.all(
    ["node-a", "node-b"].map(async (nodeName) => {
      const board = createBoard({
        auth: { mode: "none" },
        cluster: { nodeName, heartbeatMs: 1000 },
      });
      const server = new OCPPServer({
        protocols: ["ocpp1.6"],
        logging: false,
        pingIntervalMs: 0,
      });
      server.plugin(board.plugin);
      const http = await server.listen(0);
      t.after(async () => {
        await server.close({ force: true });
        await board.cleanup();
      });
      return {
        board,
        server,
        endpoint: `ws://127.0.0.1:${http.address().port}`,
      };
    }),
  );
  const [a, b] = nodes;
  assert.equal((await clusterInfo(a.board)).listening, false);

  const first = new InMemoryAdapter();
  await a.server.setAdapter(first);
  await b.server.setAdapter(first);
  await chargerAt(t, b.endpoint, "CP-B");
  await until(
    async () => (await listed(a.board, "CP-B"))?.node === "node-b",
    3000,
  );
  assert.equal((await clusterInfo(a.board)).listening, true);

  const second = new InMemoryAdapter();
  await a.server.setAdapter(second);
  await b.server.setAdapter(second);
  await until(async () => {
    await first.publish("ocpp-ws-board:roster", {
      v: 1,
      node: "old-adapter",
      instance: "old-run",
      type: "up",
      charger: {
        identity: "CP-OLD",
        protocol: "ocpp1.6",
        remoteAddress: "",
        connectedAt: "2026-01-01T00:00:00.000Z",
        securityProfile: 0,
      },
    });
    const info = await clusterInfo(a.board);
    return info.nodes.length === 1 && info.nodes[0].node === "node-b";
  }, 3000);
  assert.equal((await listed(a.board, "CP-B"))?.node, "node-b");
  assert.equal(await listed(a.board, "CP-OLD"), undefined);

  await a.server.close({ force: true });
  await until(
    async () => (await clusterInfo(a.board)).listening === false,
    3000,
  );
});

test("P8f: before ocpp-ws-io 3.2.1 a cluster without an adapter says so once", async (t) => {
  const errors = [];
  const board = createBoard({
    auth: { mode: "none" },
    cluster: {
      nodeName: "old-server",
      heartbeatMs: 1000,
      onError: (error) => errors.push(error.message),
    },
  });
  t.after(() => board.cleanup());
  // Seam: a 3.2.0 server, which has no adapter getter.
  board.plugin.onInit({});
  await until(() => errors.length > 0, 3000);
  await new Promise((resolve) => setTimeout(resolve, 1100));
  assert.deepEqual(errors, [
    "ocpp-ws-board: cluster without an adapter reads server.adapter, which needs ocpp-ws-io 3.2.1 or later. Upgrade ocpp-ws-io, or pass cluster.adapter.",
  ]);
});

test("P8: cluster options are checked", () => {
  const adapter = new InMemoryAdapter();
  assert.throws(
    () => createBoard({ cluster: { adapter, heartbeatMs: 999 } }),
    /cluster.heartbeatMs must be at least 1000 ms/,
  );
  assert.throws(
    () => createBoard({ cluster: { adapter, nodeName: "" } }),
    /cluster.nodeName must be 1 to 256 characters long/,
  );
  assert.throws(
    () => createBoard({ cluster: { adapter: {} } }),
    /cluster.adapter needs publish, subscribe and unsubscribe functions/,
  );
});

/** A webhook receiver; `answer` decides each reply (default 204). */
async function hookReceiver(
  t,
  answer = (_request, response) => response.writeHead(204).end(),
) {
  const received = [];
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
    });
    request.on("end", () => {
      received.push({
        headers: request.headers,
        body,
        payload: JSON.parse(body),
      });
      answer(request, response);
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });
  return {
    url: `http://127.0.0.1:${server.address().port}/hooks/secret-path?token=abc`,
    received,
  };
}

async function alertNode(t, alerts, options = {}) {
  const board = createBoard({ auth: { mode: "none" }, alerts, ...options });
  const server = new OCPPServer({
    protocols: ["ocpp1.6"],
    logging: false,
    pingIntervalMs: 0,
  });
  server.plugin(board.plugin);
  const http = await server.listen(0);
  t.after(async () => {
    await server.close({ force: true });
    await board.cleanup();
  });
  return { board, server, endpoint: `ws://127.0.0.1:${http.address().port}` };
}

const alertsOf = async (board) =>
  (await board.app.request("/api/alerts")).json();

test("P10: an offline charger fires a signed webhook, and it resolves when the charger is back", async (t) => {
  const hook = await hookReceiver(t);
  const secret = "s3cret-value";
  const { board, endpoint } = await alertNode(t, {
    offline: { afterMs: 1000 },
    evaluateEveryMs: 1000,
    webhooks: [{ url: hook.url, secret }],
  });
  const charger = await chargerAt(t, endpoint, "CP-ALERT");
  await charger.close();
  await until(() => hook.received.length === 1, 4000);
  const [fired] = hook.received;
  assert.equal(fired.payload.type, "alert.fired");
  assert.equal(fired.payload.node, null);
  assert.equal(fired.payload.alert.rule, "offline");
  assert.equal(fired.payload.alert.subject, "CP-ALERT");
  assert.equal(fired.payload.alert.unit, "ms");
  assert.equal(fired.headers["x-board-event"], "alert.fired");
  assert.equal(
    fired.headers["x-board-signature"],
    `sha256=${createHmac("sha256", secret).update(`${fired.headers["x-board-timestamp"]}.${fired.body}`).digest("hex")}`,
  );

  const info = await alertsOf(board);
  assert.equal(info.configured, true);
  assert.deepEqual(
    info.open.map((alert) => alert.subject),
    ["CP-ALERT"],
  );
  assert.deepEqual(info.webhooks, [
    {
      origin: new URL(hook.url).origin,
      events: ["alert.fired", "alert.resolved"],
    },
  ]);
  const text = JSON.stringify(info);
  assert.ok(!text.includes(secret), "the secret stays on the server");
  assert.ok(
    !text.includes("secret-path") && !text.includes("token"),
    "only the origin is shown",
  );

  await chargerAt(t, endpoint, "CP-ALERT");
  await until(() => hook.received.length === 2, 4000);
  assert.equal(hook.received[1].payload.type, "alert.resolved");
  assert.equal(hook.received[1].payload.alert.id, fired.payload.alert.id);
  const after = await alertsOf(board);
  assert.equal(after.open.length, 0);
  assert.equal(after.resolved[0].subject, "CP-ALERT");
  assert.ok(after.resolved[0].resolvedAt);
});

test("P10: a charger whose answers are mostly errors fires errorRate", async (t) => {
  const hook = await hookReceiver(t);
  const { endpoint } = await alertNode(t, {
    errorRate: { percent: 50, minAnswers: 4 },
    evaluateEveryMs: 1000,
    webhooks: [{ url: hook.url, events: ["alert.fired"] }],
  });
  const charger = await chargerAt(t, endpoint, "CP-ERR");
  await Promise.allSettled(
    [1, 2, 3, 4].map(() => charger.call("DataTransfer", { vendorId: "x" })),
  );
  await until(() => hook.received.length === 1, 4000);
  const { alert } = hook.received[0].payload;
  assert.equal(alert.rule, "errorRate");
  assert.equal(alert.subject, "CP-ERR");
  assert.equal(alert.unit, "percent");
  assert.equal(alert.value, 100);
  assert.equal(alert.threshold, 50);
});

test("P10: charger authentication failures on the node fire authFailures", async (t) => {
  const { board, server, endpoint } = await alertNode(t, {
    authFailures: { count: 2 },
    evaluateEveryMs: 1000,
  });
  server.auth((ctx) => ctx.reject(401, "Bad password"));
  const attempt = async (identity) => {
    const client = new OCPPClient({
      endpoint,
      identity,
      protocols: ["ocpp1.6"],
      reconnect: false,
      logging: false,
    });
    client.on("error", () => {});
    await client.connect().catch(() => {});
  };
  await attempt("CP-BAD-1");
  await attempt("CP-BAD-2");
  await until(async () => (await alertsOf(board)).open.length === 1, 4000);
  const [alert] = (await alertsOf(board)).open;
  assert.equal(alert.rule, "authFailures");
  assert.equal(alert.subject, "node");
  assert.equal(alert.severity, "critical");
  assert.equal(alert.value, 2);
});

test("P10: open alerts survive a restart, and a restored alert is not fired again", async (t) => {
  const storage = memorySnapshot();
  const hook = await hookReceiver(t);
  const alerts = {
    offline: { afterMs: 1000 },
    evaluateEveryMs: 1000,
    webhooks: [{ url: hook.url }],
  };
  const first = await alertNode(t, alerts, { store: { persist: storage } });
  const charger = await chargerAt(t, first.endpoint, "CP-KEEP");
  await charger.close();
  await until(() => hook.received.length === 1, 4000);
  await first.server.close({ force: true });
  await first.board.cleanup();
  assert.equal(
    readSnapshot(storage.bytes).parts.alerts.open[0].subject,
    "CP-KEEP",
  );

  const second = await alertNode(t, alerts, { store: { persist: storage } });
  await second.board.ready;
  const restored = await alertsOf(second.board);
  assert.deepEqual(
    restored.open.map((alert) => alert.subject),
    ["CP-KEEP"],
  );
  await new Promise((resolve) => setTimeout(resolve, 1500));
  assert.equal(
    hook.received.length,
    1,
    "no second alert.fired after the restart",
  );
  await chargerAt(t, second.endpoint, "CP-KEEP");
  await until(() => hook.received.length === 2, 4000);
  assert.equal(hook.received[1].payload.type, "alert.resolved");
});

test("P10: a webhook that never answers times out, and cleanup ends one in flight", async (t) => {
  const errors = [];
  const silent = await hookReceiver(t, () => {});
  const slow = await alertNode(t, {
    evaluateEveryMs: 1000,
    webhooks: [{ url: silent.url, timeoutMs: 200 }],
    onError: (error) => errors.push(error.message),
  });
  const timedOut = await jsonRequest(
    slow.board,
    "/api/alerts/webhooks/test",
    {},
  );
  assert.deepEqual((await timedOut.json()).results, [
    {
      origin: new URL(silent.url).origin,
      ok: false,
      error: "no answer within 200 ms",
    },
  ]);
  assert.equal(errors.length, 1);
  assert.match(
    errors[0],
    /webhook alert\.test to http:\/\/127\.0\.0\.1:\d+ failed: no answer within 200 ms/,
  );
  assert.ok(!errors[0].includes("secret-path"), "errors name the origin only");

  const held = await alertNode(t, {
    evaluateEveryMs: 1000,
    webhooks: [{ url: silent.url, timeoutMs: 30_000 }],
  });
  const pending = jsonRequest(held.board, "/api/alerts/webhooks/test", {});
  await until(() => silent.received.length === 2, 2000);
  const started = Date.now();
  await held.board.cleanup();
  assert.ok(
    Date.now() - started < 2000,
    "cleanup does not wait out the webhook timeout",
  );
  assert.deepEqual((await (await pending).json()).results, [
    {
      origin: new URL(silent.url).origin,
      ok: false,
      error: "the board closed",
    },
  ]);
});

test("P10: each board alerts only for chargers that are offline on every node", async (t) => {
  const adapter = new InMemoryAdapter();
  const alerts = { offline: { afterMs: 1000 }, evaluateEveryMs: 1000 };
  const a = createBoard({
    auth: { mode: "none" },
    cluster: { adapter, nodeName: "node-a", heartbeatMs: 1000 },
    alerts,
  });
  const aServer = new OCPPServer({
    protocols: ["ocpp1.6"],
    logging: false,
    pingIntervalMs: 0,
  });
  await aServer.setAdapter(adapter);
  aServer.plugin(a.plugin);
  const aEndpoint = `ws://127.0.0.1:${(await aServer.listen(0)).address().port}`;
  t.after(async () => {
    await aServer.close({ force: true });
    await a.cleanup();
  });
  const b = await clusterNode(t, adapter, "node-b");
  const moving = await chargerAt(t, aEndpoint, "CP-MOVED");
  const gone = await chargerAt(t, aEndpoint, "CP-GONE");
  await moving.close();
  await gone.close();
  await chargerAt(t, b.endpoint, "CP-MOVED");
  await until(
    async () => (await listed(a, "CP-MOVED"))?.node === "node-b",
    3000,
  );
  await until(async () => (await alertsOf(a)).open.length > 0, 4000);
  await new Promise((resolve) => setTimeout(resolve, 1100));
  assert.deepEqual(
    (await alertsOf(a)).open.map((alert) => alert.subject),
    ["CP-GONE"],
    "a charger online on another node is not offline",
  );
});

test("P10: a restored errorRate alert waits a whole window before it resolves", async (t) => {
  const storage = memorySnapshot();
  const alerts = {
    errorRate: { percent: 50, minAnswers: 2, windowMs: 60_000 },
    evaluateEveryMs: 1000,
  };
  const first = await alertNode(t, alerts, { store: { persist: storage } });
  const charger = await chargerAt(t, first.endpoint, "CP-ERR");
  await Promise.allSettled(
    [1, 2].map(() => charger.call("DataTransfer", { vendorId: "x" })),
  );
  await until(
    async () => (await alertsOf(first.board)).open.length === 1,
    4000,
  );
  await first.server.close({ force: true });
  await first.board.cleanup();

  const second = await alertNode(t, alerts, { store: { persist: storage } });
  await second.board.ready;
  await new Promise((resolve) => setTimeout(resolve, 1500));
  assert.deepEqual(
    (await alertsOf(second.board)).open.map((alert) => alert.rule),
    ["errorRate"],
    "an empty window right after a restart does not resolve it",
  );
});

test("P10: a webhook does not follow redirects", async (t) => {
  const target = await hookReceiver(t);
  const moved = await hookReceiver(t, (_request, response) =>
    response.writeHead(302, { location: target.url }).end(),
  );
  const { board } = await alertNode(t, {
    evaluateEveryMs: 1000,
    webhooks: [{ url: moved.url }],
    onError: () => {},
  });
  const [result] = (
    await (await jsonRequest(board, "/api/alerts/webhooks/test", {})).json()
  ).results;
  assert.equal(result.ok, false);
  assert.equal(
    target.received.length,
    0,
    "the redirect target is never called",
  );
});

test("P10: alert options are checked", () => {
  const cases = [
    [{ offline: {} }, /alerts.offline.afterMs must be at least 1000 ms/],
    [
      { evaluateEveryMs: 999 },
      /alerts.evaluateEveryMs must be at least 1000 ms/,
    ],
    [
      { errorRate: { percent: 0 } },
      /alerts.errorRate.percent must be above 0 and at most 100/,
    ],
    [
      { errorRate: { percent: 101 } },
      /alerts.errorRate.percent must be above 0 and at most 100/,
    ],
    [
      { errorRate: { percent: 10, minAnswers: 0 } },
      /alerts.errorRate.minAnswers must be a whole number of at least 1/,
    ],
    [
      { authFailures: { count: 1.5 } },
      /alerts.authFailures.count must be a whole number of at least 1/,
    ],
    [
      { webhooks: [{ url: "ftp://example.com/hook" }] },
      /alerts.webhooks\[0\].url must be an http: or https: URL/,
    ],
    [
      { webhooks: [{ url: "not a url" }] },
      /alerts.webhooks\[0\].url must be an http: or https: URL/,
    ],
    [
      { webhooks: [{ url: "https://example.com", secret: "" }] },
      /alerts.webhooks\[0\].secret must be a non-empty string/,
    ],
    [
      { webhooks: [{ url: "https://example.com", events: ["alert.lost"] }] },
      /alerts.webhooks\[0\].events must list/,
    ],
    [
      { webhooks: [{ url: "https://example.com", timeoutMs: 60_001 }] },
      /alerts.webhooks\[0\].timeoutMs must be above 0 and at most 60000/,
    ],
    [
      {
        webhooks: Array.from({ length: 17 }, () => ({
          url: "https://example.com",
        })),
      },
      /alerts.webhooks must be a list of at most 16/,
    ],
  ];
  cases.forEach(([alerts, message]) =>
    assert.throws(
      () => createBoard({ alerts }),
      message,
      JSON.stringify(alerts).slice(0, 80),
    ),
  );
});

async function batchNode(t, adapter, nodeName, options = {}) {
  const board = createBoard({
    auth: { mode: "none" },
    ...(adapter ? { cluster: { adapter, nodeName, heartbeatMs: 1000 } } : {}),
    ...options,
  });
  const server = new OCPPServer({
    protocols: ["ocpp1.6", "ocpp2.0.1"],
    logging: false,
    pingIntervalMs: 0,
  });
  if (adapter) await server.setAdapter(adapter);
  server.plugin(board.plugin);
  const http = await server.listen(0);
  await board.ready;
  t.after(async () => {
    await server.close({ force: true });
    await board.cleanup();
  });
  return { board, server, endpoint: `ws://127.0.0.1:${http.address().port}` };
}

async function stationAt(t, endpoint, identity, protocol, answer) {
  const client = new OCPPClient({
    endpoint,
    identity,
    protocols: [protocol ?? "ocpp1.6"],
    reconnect: false,
    logging: false,
  });
  client.handle("TriggerMessage", answer ?? (() => ({ status: "Accepted" })));
  t.after(() => client.close({ force: true }).catch(() => {}));
  await client.connect();
  return client;
}

const heartbeatBatch = (identities, extra = {}) => ({
  identities,
  method: "TriggerMessage",
  params: { requestedMessage: "Heartbeat" },
  protocols: ["ocpp1.6"],
  timeoutMs: 10_000,
  ...extra,
});

const batchOf = async (board, id) =>
  (await (await board.app.request("/api/commands/batches")).json()).find(
    (batch) => batch.id === id,
  );

test("P14: a batch reaches chargers on every node and skips the rest", async (t) => {
  const adapter = new InMemoryAdapter();
  const a = await batchNode(t, adapter, "node-a");
  const b = await clusterNode(t, adapter, "node-b");
  await stationAt(t, a.endpoint, "CP-LOCAL");
  await stationAt(t, a.endpoint, "CP-NEW", "ocpp2.0.1");
  const remote = await chargerAt(t, b.endpoint, "CP-REMOTE");
  remote.handle("TriggerMessage", () => ({ status: "Accepted" }));
  await until(
    async () => (await listed(a.board, "CP-REMOTE"))?.node === "node-b",
    3000,
  );
  const response = await jsonRequest(
    a.board,
    "/api/commands/batch",
    heartbeatBatch(["CP-LOCAL", "CP-REMOTE", "CP-NEW", "CP-NONE", "CP-LOCAL"]),
  );
  assert.equal(response.status, 202);
  const started = await response.json();
  assert.equal(started.status, "running");
  assert.equal(started.targets.length, 4, "a repeated identity is sent once");
  await until(
    async () => (await batchOf(a.board, started.id))?.status === "done",
    5000,
  );
  const done = await batchOf(a.board, started.id);
  assert.deepEqual(
    done.targets.map(({ identity, status, node, error }) => ({
      identity,
      status,
      node,
      error,
    })),
    [
      {
        identity: "CP-LOCAL",
        status: "succeeded",
        node: undefined,
        error: undefined,
      },
      {
        identity: "CP-REMOTE",
        status: "succeeded",
        node: "node-b",
        error: undefined,
      },
      {
        identity: "CP-NEW",
        status: "skipped",
        node: undefined,
        error: "Uses ocpp2.0.1",
      },
      {
        identity: "CP-NONE",
        status: "skipped",
        node: undefined,
        error: "Not connected",
      },
    ],
  );
  assert.deepEqual(done.targets[1].result, { status: "Accepted" });
  assert.ok(done.finishedAt);
});

test("P14: a batch sends to 10 chargers at a time, and Stop skips the ones not yet sent", async (t) => {
  const { board, endpoint } = await batchNode(t);
  const held = [];
  let inFlight = 0;
  let most = 0;
  const answer = () =>
    new Promise((resolve) => {
      inFlight += 1;
      most = Math.max(most, inFlight);
      held.push(() => {
        inFlight -= 1;
        resolve({ status: "Accepted" });
      });
    });
  const identities = Array.from({ length: 14 }, (_, index) => `CP-${index}`);
  await Promise.all(
    identities.map((identity) =>
      stationAt(t, endpoint, identity, "ocpp1.6", answer),
    ),
  );
  const started = await (
    await jsonRequest(board, "/api/commands/batch", heartbeatBatch(identities))
  ).json();
  await until(() => held.length === 10, 3000);
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(most, 10, "no more than 10 chargers at once");
  const second = await jsonRequest(
    board,
    "/api/commands/batch",
    heartbeatBatch(["CP-0"]),
  );
  assert.equal(second.status, 409, "one batch at a time");

  const stopped = await (
    await jsonRequest(board, `/api/commands/batches/${started.id}/stop`, {})
  ).json();
  assert.equal(stopped.status, "stopped");
  assert.equal(
    stopped.targets.filter((target) => target.status === "stopped").length,
    4,
  );
  held.forEach((release) => release());
  await until(
    async () => (await batchOf(board, started.id)).finishedAt !== undefined,
    3000,
  );
  const done = await batchOf(board, started.id);
  assert.equal(done.status, "stopped");
  assert.equal(
    done.targets.filter((target) => target.status === "succeeded").length,
    10,
    "chargers already sent to still get their answer",
  );
  assert.equal(held.length, 10, "stopped chargers never get the command");
  const missing = await jsonRequest(
    board,
    "/api/commands/batches/nope/stop",
    {},
  );
  assert.equal(missing.status, 404);
});

test("P14: a batch request is checked, and only an operator can send or stop one", async (t) => {
  const { board } = await batchNode(t);
  const bad = [
    heartbeatBatch([]),
    heartbeatBatch(Array.from({ length: 1001 }, (_, index) => `CP-${index}`)),
    heartbeatBatch(["CP-1"], { timeoutMs: 999 }),
    heartbeatBatch(["CP-1"], { protocols: [] }),
    heartbeatBatch(["CP-1"], { params: [] }),
    heartbeatBatch(["CP-1"], { method: "Not an action" }),
    heartbeatBatch([""]),
  ];
  const statuses = await Promise.all(
    bad.map(
      async (body) =>
        (await jsonRequest(board, "/api/commands/batch", body)).status,
    ),
  );
  assert.deepEqual(
    statuses,
    bad.map(() => 400),
  );

  const disabled = createBoard({
    auth: { mode: "none" },
    commandsEnabled: false,
  });
  t.after(() => disabled.cleanup());
  assert.equal(
    (
      await jsonRequest(
        disabled,
        "/api/commands/batch",
        heartbeatBatch(["CP-1"]),
      )
    ).status,
    403,
  );
  const detached = createBoard({ auth: { mode: "none" } });
  t.after(() => detached.cleanup());
  assert.equal(
    (
      await jsonRequest(
        detached,
        "/api/commands/batch",
        heartbeatBatch(["CP-1"]),
      )
    ).status,
    503,
  );

  const roles = createBoard({
    auth: {
      mode: "custom",
      validate: ({ username }) =>
        username === "viewer" ? { name: "Viewer", role: "viewer" } : false,
    },
  });
  t.after(() => roles.cleanup());
  const login = await jsonRequest(roles, "/api/auth/login", {
    username: "viewer",
  });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const sent = await jsonRequest(
    roles,
    "/api/commands/batch",
    heartbeatBatch(["CP-1"]),
    cookie,
  );
  const stop = await jsonRequest(
    roles,
    "/api/commands/batches/x/stop",
    {},
    cookie,
  );
  const read = await roles.app.request("/api/commands/batches", {
    headers: { cookie },
  });
  assert.deepEqual([sent.status, stop.status, read.status], [403, 403, 200]);
});

test("P14: batches survive a restart, and calls left open are failed", async (t) => {
  const storage = memorySnapshot();
  const first = await batchNode(t, null, null, { store: { persist: storage } });
  await stationAt(t, first.endpoint, "CP-KEEP");
  const started = await (
    await jsonRequest(
      first.board,
      "/api/commands/batch",
      heartbeatBatch(["CP-KEEP"]),
    )
  ).json();
  await until(
    async () => (await batchOf(first.board, started.id)).status === "done",
    3000,
  );
  await first.server.close({ force: true });
  await first.board.cleanup();
  const kept = await batchNode(t, null, null, { store: { persist: storage } });
  assert.equal(
    (await batchOf(kept.board, started.id)).targets[0].status,
    "succeeded",
  );

  const open = {
    id: "open-batch",
    timestamp: "2026-12-16T10:00:00.000Z",
    operator: "Operator",
    method: "TriggerMessage",
    params: { requestedMessage: "Heartbeat" },
    protocols: ["ocpp1.6"],
    timeoutMs: 30000,
    status: "running",
    targets: [
      { identity: "CP-1", protocol: "ocpp1.6", status: "pending" },
      { identity: "CP-2", protocol: "ocpp1.6", status: "queued" },
      {
        identity: "CP-3",
        protocol: "ocpp1.6",
        status: "succeeded",
        result: { status: "Accepted" },
      },
    ],
  };
  const restored = memorySnapshot();
  restored.bytes = snapshotOf(
    emptyDocument({
      parts: { batches: [open, { id: "broken", status: "done" }] },
    }),
  );
  const next = await batchNode(t, null, null, { store: { persist: restored } });
  const list = await (
    await next.board.app.request("/api/commands/batches")
  ).json();
  assert.deepEqual(
    list.map((batch) => batch.id),
    ["open-batch"],
    "a batch it cannot read is dropped",
  );
  assert.equal(list[0].status, "stopped");
  assert.ok(list[0].finishedAt);
  assert.deepEqual(
    list[0].targets.map(({ status, error }) => [status, error]),
    [
      ["failed", "The board restarted before the charger answered."],
      ["stopped", undefined],
      ["succeeded", undefined],
    ],
  );
  const accepted = await jsonRequest(
    next.board,
    "/api/commands/batch",
    heartbeatBatch(["CP-1"]),
  );
  assert.equal(
    accepted.status,
    202,
    "a restored batch does not block a new one",
  );
});

const putJson = (board, path, body, cookie) =>
  board.app.request(path, {
    method: "PUT",
    headers: {
      "content-type": "application/json",
      ...(cookie ? { cookie } : {}),
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const workspaceOf = async (board, cookie) =>
  (
    await board.app.request("/api/workspace", {
      headers: cookie ? { cookie } : {},
    })
  ).json();

const SETTINGS = {
  name: "  North depots  ",
  commandTimeoutMs: 60_000,
  timeZone: "utc",
  pinnedChargers: ["CP-1", "CP-2", "CP-1"],
};

test("P15: an operator changes the workspace settings, and everyone reads them", async (t) => {
  const board = createBoard({ auth: { mode: "none" } });
  t.after(() => board.cleanup());
  assert.deepEqual(await workspaceOf(board), {
    name: "OCPP WS IO",
    commandTimeoutMs: 30_000,
    timeZone: "local",
    pinnedChargers: [],
  });
  const saved = await putJson(board, "/api/workspace", SETTINGS);
  assert.equal(saved.status, 200);
  const expected = {
    name: "North depots",
    commandTimeoutMs: 60_000,
    timeZone: "utc",
    pinnedChargers: ["CP-1", "CP-2"],
  };
  assert.deepEqual(await saved.json(), expected, "trimmed and deduplicated");
  assert.deepEqual(await workspaceOf(board), expected);

  const bad = [
    { ...SETTINGS, name: " " },
    { ...SETTINGS, name: "x".repeat(61) },
    { ...SETTINGS, commandTimeoutMs: 999 },
    { ...SETTINGS, commandTimeoutMs: 120_001 },
    { ...SETTINGS, timeZone: "gmt" },
    {
      ...SETTINGS,
      pinnedChargers: Array.from({ length: 51 }, (_, i) => `CP-${i}`),
    },
    { ...SETTINGS, pinnedChargers: ["CP-1", 7] },
    { name: "Only a name" },
    [],
  ];
  const statuses = await Promise.all(
    bad.map(
      async (body) => (await putJson(board, "/api/workspace", body)).status,
    ),
  );
  assert.deepEqual(
    statuses,
    bad.map(() => 400),
  );
  assert.equal((await putJson(board, "/api/workspace", "{")).status, 400);
  assert.deepEqual(
    await workspaceOf(board),
    expected,
    "a refused change keeps the settings",
  );
});

test("P15: a viewer reads the workspace settings and cannot change them", async (t) => {
  const board = createBoard({
    auth: {
      mode: "custom",
      validate: ({ username }) =>
        username === "viewer" ? { name: "Viewer", role: "viewer" } : false,
    },
  });
  t.after(() => board.cleanup());
  const login = await jsonRequest(board, "/api/auth/login", {
    username: "viewer",
  });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  assert.equal((await workspaceOf(board, cookie)).name, "OCPP WS IO");
  assert.equal(
    (await putJson(board, "/api/workspace", SETTINGS, cookie)).status,
    403,
  );
  assert.equal((await putJson(board, "/api/workspace", SETTINGS)).status, 401);
});

test("P15: workspace settings are saved at once and survive a restart", async (t) => {
  const storage = memorySnapshot();
  const first = createBoard({
    auth: { mode: "none" },
    store: { persist: storage },
  });
  await first.ready;
  const savesBefore = storage.saves;
  await putJson(first, "/api/workspace", SETTINGS);
  assert.equal(
    storage.saves,
    savesBefore + 1,
    "the change is saved without waiting for the timer",
  );
  assert.equal(
    readSnapshot(storage.bytes).parts.workspace.name,
    "North depots",
  );
  await first.cleanup();
  const second = createBoard({
    auth: { mode: "none" },
    store: { persist: storage },
  });
  t.after(() => second.cleanup());
  await second.ready;
  assert.equal((await workspaceOf(second)).timeZone, "utc");
});

test("P15: a custom store with getWorkspace and setWorkspace keeps the settings", async (t) => {
  const warnings = [];
  const original = console.warn;
  console.warn = (message) => warnings.push(String(message));
  t.after(() => {
    console.warn = original;
  });
  const keeping = new CompressedMemoryStore();
  keeping.saved = { ...SETTINGS, name: "From the store", pinnedChargers: [] };
  keeping.getWorkspace = async () => keeping.saved;
  keeping.setWorkspace = async (settings) => {
    keeping.saved = settings;
  };
  const board = createBoard({ auth: { mode: "none" }, store: keeping });
  t.after(() => board.cleanup());
  await board.ready;
  assert.equal((await workspaceOf(board)).name, "From the store");
  await putJson(board, "/api/workspace", SETTINGS);
  assert.equal(keeping.saved.name, "North depots");

  const failing = new CompressedMemoryStore();
  failing.getWorkspace = async () => {
    throw new Error("db down");
  };
  failing.setWorkspace = async () => {
    throw new Error("db password rejected for user ops");
  };
  const broken = createBoard({ auth: { mode: "none" }, store: failing });
  t.after(() => broken.cleanup());
  await broken.ready;
  assert.equal(
    (await workspaceOf(broken)).name,
    "OCPP WS IO",
    "a failed load keeps the defaults",
  );
  const refused = await putJson(broken, "/api/workspace", SETTINGS);
  assert.equal(refused.status, 500);
  const body = await refused.json();
  assert.deepEqual(body, {
    error: "The store could not save the workspace settings",
  });
  assert.equal(
    (await workspaceOf(broken)).name,
    "OCPP WS IO",
    "a failed save keeps the settings",
  );
  assert.ok(
    warnings.some((line) =>
      line.includes("could not load the workspace settings: db down"),
    ),
  );
  assert.ok(
    warnings.some((line) =>
      line.includes(
        "could not save the workspace settings: db password rejected",
      ),
    ),
  );
});

const ROSTER = "ocpp-ws-board:roster";

/** A node that claims CP-G and answers each ask through `answer(ask)`. */
async function ghostNode(adapter, answer) {
  const ghost = { v: 1, node: "ghost", instance: "ghost-run" };
  const asks = [];
  await adapter.subscribe(ROSTER, (data) => {
    if (data?.type !== "ask" || data.to !== "ghost") return;
    asks.push(data);
    const reply = answer(data);
    if (reply !== undefined)
      void adapter.publish(ROSTER, {
        ...ghost,
        type: "answer",
        id: data.id,
        to: data.instance,
        answer: reply,
      });
  });
  await adapter.publish(ROSTER, {
    ...ghost,
    type: "snapshot",
    chargers: [
      {
        identity: "CP-G",
        protocol: "ocpp1.6",
        remoteAddress: "",
        connectedAt: new Date().toISOString(),
        securityProfile: 0,
      },
    ],
  });
  return asks;
}

test("P8g: a board shows the messages and meters of a charger on another node", async (t) => {
  const adapter = new InMemoryAdapter();
  const a = await clusterNode(t, adapter, "node-a");
  const b = await clusterNode(t, adapter, "node-b");
  b.server.on("client", (client) => {
    client.handle("BootNotification", () => ({
      status: "Accepted",
      currentTime: new Date().toISOString(),
      interval: 300,
    }));
    client.handle("MeterValues", () => ({}));
  });
  const charger = await chargerAt(t, b.endpoint, "CP-B");
  await charger.call("BootNotification", {
    chargePointVendor: "Acme",
    chargePointModel: "X1",
  });
  await charger.call("MeterValues", {
    connectorId: 1,
    meterValue: [
      {
        timestamp: new Date().toISOString(),
        sampledValue: [
          { value: "7.2", measurand: "Power.Active.Import", unit: "kW" },
        ],
      },
    ],
  });
  await waitFor(async () => (await listed(a.board, "CP-B"))?.remote === true);

  const own = await (await b.board.app.request("/api/connections/CP-B")).json();
  const detail = await a.board.app.request("/api/connections/CP-B");
  assert.equal(detail.status, 200);
  const body = await detail.json();
  assert.deepEqual(body.history, {
    node: "node-b",
    status: "answered",
    total: own.messages.length,
  });
  assert.deepEqual(
    body.messages.map((message) => message.id),
    own.messages.map((message) => message.id),
  );
  assert.ok(
    body.messages.some((message) => message.method === "MeterValues"),
    "node-b's MeterValues reach node-a",
  );

  const meters = await a.board.app.request("/api/connections/CP-B/meters");
  assert.equal(meters.status, 200);
  const report = await meters.json();
  assert.equal(report.node, "node-b");
  assert.equal(report.station.vendor, "Acme");
  assert.equal(
    report.connectors.find((connector) => connector.id === 1)?.powerKw,
    7.2,
  );
  const ownMeters = await (
    await b.board.app.request("/api/connections/CP-B/meters")
  ).json();
  assert.equal(
    ownMeters.node,
    undefined,
    "a local charger's figures name no node",
  );
  assert.equal(report.coverage.messages, ownMeters.coverage.messages);
});

test("P8g: answers are checked, a bad or missing answer shows as unanswered", async (t) => {
  const adapter = new InMemoryAdapter();
  const a = await clusterNode(t, adapter, "node-a");
  let answerWith;
  const asks = await ghostNode(adapter, () => answerWith);
  await waitFor(async () => (await listed(a.board, "CP-G"))?.node === "ghost");
  const detail = async () => {
    const started = Date.now();
    const body = await (
      await a.board.app.request("/api/connections/CP-G")
    ).json();
    return { body, ms: Date.now() - started };
  };
  const message = {
    id: "m-1",
    identity: "CP-G",
    direction: "IN",
    type: "CALL",
    method: "Heartbeat",
    messageId: "1",
    params: {},
    timestamp: "2026-12-16T10:00:00.000Z",
    protocol: "ocpp1.6",
    source: "ocpp-ws-io",
  };

  answerWith = {
    messages: [{ ...message, direction: "SIDEWAYS" }],
    total: 1,
    sessionData: {},
  };
  const malformed = await detail();
  assert.equal(malformed.body.history.status, "unanswered");
  assert.deepEqual(malformed.body.messages, []);
  assert.ok(malformed.ms < 1500, "a bad answer ends the wait at once");

  answerWith = {
    messages: [{ ...message, identity: "OTHER" }],
    total: 1,
    sessionData: {},
  };
  assert.equal((await detail()).body.history.status, "unanswered");

  answerWith = {
    messages: [message],
    total: 7,
    sessionData: { vendor: "Ghost" },
  };
  const good = await detail();
  assert.deepEqual(good.body.history, {
    node: "ghost",
    status: "answered",
    total: 7,
  });
  assert.deepEqual(good.body.messages, [message]);
  assert.deepEqual(good.body.sessionData, { vendor: "Ghost" });
  assert.deepEqual(asks.at(-1).question, {
    topic: "messages",
    identity: "CP-G",
  });

  const report = {
    identity: "CP-G",
    unit: "connector",
    station: null,
    connectors: [
      {
        id: 1,
        status: "Charging",
        errorCode: null,
        statusAt: null,
        powerKw: 7.2,
        powerSource: "measured",
        energyKwh: null,
        currentA: null,
        voltageV: null,
        socPercent: null,
        readAt: null,
        activeTransaction: null,
      },
    ],
    power: [
      { connector: 1, points: [{ t: "2026-12-16T10:00:00.000Z", kw: 7.2 }] },
    ],
    sessions: [],
    heatmap: {
      hours: ["2026-12-16T10:00:00.000Z"],
      rows: [{ connector: 1, kwh: [null] }],
    },
    coverage: { messages: 1, readings: 1, from: null, to: null },
  };
  const metersOf = () =>
    a.board.app.request("/api/connections/CP-G/meters?offset=-330");
  answerWith = {
    ...report,
    connectors: [{ ...report.connectors[0], powerKw: "7.2" }],
  };
  const meters = await metersOf();
  assert.equal(meters.status, 504);
  assert.match((await meters.json()).error, /node ghost did not answer/);
  answerWith = report;
  const answered = await metersOf();
  assert.equal(answered.status, 200);
  assert.deepEqual(await answered.json(), { ...report, node: "ghost" });
  assert.deepEqual(asks.at(-1).question, {
    topic: "meters",
    identity: "CP-G",
    offset: -330,
  });

  answerWith = undefined;
  const silent = await detail();
  assert.equal(silent.body.history.status, "unanswered");
  assert.ok(
    silent.ms >= 2500 && silent.ms < 6000,
    `a silent node is waited for about 3 s, took ${silent.ms} ms`,
  );
});

test("P8g: an answer holds the newest messages that fit in 1 MB", async (t) => {
  const adapter = new InMemoryAdapter();
  const a = await clusterNode(t, adapter, "node-a");
  const b = await clusterNode(t, adapter, "node-b");
  b.server.on("client", (client) =>
    client.handle("DataTransfer", () => ({ status: "Accepted" })),
  );
  const charger = await chargerAt(t, b.endpoint, "CP-B");
  const data = "x".repeat(30_000);
  await Array.from({ length: 60 }).reduce(
    (previous) =>
      previous.then(() =>
        charger.call("DataTransfer", { vendorId: "acme", data }),
      ),
    Promise.resolve(),
  );
  await waitFor(async () => (await listed(a.board, "CP-B"))?.remote === true);

  const own = await (await b.board.app.request("/api/connections/CP-B")).json();
  const body = await (
    await a.board.app.request("/api/connections/CP-B")
  ).json();
  assert.equal(body.history.status, "answered");
  assert.equal(body.history.total, 100);
  assert.ok(
    body.messages.length > 0 && body.messages.length < 100,
    `${body.messages.length} messages fit`,
  );
  assert.equal(body.messages[0].id, own.messages[0].id, "newest first");
  assert.ok(JSON.stringify(body.messages).length <= 1_000_000);
});

test("P8g: a board that closes stops waiting for answers", async (t) => {
  const adapter = new InMemoryAdapter();
  const a = await clusterNode(t, adapter, "node-a");
  const asks = await ghostNode(adapter, () => undefined);
  await waitFor(async () => (await listed(a.board, "CP-G"))?.node === "ghost");
  const asked = a.board.app.request("/api/connections/CP-G");
  await waitFor(async () => asks.length === 1);
  const started = Date.now();
  await a.board.cleanup();
  const body = await (await asked).json();
  assert.equal(body.history.status, "unanswered");
  assert.ok(Date.now() - started < 1000, "closing settles the open ask");
});

/** An in-memory stand-in for the Redis list commands the replay plugin uses. */
function replayRedis() {
  const lists = new Map();
  const list = (key) => lists.get(key) ?? [];
  const redis = {
    failing: false,
    rpush: async (key, ...values) => {
      lists.set(key, [...list(key), ...values]);
      return list(key).length;
    },
    lpush: async (key, ...values) => {
      lists.set(key, [...values, ...list(key)]);
      return list(key).length;
    },
    lpop: async (key) => {
      const [first, ...rest] = list(key);
      lists.set(key, rest);
      return first ?? null;
    },
    lrange: async (key, start, stop) => {
      if (redis.failing) throw new Error("connect ECONNREFUSED 127.0.0.1:6379");
      return list(key).slice(start, stop === -1 ? undefined : stop + 1);
    },
    lrem: async (key, _count, element) => {
      const index = list(key).indexOf(element);
      if (index === -1) return 0;
      lists.set(
        key,
        list(key).filter((_, at) => at !== index),
      );
      return 1;
    },
  };
  return redis;
}

/** Queues a command the way the plugin does for a charger no node has. */
async function queueFor(redis, identity, method, params, prefix) {
  const plugin = replayBufferPlugin({
    redis,
    ...(prefix === undefined ? {} : { prefix }),
  });
  await plugin.onClientNotFound({ identity, method, params, options: {} });
}

async function storedCharger(board, identity, status, minutesAgo) {
  const at = new Date(Date.now() - minutesAgo * 60_000).toISOString();
  await board.store.addConnection({
    identity,
    remoteAddress: "10.0.0.1",
    protocol: "ocpp1.6",
    status,
    securityProfile: 0,
    connectedAt: at,
    ...(status === "online" ? {} : { disconnectedAt: at }),
    sessionData: {},
  });
}

const replayOf = async (board, cookie) =>
  (
    await board.app.request("/api/replay-queue", {
      headers: cookie ? { cookie } : {},
    })
  ).json();

const discard = (board, identity, messageId, cookie) =>
  board.app.request(
    `/api/replay-queue/${encodeURIComponent(identity)}/${encodeURIComponent(messageId)}`,
    { method: "DELETE", headers: cookie ? { cookie } : {} },
  );

test("P9: the board lists commands queued for offline chargers, and an operator discards one", async (t) => {
  const redis = replayRedis();
  const board = createBoard({
    auth: { mode: "none" },
    replayBuffer: { redis, prefix: "q:" },
  });
  t.after(() => board.cleanup());
  await storedCharger(board, "CP-OLD", "offline", 120);
  await storedCharger(board, "CP-NEW", "offline", 1);
  await storedCharger(board, "CP-ON", "online", 5);
  const before = Date.now();
  await queueFor(redis, "CP-NEW", "UnlockConnector", { connectorId: 1 }, "q:");
  await queueFor(
    redis,
    "CP-NEW",
    "TriggerMessage",
    { requestedMessage: "Heartbeat" },
    "q:",
  );
  await queueFor(redis, "CP-OLD", "Reset", { type: "Soft" }, "q:");
  await queueFor(redis, "CP-ON", "ClearCache", {}, "q:");
  await queueFor(redis, "GHOST", "ClearCache", {}, "q:");
  await queueFor(redis, "CP-NEW", "ClearCache", {});

  const report = await replayOf(board);
  assert.equal(report.enabled, true);
  assert.equal(report.checked, 2, "online and unknown chargers are not read");
  assert.equal(report.limited, false);
  assert.deepEqual(
    report.queues.map((queue) => [
      queue.identity,
      queue.status,
      queue.commands.map((command) => command.method),
    ]),
    [
      ["CP-NEW", "offline", ["UnlockConnector", "TriggerMessage"]],
      ["CP-OLD", "offline", ["Reset"]],
    ],
    "newest outage first, oldest command first, only under the prefix",
  );
  const [unlock] = report.queues[0].commands;
  assert.deepEqual(unlock.params, { connectorId: 1 });
  assert.equal(unlock.attempts, 0);
  assert.ok(Date.parse(unlock.queuedAt) >= before - 1000);

  const removed = await discard(board, "CP-NEW", unlock.messageId);
  assert.equal(removed.status, 200);
  assert.deepEqual(await removed.json(), { removed: true });
  assert.deepEqual(
    (await replayOf(board)).queues[0].commands.map((command) => command.method),
    ["TriggerMessage"],
  );
  const again = await discard(board, "CP-NEW", unlock.messageId);
  assert.equal(again.status, 404);
  assert.match((await again.json()).error, /no longer queued/);
});

test("P9: roles, a board without the option, and Redis failures", async (t) => {
  const plain = createBoard({ auth: { mode: "none" } });
  t.after(() => plain.cleanup());
  assert.deepEqual(await replayOf(plain), {
    enabled: false,
    queues: [],
    checked: 0,
    limited: false,
  });
  assert.equal((await discard(plain, "CP-1", "m-1")).status, 404);

  const redis = replayRedis();
  const guarded = createBoard({
    auth: {
      mode: "custom",
      validate: ({ username }) =>
        username === "viewer" ? { name: "Viewer", role: "viewer" } : false,
    },
    replayBuffer: { redis },
  });
  t.after(() => guarded.cleanup());
  const login = await jsonRequest(guarded, "/api/auth/login", {
    username: "viewer",
  });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  assert.equal((await replayOf(guarded, cookie)).enabled, true);
  assert.equal((await discard(guarded, "CP-1", "m-1", cookie)).status, 403);
  assert.equal((await discard(guarded, "CP-1", "m-1")).status, 401);

  const readOnly = createBoard({
    auth: { mode: "none" },
    commandsEnabled: false,
    replayBuffer: { redis },
  });
  t.after(() => readOnly.cleanup());
  assert.equal((await discard(readOnly, "CP-1", "m-1")).status, 403);

  const board = createBoard({
    auth: { mode: "none" },
    replayBuffer: { redis },
  });
  t.after(() => board.cleanup());
  assert.equal(
    (await discard(board, "x".repeat(256), "m-1")).status,
    400,
    "an over-long identity",
  );
  await storedCharger(board, "CP-1", "offline", 1);
  redis.failing = true;
  const warnings = [];
  t.mock.method(console, "warn", (message) => warnings.push(message));
  assert.deepEqual(await replayOf(board), {
    enabled: true,
    queues: [],
    checked: 0,
    limited: false,
    error: "The board could not read the replay queues from Redis",
  });
  const failed = await discard(board, "CP-1", "m-1");
  assert.equal(failed.status, 502);
  assert.equal((await failed.json()).error, "The board could not reach Redis");
  assert.equal(warnings.length, 2);
  assert.ok(warnings.every((warning) => /ECONNREFUSED/.test(warning)));
});

test("P9: a long list of offline chargers is read up to 200, newest outage first", async (t) => {
  const redis = replayRedis();
  const board = createBoard({
    auth: { mode: "none" },
    replayBuffer: { redis },
  });
  t.after(() => board.cleanup());
  await Array.from({ length: 205 }, (_, index) => index).reduce(
    (previous, index) =>
      previous.then(() =>
        storedCharger(board, `CP-${index}`, "offline", 205 - index),
      ),
    Promise.resolve(),
  );
  await queueFor(redis, "CP-0", "Reset", { type: "Soft" });
  await queueFor(redis, "CP-204", "Reset", { type: "Soft" });

  const report = await replayOf(board);
  assert.equal(report.checked, 200);
  assert.equal(report.limited, true);
  assert.deepEqual(
    report.queues.map((queue) => queue.identity),
    ["CP-204"],
    "the oldest outages are past the limit, whatever the store's order",
  );
});

test("P16: GET /api/cluster reports single-node chargers, activity without double counting, and auth", async (t) => {
  const guarded = createBoard({ auth: { mode: "token", token: "secret-16" } });
  t.after(() => guarded.cleanup());
  assert.equal((await guarded.app.request("/api/cluster")).status, 401);

  const board = createBoard({ auth: { mode: "none" } });
  t.after(() => board.cleanup());
  const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
  server.plugin(board.plugin);
  t.after(() => server.close({ force: true }).catch(() => {}));
  const httpServer = await server.listen(0);
  const endpoint = `ws://127.0.0.1:${httpServer.address().port}`;

  const cp1 = await chargerAt(t, endpoint, "CP-SOLO-1");
  cp1.handle("TriggerMessage", () => ({ status: "Accepted" }));
  const cp2 = await chargerAt(t, endpoint, "CP-SOLO-2");
  await cp2.close({ force: true });
  await board.plugin.flush();

  await jsonRequest(board, "/api/commands", {
    identity: "CP-SOLO-1",
    protocol: "ocpp1.6",
    method: "TriggerMessage",
    params: { requestedMessage: "Heartbeat" },
    timeoutMs: 5000,
  });
  await board.store.addMessage({
    id: "synthetic-err-1",
    identity: "CP-SOLO-1",
    direction: "IN",
    type: "CALLERROR",
    method: "StatusNotification",
    messageId: "err-1",
    timestamp: new Date().toISOString(),
    protocol: "ocpp1.6",
    source: "ocpp-ws-io",
  });

  const graph = await (await board.app.request("/api/cluster")).json();
  assert.equal(graph.clustered, false);
  assert.equal(graph.localNode, "local");
  assert.equal(graph.offlineChargers, 1);
  assert.deepEqual(graph.rosterLinks, []);
  assert.equal(graph.nodes.length, 1);
  assert.deepEqual(
    graph.nodes[0].chargers.map((c) => c.identity),
    ["CP-SOLO-1"],
  );
  const solo = graph.nodes[0].chargers[0];
  assert.equal(solo.activity.outbound, 1);
  assert.equal(solo.activity.inbound, 2);
  assert.equal(solo.activity.errors, 1);
  assert.equal(solo.activity.recentMessages, 3);
  assert.equal(solo.activity.totalMessages, 3);
  assert.equal(graph.nodes[0].recentMessages, 3);

  await cp1.close({ force: true });
  await board.plugin.flush();
  const purge = await board.app.request("/api/connections/CP-SOLO-1/purge", {
    method: "POST",
  });
  assert.equal(purge.status, 200);
  const afterPurge = await (await board.app.request("/api/cluster")).json();
  assert.equal(afterPurge.nodes[0].chargers.length, 0);
});

test("P16: GET /api/cluster reports each node, charger activity across boards, roster links, and ignores bad peer activity", async (t) => {
  const adapter = new InMemoryAdapter();
  const a = await clusterNode(t, adapter, "node-a");
  const b = await clusterNode(t, adapter, "node-b");

  const cpA = await chargerAt(t, a.endpoint, "CP-A");
  cpA.handle("Heartbeat", () => ({ currentTime: new Date().toISOString() }));
  const cpB = await chargerAt(t, b.endpoint, "CP-B");
  cpB.handle("TriggerMessage", () => ({ status: "Accepted" }));
  await a.board.plugin.flush();
  await b.board.plugin.flush();

  await jsonRequest(a.board, "/api/commands", {
    identity: "CP-B",
    protocol: "ocpp1.6",
    method: "TriggerMessage",
    params: { requestedMessage: "Heartbeat" },
    timeoutMs: 5000,
  });
  await b.board.plugin.flush();

  // Wait for node-b's next roster snapshot carrying CP-B's activity.
  await waitFor(async () => {
    const graph = await (await a.board.app.request("/api/cluster")).json();
    const peer = graph.nodes.find((n) => n.node === "node-b");
    const remote = peer?.chargers.find((c) => c.identity === "CP-B");
    return (remote?.activity.recentMessages ?? 0) >= 2;
  });

  // Untrusted peer with malformed activity keeps the charger but zeros the counts.
  await adapter.publish("ocpp-ws-board:roster", {
    v: 1,
    node: "node-c",
    instance: "node-c-run",
    type: "snapshot",
    chargers: [
      {
        identity: "CP-C",
        protocol: "ocpp2.0.1",
        remoteAddress: "",
        connectedAt: "2026-01-01T00:00:00.000Z",
        securityProfile: 0,
        activity: {
          recentMessages: -5,
          inbound: "lots",
          outbound: 0,
          errors: 0,
          totalMessages: 0,
          lastMessageAt: null,
        },
      },
    ],
  });

  const graph = await (await a.board.app.request("/api/cluster")).json();
  assert.equal(graph.clustered, true);
  assert.equal(graph.localNode, "node-a");
  assert.deepEqual(
    graph.nodes.map((n) => n.node),
    ["node-a", "node-b", "node-c"],
  );
  const nodeB = graph.nodes.find((n) => n.node === "node-b");
  assert.equal(nodeB.local, false);
  assert.ok(nodeB.recentMessages >= 2);
  const remoteB = nodeB.chargers.find((c) => c.identity === "CP-B");
  assert.equal(remoteB.remote, true);
  assert.equal(remoteB.activity.outbound, 1);
  assert.equal(remoteB.activity.inbound, 1);
  const nodeC = graph.nodes.find((n) => n.node === "node-c");
  assert.equal(nodeC.chargers[0].identity, "CP-C");
  assert.equal(nodeC.chargers[0].activity.recentMessages, 0);

  const linkToB = graph.rosterLinks.find((link) => link.to === "node-b");
  assert.equal(linkToB.from, "node-a");
  assert.ok(linkToB.recentMessages >= 2);
  assert.ok(linkToB.receivedTotal >= 1);
  assert.ok(linkToB.sentTotal >= 1);
});
