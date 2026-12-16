// ─── Main Exports ─────────────────────────────────────────────────

// ─── Adapters ─────────────────────────────────────────────────────
export { expressAdapter } from "./adapters/express.js";
export { honoAdapter } from "./adapters/hono.js";
export { createAuthLayer } from "./auth.js";
export { createBoard } from "./board.js";
export { fileSnapshot } from "./persist.js";
// ─── Connectors ───────────────────────────────────────────────────
export type { BoardPluginCallbacks } from "./plugin.js";
export { createBoardPlugin } from "./plugin.js";
export { SSEBroker } from "./sse.js";
export { CompressedMemoryStore } from "./store.js";
// ─── Types ────────────────────────────────────────────────────────
export type {
  AdapterHealthReport,
  AdapterHealthSample,
  AdapterWarning,
  AdapterWarningKind,
  AuthResult,
  BoardAuthConfig,
  BoardClusterOptions,
  BoardOptions,
  BoardPersistOptions,
  BoardRetentionLimits,
  BoardRole,
  BoardSnapshotStorage,
  BoardStoreSnapshot,
  BoardUser,
  ChargerMeters,
  ChargingSession,
  ClusterInfo,
  ClusterNode,
  ConnectionRecord,
  ConnectorMeter,
  EnergyHeatmap,
  ErrorCategory,
  ErrorRecord,
  LoginCredentials,
  LoginResponse,
  OverviewStats,
  PowerPoint,
  PowerSeries,
  ProxyEvent,
  ProxySession,
  ProxyState,
  ProxyTransaction,
  SecurityEventCategory,
  SecurityEventRecord,
  SessionInfo,
  SessionResponse,
  SmartChargeSession,
  SmartChargeState,
  StationInfo,
  StoredMessage,
  StoreOptions,
  SystemEvent,
  SystemEventType,
  TelemetrySnapshot,
} from "./types.js";

// ─── Convenience default ──────────────────────────────────────────
import { createBoard } from "./board.js";
export default createBoard;

export type {
  BoardEnvironment,
  BoardIncomingMessage,
  BoardPluginInstance,
  CommandRecord,
  CommandRequest,
  ServerInfo,
} from "../types/operations.js";
export type { BoardStorageAdapter, JsonObject, JsonValue } from "./types.js";
