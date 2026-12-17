import { InMemoryAdapter, OCPPServer } from "ocpp-ws-io";
import type { OCPPProtocolProxy } from "ocpp-ws-io/proxy";
import type { SmartChargingEngine } from "ocpp-ws-io/smart-charge";
import type {
  AlertRecord,
  AlertRule,
  AlertsInfo,
  AuthResult,
  BatchTarget,
  BoardAlertEvent,
  BoardAlertOptions,
  BoardEnvironment,
  BoardIncomingMessage,
  BoardPersistOptions,
  BoardSnapshotStorage,
  BoardStorageAdapter,
  BoardWebhookPayload,
  ChargerActivity,
  ChargerMeters,
  ClusterGraph,
  ClusterGraphCharger,
  ClusterGraphNode,
  ClusterInfo,
  ClusterRosterLink,
  CommandBatch,
  CommandBatchRequest,
  ConnectionRecord,
  JsonValue,
  RemoteHistory,
  ReplayQueueReport,
  WorkspaceSettings,
} from "../dist/index.js";
import { createBoard, expressAdapter, fileSnapshot } from "../dist/index.js";
export function verifyBindings(
  store: BoardStorageAdapter,
  engine: SmartChargingEngine,
  proxy: OCPPProtocolProxy,
) {
  const board = createBoard({ auth: { mode: "none" }, store });
  const _boardWithOptions = createBoard({
    auth: { mode: "none" },
    store: {
      maxMessages: 5000,
      maxProxyEvents: 1000,
      maxSmartChargeHistory: 500,
    },
  });
  new OCPPServer({ protocols: ["ocpp1.6"] }).plugin(board.plugin);
  new OCPPServer({ protocols: ["ocpp2.0.1"] }).plugin(board.plugin);
  new OCPPServer({ protocols: ["ocpp2.1"] }).plugin(board.plugin);
  board.connectSmartCharge(engine)();
  board.connectProxy(proxy)();
  const data: JsonValue = { station: "CP", values: [1, true, null] };
  return data;
}

// BX9: the types expressAdapter() returns are exported, so an app that emits
// declarations can export its board.
export function verifyAdapterTypes(): {
  handler: (
    req: BoardIncomingMessage,
    res: import("node:http").ServerResponse,
  ) => Promise<void>;
  user: BoardEnvironment["Variables"]["user"];
} {
  const board = expressAdapter({ auth: { mode: "none" } });
  return {
    handler: board.handler,
    user: { name: "admin", role: "operator" },
  };
}

// P6: a validate written before roles still compiles; a role must be known.
export function verifyAuthResultRoles(): AuthResult[] {
  return [
    false,
    { name: "legacy" },
    { id: "u1", name: "viewer", role: "viewer" },
    { name: "operator", role: "operator" },
    // @ts-expect-error "admin" is not a board role
    { name: "typo", role: "admin" },
  ];
}

export async function verifyPersistOptions() {
  const storage: BoardSnapshotStorage = fileSnapshot("./board.snapshot");
  const persist: BoardPersistOptions = {
    ...storage,
    intervalMs: 30_000,
    onError: (error: Error) => error.message,
  };
  const board = createBoard({ store: { maxMessages: 5000, persist } });
  const ready: Promise<void> = board.ready;
  await ready;
  const closed: Promise<void> = board.cleanup();
  await closed;
  createBoard({
    store: {
      persist: {
        load: () => null,
        save: (snapshot: Uint8Array) => void snapshot.byteLength,
      },
    },
  });
}

export function verifyClusterOptions(record: ConnectionRecord) {
  const adapter = new InMemoryAdapter();
  const board = createBoard({
    cluster: {
      adapter,
      nodeName: "edge-2",
      heartbeatMs: 5000,
      onError: (error: Error) => console.warn(error.message),
    },
  });
  const ready: Promise<void> = board.ready;
  // Without an adapter, the board reads the server's own.
  createBoard({ cluster: { nodeName: "edge-2" } });
  createBoard({ cluster: {} });
  // @ts-expect-error the adapter needs publish, subscribe and unsubscribe
  createBoard({ cluster: { adapter: { publish: adapter.publish } } });
  // @ts-expect-error the node name is a string
  createBoard({ cluster: { adapter, nodeName: 2 } });
  const node: string | undefined = record.node;
  const remote: boolean | undefined = record.remote;
  const info: ClusterInfo = {
    node: "core-1",
    listening: true,
    duplicateNodeName: false,
    nodes: [],
  };
  const peers: number[] = info.nodes.map((peer) => peer.chargers);
  return { ready, node, remote, peers };
}

