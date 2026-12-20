import type { EventAdapterInterface } from "ocpp-ws-io";
import type { ReplayQueueRedis } from "ocpp-ws-io/plugins";
export type JsonValue =
  string | number | boolean | null | JsonValue[] | JsonObject;
export interface JsonObject {
  [key: string]: JsonValue;
}

// ─── Board Configuration Types ────────────────────────────────────

export interface StoreOptions {
  /** Maximum number of messages retained in the in-memory ring buffer. Default: 10000. */
  maxMessages?: number;
  /** Maximum number of protocol proxy translation events retained. Default: 2000. */
  maxProxyEvents?: number;
  /** Maximum number of smart charging history events retained. Default: 1000. */
  maxSmartChargeHistory?: number;
  /**
   * Keeps the store's records and the command history across restarts. The
   * board loads a snapshot at start and saves one every `intervalMs` and on
   * `cleanup()`. Sign-in sessions are never saved. Use `fileSnapshot(path)`
   * for a file on disk.
   */
  persist?: BoardPersistOptions;
}

/** Where the board keeps its snapshot: a gzipped JSON document, as bytes. */
export interface BoardSnapshotStorage {
  /** The last saved snapshot, or `null` when there is none yet. */
  load(): Promise<Uint8Array | null> | Uint8Array | null;
  /** Replaces the saved snapshot. */
  save(snapshot: Uint8Array): Promise<void> | void;
}

export interface BoardPersistOptions extends BoardSnapshotStorage {
  /** How often to save, in milliseconds. At least 1000. Default: 60000. */
  intervalMs?: number;
  /**
   * Called when a snapshot cannot be loaded or saved. Default: `console.warn`.
   * After a failed load the board does not save, so it never overwrites a
   * snapshot it could not read.
   */
  onError?: (error: Error) => void;
}

/** The records a `CompressedMemoryStore` saves, each list oldest first. */
export interface BoardStoreSnapshot {
  connections: ConnectionRecord[];
  messages: StoredMessage[];
  securityEvents: SecurityEventRecord[];
  errors: ErrorRecord[];
  systemEvents: SystemEvent[];
  proxyEvents: ProxyEvent[];
  smartChargeHistory: JsonValue[];
}

export interface BoardOptions {
  /**
   * The path the board is served under, such as `"/board"`. The page loads
   * its data from `basePath` + `/api`. `expressAdapter()`'s handler takes
   * the URL with or without it.
   */
  basePath?: string;
  /** External origin when deployed behind a TLS-terminating reverse proxy. */
  publicOrigin?: string;
  auth?: BoardAuthConfig;
  /**
   * Storage configuration.
   * Can be either ring buffer bounds (StoreOptions) or a custom BoardStorageAdapter instance.
   */
  store?: StoreOptions | BoardStorageAdapter;
  sseHeartbeatMs?: number;
  /** Disable operator RPC commands for read-only deployments. Default: true. */
  commandsEnabled?: boolean;
  /**
   * Shows the chargers of every node in a cluster. Each board announces its
   * chargers over the cluster adapter, lists the other boards' chargers with
   * their node, and sends commands to them through `server.sendToClient`.
   */
  cluster?: BoardClusterOptions;
  /**
   * Alert rules, checked on the server on a timer, with webhooks for each
   * alert that fires or resolves. They run whether or not anyone has the board
   * open. Each board alerts only for the chargers connected to its own node.
   */
  alerts?: BoardAlertOptions;
  /**
   * The Redis client and prefix given to `replayBufferPlugin`. With it, the
   * Command Center lists the commands queued for offline chargers, and an
   * operator can discard one so it is never sent.
   */
  replayBuffer?: BoardReplayOptions;
}

/** A webhook event: an alert fired, or an open alert resolved. */
export type BoardAlertEvent = "alert.fired" | "alert.resolved";

