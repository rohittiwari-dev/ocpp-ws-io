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
  AlertRecord,
  AlertRule,
  AuthResult,
  BoardAlertEvent,
  BoardAlertOptions,
  BoardAuthConfig,
  BoardClusterOptions,
  BoardOptions,
  BoardPersistOptions,
  BoardReplayOptions,
  BoardRetentionLimits,
  BoardRole,
  BoardSnapshotStorage,
  BoardStoreSnapshot,
  BoardUser,
  BoardWebhookOptions,
  ChargerActivity,
  ChargerMeters,
  ChargingSession,
  ClusterGraph,
  ClusterGraphCharger,
  ClusterGraphNode,
  ClusterInfo,
  ClusterNode,
  ClusterRosterLink,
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
  RemoteHistory,
  ReplayCommand,
  ReplayQueue,
  ReplayQueueReport,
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
  WorkspaceSettings,
} from "./types.js";

// ─── Convenience default ──────────────────────────────────────────
import { createBoard } from "./board.js";
export default createBoard;

export type {
  AlertRuleInfo,
  AlertsInfo,
  BatchTarget,
  BoardEnvironment,
  BoardIncomingMessage,
  BoardPluginInstance,
  BoardWebhookPayload,
  CommandBatch,
  CommandBatchRequest,
  CommandRecord,
  CommandRequest,
  ServerInfo,
  WebhookTestResult,
} from "../types/operations.js";
export type { BoardStorageAdapter, JsonObject, JsonValue } from "./types.js";
