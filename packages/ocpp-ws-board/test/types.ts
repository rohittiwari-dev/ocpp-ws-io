import { InMemoryAdapter, OCPPServer } from "ocpp-ws-io";
import type { OCPPProtocolProxy } from "ocpp-ws-io/proxy";
import type { SmartChargingEngine } from "ocpp-ws-io/smart-charge";
import type {
  AuthResult,
  BoardEnvironment,
  BoardIncomingMessage,
  BoardPersistOptions,
  BoardSnapshotStorage,
  BoardStorageAdapter,
  ClusterInfo,
  ConnectionRecord,
  JsonValue,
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