export interface BoardWebhookOptions {
  /** An `http:` or `https:` URL. The board shows only its origin. */
  url: string;
  /**
   * Signs each request: `X-Board-Signature: sha256=<hex>`, an HMAC-SHA256 of
   * `<X-Board-Timestamp>.<body>` with this secret.
   */
  secret?: string;
  /** The events to send. Default: both. */
  events?: BoardAlertEvent[];
  /** How long to wait for an answer, in milliseconds. Default: 5000; at most 60000. */
  timeoutMs?: number;
}

export interface BoardAlertOptions {
  /** A charger on this node stays offline `afterMs` milliseconds (at least 1000). */
  offline?: { afterMs: number };
  /**
   * At least `percent` of a charger's answers within `windowMs` are errors
   * (CALLERROR or CALLRESULTERROR, either direction), once it has at least
   * `minAnswers` answers. Defaults: `windowMs` 300000, `minAnswers` 20.
   */
  errorRate?: { percent: number; windowMs?: number; minAnswers?: number };
  /**
   * At least `count` charger authentication failures (`AUTH_FAILED`) across
   * the node within `windowMs`. Default `windowMs`: 300000.
   */
  authFailures?: { count: number; windowMs?: number };
  /** Up to 16 webhooks, each sent every event it asks for. */
  webhooks?: BoardWebhookOptions[];
  /** How often the rules are checked, in milliseconds. Default: 30000; at least 1000. */
  evaluateEveryMs?: number;
  /** Called with each failed webhook and failed check. Default: `console.warn`. */
  onError?: (error: Error) => void;
}

export type AlertRule = "offline" | "errorRate" | "authFailures";

export interface AlertRecord {
  id: string;
  rule: AlertRule;
  /** The charger's identity, or `"node"` for `authFailures`. */
  subject: string;
  severity: "warning" | "critical";
  message: string;
  /** The latest measured value, in `unit`. */
  value: number;
  /** The value at which the rule fires, in `unit`. */
  threshold: number;
  unit: "ms" | "percent" | "count";
  firedAt: string;
  /** Set once the alert resolved. */
  resolvedAt?: string;
}

export interface BoardClusterOptions {
  /**
   * The adapter the boards talk over. The board uses one channel of it,
   * `ocpp-ws-board:roster`. Default: the adapter of the server the board is
   * plugged into, `server.adapter` (ocpp-ws-io 3.2.1 or later), followed when
   * `setAdapter()` replaces it.
   */
  adapter?: Pick<
    EventAdapterInterface,
    "publish" | "subscribe" | "unsubscribe"
  >;
  /**
   * This board's name in the Node column. Every board needs its own.
   * Default: `${hostname}:${pid}`.
   */
  nodeName?: string;
  /**
   * How often this board announces its chargers, in milliseconds. At least
   * 1000. Default: 15000. A board that misses three announcements is dropped
   * from the others' lists.
   */
  heartbeatMs?: number;
  /**
   * Called once for each other board found using this board's `nodeName`.
   * Default: `console.warn`.
   */
  onError?: (error: Error) => void;
}

/** Another board in the cluster, as this board last heard from it. */
export interface ClusterNode {
  node: string;
  /** Chargers connected to it. */
  chargers: number;
  lastSeen: string;
}

export interface ClusterInfo {
  /** This board's node name. */
  node: string;
  /**
   * True while the board listens on a cluster adapter. False while the server
   * it reads the adapter from has none.
   */
  listening: boolean;
  /** True while another board announces itself with this board's node name. */
  duplicateNodeName: boolean;
  /** The other boards it hears from. */
  nodes: ClusterNode[];
}

/** Message activity observed for a charger in the graph's activity window. */
export interface ChargerActivity {
  /** Messages for this charger in the recent window. */
  recentMessages: number;
  /** Inbound messages (charger to server) in the recent window. */
  inbound: number;
  /** Outbound messages (server to charger) in the recent window. */
  outbound: number;
  /** Error frames (CALLERROR or CALLRESULTERROR) in the recent window. */
  errors: number;
  /** Total messages seen for this charger since start or in the scanned store slice. */
  totalMessages: number;
  /** ISO timestamp of the newest message, or null when none. */
  lastMessageAt: string | null;
}

