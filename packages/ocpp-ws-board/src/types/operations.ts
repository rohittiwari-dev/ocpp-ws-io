import type { IncomingMessage } from "node:http";
import type {
  OCPPPlugin,
  OCPPServer,
  OCPPServerStats,
  ValidationIssue,
} from "ocpp-ws-io";
import type {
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
