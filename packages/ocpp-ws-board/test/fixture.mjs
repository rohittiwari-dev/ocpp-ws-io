import { once } from "node:events";
import { createServer } from "node:http";
import { InMemoryAdapter, OCPPClient, OCPPServer } from "ocpp-ws-io";
import { replayBufferPlugin } from "ocpp-ws-io/plugins";
import { OCPPProtocolProxy, OcppWsIoAdapter, presets } from "ocpp-ws-io/proxy";
import { createBoard, expressAdapter } from "../dist/index.js";

/** The Redis list commands the replay plugin and the board use, in memory. */
function replayRedis() {
  const lists = new Map();
  const list = (key) => lists.get(key) ?? [];
  return {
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
    lrange: async (key, start, stop) =>
      list(key).slice(start, stop === -1 ? undefined : stop + 1),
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
}

/** Synthetic records exist only in this test fixture, never in the shipped UI. */
export async function startFixture() {
  const redis = replayRedis();
  // Not registered on a server: it only writes the queue the board reads.
  const replay = replayBufferPlugin({ redis });
  for (const [identity, method, params] of [
    ["Riverside-02", "UnlockConnector", { connectorId: 1 }],
    ["Riverside-02", "TriggerMessage", { requestedMessage: "Heartbeat" }],
    ["Meridian-07", "ClearCache", {}],
  ])
    await replay.onClientNotFound({ identity, method, params, options: {} });
  // Two nodes on one adapter, as two processes share Redis.
  const cluster = new InMemoryAdapter();
  const hook = { received: [] };
  const hookServer = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
    });
    request.on("end", () => {
      hook.received.push({
        headers: request.headers,
        payload: JSON.parse(body),
      });
      response.writeHead(204).end();
    });
  });
  hookServer.listen(0, "127.0.0.1");
  await once(hookServer, "listening");
  const board = expressAdapter({
    basePath: "/ops/board",
    cluster: { adapter: cluster, nodeName: "core-1", heartbeatMs: 1000 },
    replayBuffer: { redis },
    alerts: {
      offline: { afterMs: 1000 },
      evaluateEveryMs: 1000,
      webhooks: [
        {
          url: `http://127.0.0.1:${hookServer.address().port}/alerts`,
          secret: "fixture-secret",
        },
      ],
    },
    auth: {
      mode: "custom",
      validate: ({ username, password }) => {
        if (username === "preview" && password === "preview")
          return { name: "Synthetic preview" };
        if (username === "viewer" && password === "viewer")
          return { name: "Viewer", role: "viewer" };
        return false;
      },
    },
  });
  const core = new OCPPServer({
    protocols: ["ocpp1.6", "ocpp2.0.1", "ocpp2.1"],
    logging: false,
  });
  await core.setAdapter(cluster);
  core.plugin(board.plugin);
  const coreHttp = await core.listen(0);
  const edgeBoard = createBoard({
    auth: { mode: "none" },
    // No adapter: the board reads the edge server's own (P8f).
    cluster: { nodeName: "edge-2", heartbeatMs: 1000 },
  });
  const edge = new OCPPServer({ protocols: ["ocpp2.0.1"], logging: false });
  await edge.setAdapter(cluster);
  edge.plugin(edgeBoard.plugin);
  const edgeHttp = await edge.listen(0);
  await Promise.all([board.ready, edgeBoard.ready]);
  const depot = new OCPPClient({
    identity: "Depot-21",
    protocols: ["ocpp2.0.1"],
    endpoint: `ws://127.0.0.1:${edgeHttp.address().port}`,
    logging: false,
    reconnect: false,
  });
  depot.handle("TriggerMessage", () => ({ status: "Accepted" }));
  const displays = [];
  depot.handle("SetDisplayMessage", ({ params }) => {
    displays.push(params);
    return { status: "Accepted" };
  });
  await depot.connect();
  const client = new OCPPClient({
    identity: "Harbor-01",
    protocols: ["ocpp1.6"],
    endpoint: `ws://127.0.0.1:${coreHttp.address().port}`,
    logging: false,
    reconnect: false,
  });
  client.handle("TriggerMessage", () => ({ status: "Accepted" }));
  await client.connect();
  await board.plugin.flush();
  const names = [
    "Riverside-02",
    "Northgate-03",
    "Parkside-04",
    "Terminal-05",
    "Westhaven-06",
    "Meridian-07",
    "Oakfield-08",
    "Central-09",
    "Southbank-10",
    "Greenway-11",
    "Lakeside-12",
    "Station-13",
    "Station-14",
    "Station-15",
    "Station-16",
  ];
  for (const [index, identity] of names.entries())
    await board.store.addConnection({
      identity,
      remoteAddress: `10.42.0.${index + 12}`,
      protocol: ["ocpp1.6", "ocpp2.0.1", "ocpp2.1"][index % 3],
      status: index % 5 === 0 ? "offline" : "online",
      securityProfile: index % 4,
      connectedAt: new Date(Date.now() - (index + 1) * 3600000).toISOString(),
      sessionData: { fixture: true },
      errorCount: index % 4 === 0 ? index + 1 : 0,
    });
  for (let index = 0; index < 28; index++)
    await board.store.addMessage({
      id: `fixture-${index}`,
      identity: index % 2 ? "Harbor-01" : "Riverside-02",
      direction: index % 2 ? "OUT" : "IN",
      type: index % 7 === 0 ? "CALLERROR" : index % 2 ? "CALLRESULT" : "CALL",
      method: ["Heartbeat", "StatusNotification", "MeterValues"][index % 3],
      messageId: `exchange-${Math.floor(index / 2)}`,
      timestamp: new Date(Date.now() - index * 10000).toISOString(),
      latencyMs: index % 2 ? 24 + index : undefined,
      params: { status: "Accepted", fixture: true },
      protocol: "ocpp1.6",
      source: "ocpp-ws-io",
    });
  // Two CALLs the server sent, for the compare and "Open in Command Center"
  // checks: B changes connectorId and the first limit, and adds a period.
  const profile = (connectorId, periods) => ({
    connectorId,
    csChargingProfiles: {
      chargingProfileId: 7,
      stackLevel: 0,
      chargingProfilePurpose: "TxDefaultProfile",
      chargingProfileKind: "Absolute",
      chargingSchedule: {
        chargingRateUnit: "A",
        chargingSchedulePeriod: periods,
      },
    },
  });
  for (const [index, params] of [
    profile(1, [{ startPeriod: 0, limit: 16 }]),
    profile(2, [
      { startPeriod: 0, limit: 32 },
      { startPeriod: 3600, limit: 10 },
    ]),
  ].entries())
    await board.store.addMessage({
      id: `profile-${index}`,
      identity: "Harbor-01",
      direction: "OUT",
      type: "CALL",
      method: "SetChargingProfile",
      messageId: `profile-${index}`,
      timestamp: new Date(Date.now() - (index + 1) * 5000).toISOString(),
      params,
      protocol: "ocpp1.6",
      source: "ocpp-ws-io",
    });
  // Meters for Harbor-01 (OCPP 1.6): a finished 11 kW session on connector 2
  // and a 7 kW session still running on connector 1, read every 10 minutes.
  const minutesAgo = (minutes) =>
    new Date(Date.now() - minutes * 60000).toISOString();
  let meterSeq = 0;
  const fromHarbor = (method, params, minutes, extra = {}) =>
    board.store.addMessage({
      id: `meter-${++meterSeq}`,
      identity: "Harbor-01",
      direction: "IN",
      type: "CALL",
      method,
      messageId: `meter-${meterSeq}`,
      timestamp: minutesAgo(minutes),
      params,
      protocol: "ocpp1.6",
      source: "ocpp-ws-io",
      ...extra,
    });
  await fromHarbor(
    "BootNotification",
    {
      chargePointVendor: "Harbor Charging",
      chargePointModel: "HC-22 Duo",
      chargePointSerialNumber: "HC22-0417",
      firmwareVersion: "4.2.1",
    },
    480,
  );
  for (const [connectorId, status, minutes] of [
    [0, "Available", 479],
    [2, "Available", 239],
    [1, "Charging", 119],
  ])
    await fromHarbor(
      "StatusNotification",
      { connectorId, status, errorCode: "NoError" },
      minutes,
    );
  const session = async (
    connectorId,
    transactionId,
    startMinutes,
    endMinutes,
    meterStart,
    kwAt,
  ) => {
    await fromHarbor(
      "StartTransaction",
      {
        connectorId,
        idTag: `TAG-${transactionId}`,
        meterStart,
        timestamp: minutesAgo(startMinutes),
      },
      startMinutes,
      { messageId: `start-${transactionId}` },
    );
    await fromHarbor(
      "StartTransaction",
      { transactionId, idTagInfo: { status: "Accepted" } },
      startMinutes,
      {
        direction: "OUT",
        type: "CALLRESULT",
        messageId: `start-${transactionId}`,
      },
    );
    let wh = meterStart;
    for (
      let minutes = startMinutes - 10;
      minutes >= Math.max(endMinutes, 1);
      minutes -= 10
    ) {
      const kw = kwAt(startMinutes - minutes);
      wh += Math.round((kw * 1000 * 10) / 60);
      await fromHarbor(
        "MeterValues",
        {
          connectorId,
          transactionId,
          meterValue: [
            {
              timestamp: minutesAgo(minutes),
              sampledValue: [
                { value: String(wh), unit: "Wh" },
                {
                  value: String(Math.round(kw * 1000)),
                  measurand: "Power.Active.Import",
                  unit: "W",
                },
                {
                  value: ((kw * 1000) / 230 / 3).toFixed(1),
                  measurand: "Current.Import",
                  phase: "L1",
                  unit: "A",
                },
                {
                  value: "231",
                  measurand: "Voltage",
                  phase: "L1-N",
                  unit: "V",
                },
                {
                  value: String(
                    Math.min(95, 30 + Math.round((startMinutes - minutes) / 3)),
                  ),
                  measurand: "SoC",
                  location: "EV",
                  unit: "Percent",
                },
              ],
            },
          ],
        },
        minutes,
      );
    }
    if (endMinutes > 0)
      await fromHarbor(
        "StopTransaction",
        {
          transactionId,
          meterStop: wh,
          timestamp: minutesAgo(endMinutes),
          reason: "EVDisconnected",
        },
        endMinutes,
      );
  };
  await session(2, 1001, 420, 240, 52000, (elapsed) =>
    elapsed < 120 ? 11 : 11 - (elapsed - 120) / 10,
  );
  await session(1, 1002, 120, 0, 18500, (elapsed) =>
    elapsed < 20 ? 3.6 : 7.2,
  );
  await board.store.addSecurityEvent({
    id: "security-fixture",
    category: "AUTH_FAILED",
    identity: "Northgate-03",
    message: "Authentication failed",
    severity: "high",
    details: { fixture: true },
    timestamp: new Date().toISOString(),
  });
  await board.store.addError({
    id: "error-fixture",
    category: "BAD_MESSAGE",
    identity: "Harbor-01",
    message: "Malformed OCPP frame",
    timestamp: new Date().toISOString(),
  });
  await board.store.addSystemEvent({
    id: "system-fixture",
    type: "BACKPRESSURE",
    identity: "Harbor-01",
    message: "Send buffer: 524288 bytes",
    details: { bufferedAmount: 524288 },
    timestamp: new Date().toISOString(),
  });
  // A 1.6 charger behind the protocol proxy, in front of a 2.1 CSMS: one
  // finished transaction, one running, and a translation error.
  const csms = new OCPPServer({ protocols: ["ocpp2.1"], logging: false });
  csms.on("client", (peer) => {
    peer.handle("TransactionEvent", () => ({
      idTokenInfo: { status: "Accepted" },
    }));
  });
  const csmsHttp = await csms.listen(0);
  const proxy = new OCPPProtocolProxy({
    upstreamEndpoint: `ws://127.0.0.1:${csmsHttp.address().port}`,
    upstreamProtocol: "ocpp2.1",
    middlewares: [board.proxyMiddleware],
  });
  proxy.translate(presets.ocpp16_to_ocpp21);
  board.connectProxy(proxy);
  const proxyAdapter = new OcppWsIoAdapter({ port: 0, protocols: ["ocpp1.6"] });
  await proxy.listenOnAdapter(proxyAdapter);
  const bridged = new OCPPClient({
    identity: "Bridge-16",
    protocols: ["ocpp1.6"],
    endpoint: `ws://127.0.0.1:${proxyAdapter.httpServer.address().port}`,
    logging: false,
    reconnect: false,
  });
  await bridged.connect();
  const meter = (transactionId, value) =>
    bridged.call("MeterValues", {
      connectorId: 1,
      transactionId,
      meterValue: [
        {
          timestamp: new Date().toISOString(),
          sampledValue: [{ value: String(value) }],
        },
      ],
    });
  const first = await bridged.call("StartTransaction", {
    connectorId: 1,
    idTag: "BRIDGE-TAG",
    meterStart: 500,
    timestamp: new Date().toISOString(),
  });
  await meter(first.transactionId, 900);
  await bridged.call("StopTransaction", {
    transactionId: first.transactionId,
    meterStop: 1400,
    timestamp: new Date().toISOString(),
    reason: "EVDisconnected",
  });
  const second = await bridged.call("StartTransaction", {
    connectorId: 2,
    idTag: "BRIDGE-TAG",
    meterStart: 2000,
    timestamp: new Date().toISOString(),
  });
  await meter(second.transactionId, 2600);
  proxy.emit(
    "translationError",
    new Error("No mapper for ocpp1.6:DataTransfer vendor Acme"),
    { type: 2, messageId: "fixture-x", action: "DataTransfer", payload: {} },
    {
      identity: "Bridge-16",
      sourceProtocol: "ocpp1.6",
      targetProtocol: "ocpp2.1",
    },
  );
  // Like a real host app: only the mount path reaches the board.
  const http = createServer((req, res) => {
    if (req.url !== "/ops/board" && !req.url?.startsWith("/ops/board/")) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Host app: not found");
      return;
    }
    req.url = req.url.slice("/ops/board".length) || "/";
    void board.handler(req, res);
  });
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  return {
    url: `http://127.0.0.1:${http.address().port}/ops/board`,
    board,
    core,
    cluster,
    depot,
    client,
    hook,
    displays,
    close: async () => {
      await bridged.close({ force: true });
      await proxy.close();
      await csms.close({ force: true });
      await client.close({ force: true });
      await core.close({ force: true });
      await depot.close({ force: true });
      await edge.close({ force: true });
      await edgeBoard.cleanup();
      await board.cleanup();
      http.closeAllConnections();
      await new Promise((resolve) => http.close(resolve));
      hookServer.closeAllConnections();
      await new Promise((resolve) => hookServer.close(resolve));
    },
  };
}