/** One online charger attached to a node in the cluster graph. */
export interface ClusterGraphCharger {
  identity: string;
  protocol: string;
  securityProfile: number;
  connectedAt: string;
  remote: boolean;
  activity: ChargerActivity;
}

/** One board/server node in the cluster graph, with its connected chargers. */
export interface ClusterGraphNode {
  node: string;
  local: boolean;
  listening: boolean;
  duplicateNodeName: boolean;
  lastSeen: string;
  /** Sum of recentMessages across online chargers connected to this node. */
  recentMessages: number;
  /** Roster messages sent or received on this node's roster link. */
  rosterMessages: number;
  chargers: ClusterGraphCharger[];
}

/** Roster-channel traffic between this board and a peer board. */
export interface ClusterRosterLink {
  from: string;
  to: string;
  recentMessages: number;
  receivedTotal: number;
  sentTotal: number;
  lastSeen: string;
  lastType: string | null;
}

/** Nodes, connected chargers and message activity for `GET /api/cluster`. */
export interface ClusterGraph {
  clustered: boolean;
  localNode: string;
  windowMs: number;
  generatedAt: string;
  nodes: ClusterGraphNode[];
  rosterLinks: ClusterRosterLink[];
  /** Offline or evicted chargers known to this board's store. */
  offlineChargers: number;
}

export type BoardAuthConfig =
  | { mode: "token"; token: string; sessionTtlMs?: number }
  | {
      mode: "credentials";
      username: string;
      password: string;
      sessionTtlMs?: number;
    }
  | {
      mode: "custom";
      validate: (creds: LoginCredentials) => AuthResult | Promise<AuthResult>;
      sessionTtlMs?: number;
    }
  | { mode: "none" };

export interface LoginCredentials {
  token?: string;
  username?: string;
  password?: string;
}

/**
 * What a signed-in user may do. An operator sends commands and disconnects or
 * removes chargers. A viewer reads every page and export but changes nothing:
 * those requests get 403.
 */
export type BoardRole = "viewer" | "operator";

/** A signed-in board user. */
export interface BoardUser {
  id?: string;
  name: string;
  role: BoardRole;
}

/**
 * What `validate` returns in `custom` mode: `false` to refuse, or the user.
 * `role` defaults to `"operator"`, so a `validate` written before roles
 * keeps full access. Any value other than `"operator"` or `"viewer"` signs
 * the user in as a viewer.
 */
export type AuthResult =
  false | { id?: string; name: string; role?: BoardRole };

export interface SessionInfo {
  user: BoardUser;
  expiresAt: number;
}

export interface SessionResponse {
  authenticated: boolean;
  user?: BoardUser;
  authMode?: string;
}

export interface LoginResponse {
  success: boolean;
  user?: Pick<BoardUser, "name" | "role">;
  error?: string;
}

// ─── Connection Record ────────────────────────────────────────────

export interface ConnectionRecord {
  identity: string;
  remoteAddress: string;
  protocol: string;
  connectedAt: string;
  disconnectedAt?: string;
  status: "online" | "offline" | "evicted";
  sessionData: JsonObject;
  securityProfile: number;
  errorCount?: number;
  /** With `cluster`: the node the charger is connected to. */
  node?: string;
  /**
   * With `cluster`: true when the charger is connected to another node. That
   * node's board stores its messages, meters and events.
   */
  remote?: boolean;
}

/** Where `replayBufferPlugin` keeps its queues. */
export interface BoardReplayOptions {
  /** A client with `lrange` and `lrem`. The plugin's own client has both. */
  redis: ReplayQueueRedis;
  /**
   * The plugin's `prefix`.
   * @default "ocpp:replay:"
   */
  prefix?: string;
}