export function verifyAlertOptions(
  info: AlertsInfo,
  payload: BoardWebhookPayload,
) {
  const alerts: BoardAlertOptions = {
    offline: { afterMs: 300_000 },
    errorRate: { percent: 20, windowMs: 60_000, minAnswers: 10 },
    authFailures: { count: 5 },
    webhooks: [
      {
        url: "https://hooks.example.com/board",
        secret: "s",
        events: ["alert.fired"],
        timeoutMs: 2000,
      },
    ],
    evaluateEveryMs: 10_000,
    onError: (error: Error) => console.warn(error.message),
  };
  createBoard({ alerts });
  // @ts-expect-error offline needs afterMs
  createBoard({ alerts: { offline: {} } });
  createBoard({
    alerts: {
      // @ts-expect-error an unknown webhook event
      webhooks: [{ url: "https://x", events: ["alert.lost"] }],
    },
  });
  const rules: AlertRule[] = info.open.map((alert: AlertRecord) => alert.rule);
  const origins: string[] = info.webhooks.map((hook) => hook.origin);
  const event: BoardAlertEvent | "alert.test" = payload.type;
  return { rules, origins, event };
}

export function verifyBatchTypes(batch: CommandBatch): CommandBatchRequest {
  const target: BatchTarget | undefined = batch.targets[0];
  const where: string = target?.node ?? "this node";
  const status: "running" | "done" | "stopped" = batch.status;
  // @ts-expect-error a batch target has no "cancelled" status
  const wrong: BatchTarget["status"] = "cancelled";
  return {
    identities: batch.targets.map((entry) => entry.identity),
    method: batch.method,
    params: batch.params,
    protocols: batch.protocols,
    timeoutMs: batch.timeoutMs,
    ...{ where, status, wrong },
  };
}

export function verifyWorkspaceStore(store: BoardStorageAdapter) {
  const settings: WorkspaceSettings = {
    name: "North depots",
    commandTimeoutMs: 60_000,
    timeZone: "utc",
    pinnedChargers: ["CP-1"],
  };
  // @ts-expect-error the time zone is local or utc
  const wrong: WorkspaceSettings = { ...settings, timeZone: "Europe/Berlin" };
  const keeping: BoardStorageAdapter = {
    ...store,
    getWorkspace: async () => settings,
    setWorkspace: async (next: WorkspaceSettings) => {
      settings.name = next.name;
    },
  };
  createBoard({ store: keeping });
  return wrong;
}

export function verifyRemoteHistory(meters: ChargerMeters) {
  const history: RemoteHistory = {
    node: "node-b",
    status: "unanswered",
    total: 0,
  };
  // @ts-expect-error the status is answered or unanswered
  const wrong: RemoteHistory = { ...history, status: "late" };
  const node: string | undefined = meters.node;
  return [history, wrong, node];
}

export function verifyReplayOptions(report: ReplayQueueReport) {
  const redis = {
    lrange: async (_key: string, _start: number, _stop: number) => [""],
    lrem: async (_key: string, _count: number, _element: string) => 1,
  };
  createBoard({ replayBuffer: { redis, prefix: "q:" } });
  // @ts-expect-error discarding needs lrem
  createBoard({ replayBuffer: { redis: { lrange: redis.lrange } } });
  const queuedAt: string | null | undefined =
    report.queues[0]?.commands[0]?.queuedAt;
  return queuedAt;
}

export function verifyClusterGraphTypes(graph: ClusterGraph) {
  const node: ClusterGraphNode | undefined = graph.nodes[0];
  const charger: ClusterGraphCharger | undefined = node?.chargers[0];
  const activity: ChargerActivity | undefined = charger?.activity;
  const link: ClusterRosterLink | undefined = graph.rosterLinks[0];
  // @ts-expect-error activity counts are numbers
  const badCount: string = activity?.recentMessages ?? 0;
  return { node, charger, activity, link, badCount };
}
