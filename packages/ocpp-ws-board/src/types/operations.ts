import type { IncomingMessage } from "node:http";
import type {
  OCPPPlugin,
  OCPPServer,
  OCPPServerStats,
  ValidationIssue,
} from "ocpp-ws-io";
import type {
  AlertRecord,
  AlertRule,
  BoardAlertEvent,
  BoardRetentionLimits,
  BoardUser,
  ClusterInfo,
  JsonObject,
  JsonValue,
} from "./index.js";

export interface BoardPluginInstance extends OCPPPlugin {
  serverRef?: OCPPServer;
  flush(): Promise<void>;
}
export interface CommandRequest {
  identity: string;
  method: string;
  params: JsonObject;
  timeoutMs: number;
  protocol: string;
}
/**
 * What "Open in Command Center" hands the composer, as router state: a CALL the
 * server sent, to send again or edit.
 */
export interface CommandPrefill {
  identity: string;
  method: string;
  params: JsonObject;
  /** When the original CALL was sent. */
  sentAt: string;
}
/** What `POST /api/commands/validate` returns. */
export interface CommandValidation {
  /** False when the protocol or the action has no built-in schema; `issues` is then empty. */
  known: boolean;
  /** Each problem with the params, at its field. Empty when they match the schema. */
  issues: ValidationIssue[];
}
/** What `GET /api/commands/template` returns. */
export interface CommandTemplate {
  known: boolean;
  /** The fields the schema requires, with placeholder values. `{}` when `known` is false. */
  template: JsonObject;
}
export interface CommandRecord extends CommandRequest {
  id: string;
  timestamp: string;
  status: "pending" | "succeeded" | "failed";
  result?: JsonValue;
  error?: string;
  durationMs?: number;
  operator: string;
}
/** What `POST /api/commands/batch` takes. */
export interface CommandBatchRequest {
  /** At most 1000. A repeated identity is sent once. */
  identities: string[];
  method: string;
  params: JsonObject;
  /** The protocols the payload fits. A charger on another protocol is skipped. */
  protocols: string[];
  timeoutMs: number;
}

/** One charger's part of a batch. */
export interface BatchTarget {
  identity: string;
  /** The charger's protocol when the batch started, or null when it was not connected. */
  protocol: string | null;
  /** The node holding the charger, for a charger on another node. */
  node?: string;
  status: "queued" | "pending" | "succeeded" | "failed" | "skipped" | "stopped";
  result?: JsonValue;
  /** Why it failed or was skipped. */
  error?: string;
  durationMs?: number;
}

/** One command sent to many chargers. `GET /api/commands/batches` lists the newest 20. */
export interface CommandBatch extends Omit<CommandBatchRequest, "identities"> {
  id: string;
  timestamp: string;
  operator: string;
  /** `stopped` when an operator stopped it, or the board closed or restarted while it ran. */
  status: "running" | "done" | "stopped";
  finishedAt?: string;
  targets: BatchTarget[];
}

export interface AlertRuleInfo {
  rule: AlertRule;
  threshold: number;
  unit: AlertRecord["unit"];
  windowMs?: number;
  minAnswers?: number;
}

/** `GET /api/alerts`. Webhooks are listed by origin only. */
export interface AlertsInfo {
  configured: boolean;
  evaluateEveryMs: number | null;
  rules: AlertRuleInfo[];
  webhooks: { origin: string; events: BoardAlertEvent[] }[];
  /** Open alerts, newest first. */
  open: AlertRecord[];
  /** Resolved alerts, newest first: the last 200. */
  resolved: AlertRecord[];
}

/** What a webhook receives. `alert.test` comes from the Alerts page. */
export interface BoardWebhookPayload {
  type: BoardAlertEvent | "alert.test";
  sentAt: string;
  /** This board's cluster node name, or null without `cluster`. */
  node: string | null;
  alert: AlertRecord | null;
}

export interface WebhookTestResult {
  origin: string;
  ok: boolean;
  status?: number;
  error?: string;
}

export interface ServerInfo {
  attached: boolean;
  state: string;
  stats: OCPPServerStats | null;
  adapterMetrics: JsonValue;
  protocols: string[];
  commandsEnabled: boolean;
  retention: {
    commands: number;
    store: BoardRetentionLimits | null;
  };
  /** With `cluster`: this board's node and the boards it hears from. */
  cluster: ClusterInfo | null;
}
export interface CommandPreset {
  name: string;
  method: string;
  protocols: string[];
  params: JsonObject;
  description: string;
}
export interface BoardEnvironment {
  Variables: { user: BoardUser };
}

export interface BoardIncomingMessage extends IncomingMessage {
  body?: JsonValue;
  /** Set by Express to the path the handler is mounted at. */
  baseUrl?: string;
}