/** A command waiting in a charger's replay queue. */
export interface ReplayCommand {
  messageId: string;
  method: string;
  params: JsonValue;
  /** How many replays of it have failed. */
  attempts: number;
  /** When it was queued. `null` for an entry queued before the plugin stamped the time. */
  queuedAt: string | null;
}

/** The queued commands of one charger, oldest first. */
export interface ReplayQueue {
  identity: string;
  status: ConnectionRecord["status"];
  commands: ReplayCommand[];
}

/** What `GET /api/replay-queue` returns. */
export interface ReplayQueueReport {
  /** False without the `replayBuffer` option. */
  enabled: boolean;
  /** The offline chargers that have queued commands. */
  queues: ReplayQueue[];
  /** How many offline chargers were checked, at most 200. */
  checked: number;
  /** True when more chargers are offline than the board checks. */
  limited: boolean;
  /** Set when the board could not read Redis. */
  error?: string;
}

/**
 * With `cluster`: where the messages of a charger on another node came from.
 * The board asks the board of that node, over the cluster adapter.
 */
export interface RemoteHistory {
  /** The node whose board was asked. */
  node: string;
  /** `"unanswered"` when that board did not answer within 3 seconds. */
  status: "answered" | "unanswered";
  /** How many of the newest 100 messages that board holds. `messages` shows those that fit in 1 MB. */
  total: number;
}

// ─── Stored Message ───────────────────────────────────────────────

export interface StoredMessage {
  id: string;
  identity: string;
  direction: "IN" | "OUT";
  type: "CALL" | "CALLRESULT" | "CALLERROR" | "CALLRESULTERROR" | "SEND";
  method: string;
  messageId: string;
  params?: JsonValue;
  payload?: JsonValue;
  timestamp: string;
  latencyMs?: number;
  protocol: string;
  source: "ocpp-ws-io" | "smart-charge" | "protocol-proxy";
}

// ─── Correlated Exchange ──────────────────────────────────────────

export interface CorrelatedExchange {
  identity: string;
  messageId: string;
  method: string;
  protocol: string;
  source: "ocpp-ws-io" | "smart-charge" | "protocol-proxy";
  request?: StoredMessage;
  response?: StoredMessage;
  startedAt: string;
  completedAt?: string;
  latencyMs?: number;
  status: "completed" | "error" | "pending";
}

// ─── Telemetry Snapshot ───────────────────────────────────────────

export interface TelemetrySnapshot {
  messagesPerSecond: number;
  avgLatencyMs: number;
  errorRate: number;
  connectionCount: number;
  peakConnections: number;
  uptimeSeconds: number;
  memoryUsage: { rss: number; heapUsed: number; heapTotal: number };
  totalMessages: number;
}

// ─── Overview Stats ───────────────────────────────────────────────

export interface OverviewStats {
  connectedClients: number;
  totalConnections: number;
  messagesPerSecond: number;
  avgLatencyMs: number;
  errorRate: number;
  uptimeSeconds: number;
  recentMessages: StoredMessage[];
  securityEventCount: number;
  errorCount: number;
  systemEventCount: number;
}

// ─── Smart Charge Types ───────────────────────────────────────────

export interface SmartChargeSession {
  clientId: string;
  connectorId: number;
  priority: number;
  allocatedKw?: number;
  phases?: number;
  maxHardwarePowerKw?: number;
}

export interface SmartChargeState {
  connected: boolean;
  sessions: SmartChargeSession[];
  engineConfig?: JsonObject;
  lastOptimized?: JsonValue[];
  dispatchErrors: JsonValue[];
}

// ─── Proxy Event Types ────────────────────────────────────────────

export interface ProxyEvent {
  identity: string;
  direction: "IN" | "OUT" | "UNSPECIFIED";
  sourceProtocol: string;
  targetProtocol: string;
  latencyMs?: number;
  error?: string;
  timestamp: string;
}

/** A transaction the protocol proxy carries, as `board.proxyMiddleware` saw it pass. */
export interface ProxyTransaction {
  /** The 2.x `transactionId`, a string such as a UUID. */
  transactionId: string;
  /**
   * The 1.6 `transactionId` it stands for, once the board has seen both
   * sides. `null` until then, and always when both sides speak 2.x.
   */
  legacyId: number | null;
  /** The highest `seqNo` among its TransactionEvents. */
  lastSeqNo: number | null;
  /** The newest TransactionEvent `eventType`: `Started`, `Updated` or `Ended`. */
  eventType: string | null;
  /** When the board last saw a message of this transaction. */
  updatedAt: string;
}

/** A charger that talks through the protocol proxy. */
export interface ProxySession {
  identity: string;
  sourceProtocol: string;
  targetProtocol: string;
  /** Its retained proxy events, errors included, counted as `totalTranslations` counts them. */
  translations: number;
  /** Translation and middleware errors among the retained proxy events. */
  errors: number;
  /** Its newest proxy event or transaction message. */
  lastSeen: string;
  /** Its transactions, newest first, at most 20. */
  transactions: ProxyTransaction[];
  /** Its newest errors, newest first, at most 5. */
  recentErrors: { error: string; timestamp: string }[];
}

export interface ProxyState {
  connected: boolean;
  events: ProxyEvent[];
  translationErrors: number;
  totalTranslations: number;
  /** One entry per charger, the most recently seen first. */
  sessions: ProxySession[];
}

// ─── Security Event Record ────────────────────────────────────────

export type SecurityEventCategory =
  | "AUTH_FAILED"
  | "RATE_LIMIT"
  | "ANOMALY"
  | "PROTOCOL_VIOLATION"
  | "POLICY_REJECTION";

export interface SecurityEventRecord {
  id: string;
  category: SecurityEventCategory;
  identity: string;
  message: string;
  severity: "low" | "medium" | "high" | "critical";
  details?: JsonObject;
  timestamp: string;
}

// ─── Error Record ─────────────────────────────────────────────────

export type ErrorCategory =
  | "BAD_MESSAGE"
  | "VALIDATION_FAILURE"
  | "HANDLER_ERROR"
  | "PROTOCOL_ERROR"
  | "UNKNOWN";

export interface ErrorRecord {
  id: string;
  category: ErrorCategory;
  identity: string;
  message: string;
  method?: string;
  stack?: string;
  timestamp: string;
}

// ─── System Event ─────────────────────────────────────────────────

export type SystemEventType =
  | "EVICTION"
  | "BACKPRESSURE"
  | "PONG_TIMEOUT"
  | "RECONFIGURE"
  | "SHUTDOWN"
  | "TLS_UPDATE";

export interface SystemEvent {
  id: string;
  type: SystemEventType;
  identity?: string;
  message: string;
  details?: JsonObject;
  timestamp: string;
}

// ─── JSON Diff ────────────────────────────────────────────────────

/**
 * One difference between two JSON values. `path` is where it is, such as
 * `chargingSchedule.chargingSchedulePeriod[0].limit`, or `""` for the
 * whole value.
 */
export type JsonDiffEntry =
  | { kind: "added"; path: string; after: JsonValue }
  | { kind: "removed"; path: string; before: JsonValue }
  | { kind: "changed"; path: string; before: JsonValue; after: JsonValue };

// ─── Adapter Health ───────────────────────────────────────────────

/** One reading of the cluster adapter's counters. `null` when the adapter does not report it. */
export interface AdapterHealthSample {
  at: string;
  pendingMessages: number | null;
  pollErrors: number | null;
  streamOverruns: number | null;
}

export type AdapterWarningKind =
  "pollErrors" | "streamOverruns" | "lastPollError" | "streamLength";

export interface AdapterWarning {
  kind: AdapterWarningKind;
  message: string;
}

/** What `GET /api/adapter-health` returns. */
export interface AdapterHealthReport {
  /** False when no adapter is attached, or the adapter has no `metrics()`. */
  available: boolean;
  /** The adapter's last `metrics()` result, as it reported it. */
  latest: JsonObject | null;
  /** Up to the last 10 minutes, one sample per 10 seconds, oldest first. */
  samples: AdapterHealthSample[];
  warnings: AdapterWarning[];
}

// ─── Charger Meters ───────────────────────────────────────────────

/**
 * One connector (OCPP 1.6 `connectorId`) or EVSE (2.0.1 and 2.1 `evseId`),
 * as its last messages describe it. Id 0 is the charger's main meter.
 */
export interface ConnectorMeter {
  id: number;
  /** The last StatusNotification status, such as `"Charging"`. */
  status: string | null;
  /** The 1.6 `errorCode`, when it is not `"NoError"`. */
  errorCode: string | null;
  statusAt: string | null;
  /** Active power drawn, from `Power.Active.Import`, or worked out from the energy register when the charger sends only that. */
  powerKw: number | null;
  powerSource: "measured" | "derived" | null;
  /** The `Energy.Active.Import.Register` reading. */
  energyKwh: number | null;
  /** The highest phase current. */
  currentA: number | null;
  voltageV: number | null;
  /** The EV's state of charge. */
  socPercent: number | null;
  readAt: string | null;
  /** The transaction running on it, if any. */
  activeTransaction: string | null;
}

/** Average power in one time bucket. */
export interface PowerPoint {
  t: string;
  kw: number;
}

export interface PowerSeries {
  connector: number;
  points: PowerPoint[];
}

/** A transaction, from StartTransaction and StopTransaction (1.6) or TransactionEvent (2.0.1, 2.1). */
export interface ChargingSession {
  transactionId: string;
  connector: number | null;
  startedAt: string | null;
  /** Null while the transaction runs, or when its end is not among the stored messages. */
  endedAt: string | null;
  /** Energy delivered so far, from the meter readings at its start and its last or final reading. */
  energyKwh: number | null;
  /** 1.6 `reason` or 2.x `stoppedReason`. */
  stopReason: string | null;
  /** The 1.6 `idTag` or the 2.x `idToken.idToken`. */
  idTag: string | null;
}

/** Energy delivered per connector and hour. A null cell is an hour with no readings. */
export interface EnergyHeatmap {
  /** Each hour's start, oldest first. */
  hours: string[];
  rows: { connector: number; kwh: (number | null)[] }[];
}

/** The charger as its BootNotification describes it. */
export interface StationInfo {
  vendor: string | null;
  model: string | null;
  serialNumber: string | null;
  firmwareVersion: string | null;
  bootedAt: string | null;
}

/** What `GET /api/connections/:identity/meters` returns. */
export interface ChargerMeters {
  identity: string;
  /** `"connector"` for OCPP 1.6, `"evse"` for 2.0.1 and 2.1. */
  unit: "connector" | "evse";
  station: StationInfo | null;
  connectors: ConnectorMeter[];
  /** The last 24 hours in 5-minute buckets. */
  power: PowerSeries[];
  /** Newest first. */
  sessions: ChargingSession[];
  /** The last 24 hours, in the viewer's local hours. */
  heatmap: EnergyHeatmap;
  /** With `cluster`: the node whose board built these figures, for a charger connected to another node. */
  node?: string;
  /** What the figures are built from: the stored messages for this charger. */
  coverage: {
    messages: number;
    readings: number;
    from: string | null;
    to: string | null;
  };
}

// ─── Storage Adapter ──────────────────────────────────────────────

/** How many records of each kind a store keeps before it drops the oldest. */
export interface BoardRetentionLimits {
  messages: number;
  securityEvents: number;
  errors: number;
  systemEvents: number;
  proxyEvents: number;
  smartChargeHistory: number;
}

export interface BoardStorageAdapter {
  /** Optional. The Workspace page shows these limits when a store reports them. */
  readonly limits?: BoardRetentionLimits;

  // Connections
  addConnection(conn: ConnectionRecord): Promise<void> | void;
  removeConnection(
    identity: string,
    code?: number,
    reason?: string,
  ): Promise<void> | void;
  evictConnection(identity: string): Promise<void> | void;
  getConnections(): Promise<ConnectionRecord[]> | ConnectionRecord[];
  getConnection(
    identity: string,
  ): Promise<ConnectionRecord | undefined> | ConnectionRecord | undefined;
  purgeConnection(identity: string): Promise<void> | void;

  // Messages
  addMessage(msg: StoredMessage): Promise<void> | void;
  getMessages(opts?: {
    limit?: number;
    offset?: number;
    identity?: string;
    method?: string;
    direction?: string;
  }): Promise<StoredMessage[]> | StoredMessage[];

  // Proxy Events
  addProxyEvent(event: ProxyEvent): Promise<void> | void;
  getProxyEvents(): Promise<ProxyEvent[]> | ProxyEvent[];

  // Smart Charge
  addSmartChargeEvent(event: JsonValue): Promise<void> | void;

  // Security Events
  addSecurityEvent(event: SecurityEventRecord): Promise<void> | void;
  getSecurityEvents(opts?: {
    limit?: number;
    offset?: number;
    category?: string;
    identity?: string;
  }): Promise<SecurityEventRecord[]> | SecurityEventRecord[];
  getSecurityEventCount(): Promise<number> | number;

  // Errors
  addError(error: ErrorRecord): Promise<void> | void;
  getErrors(opts?: {
    limit?: number;
    offset?: number;
    category?: string;
    identity?: string;
  }): Promise<ErrorRecord[]> | ErrorRecord[];
  getErrorCount(): Promise<number> | number;

  // System Events
  addSystemEvent(event: SystemEvent): Promise<void> | void;
  getSystemEvents(opts?: {
    limit?: number;
    offset?: number;
    type?: string;
  }): Promise<SystemEvent[]> | SystemEvent[];

  // Subsystem States (Proxy / SmartCharge)
  smartChargeConnected?: boolean;
  smartChargeSessions?: Map<string, SmartChargeSession>;
  smartChargeConfig?: JsonObject;
  dispatchErrors?: JsonValue[];
  proxyConnected?: boolean;

  // Aggregation
  getTelemetry(): Promise<TelemetrySnapshot> | TelemetrySnapshot;
  getTelemetryHistory():
    | Promise<Array<TelemetrySnapshot & { time: string }>>
    | Array<TelemetrySnapshot & { time: string }>;
  getOverview(): Promise<OverviewStats> | OverviewStats;

  // Workspace settings
  /**
   * Optional, with `setWorkspace`. Reads the shared workspace settings, or
   * null before they are first saved. Without both, the board keeps them in
   * memory and in the `persist` snapshot of its own store.
   */
  getWorkspace?(): Promise<WorkspaceSettings | null>;
  /** Optional, with `getWorkspace`. Saves the shared workspace settings. */
  setWorkspace?(settings: WorkspaceSettings): Promise<void>;
}

/**
 * Settings an operator sets for everyone who uses the board.
 * `GET /api/workspace` reads them and `PUT /api/workspace` replaces them.
 */
export interface WorkspaceSettings {
  /** Shown at the top of the sidebar. 1 to 60 characters. */
  name: string;
  /** The Command Center's starting timeout, from 1000 to 120000 ms. */
  commandTimeoutMs: number;
  /** Times show in each browser's time zone, or in UTC. */
  timeZone: "local" | "utc";
  /** Chargers pinned for everyone, at most 50. */
  pinnedChargers: string[];
}
