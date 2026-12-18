/** Logger contract and logging options. */

/** A log record, as `LoggingConfig.handler` receives it. */
export interface LogEntry {
  /** Unique ID of the record. */
  id: string;
  /** Numeric level: 10 TRACE, 20 DEBUG, 30 INFO, 40 WARN, 50 ERROR, 60 FATAL. */
  level: number;
  levelName: "TRACE" | "DEBUG" | "INFO" | "WARN" | "ERROR" | "FATAL" | "SILENT";
  message: string;
  /** When it was logged, in ms since the Unix epoch. */
  timestamp: number;
  /** The structured data logged with the message. */
  meta: Record<string, unknown>;
  /** What a child logger was bound to, such as the identity. */
  context?: Record<string, unknown>;
  correlationId?: string;
  error?: { message: string; stack?: string; code?: string };
}

// ─── Logger Interface ────────────────────────────────────────────

/**
 * The `logger` option of the plugins: `console`, `pino()`, a voltlog-io logger,
 * or the server's own `server.log`.
 *
 * Methods, not function-valued properties: TypeScript compares method
 * parameters both ways, so a logger whose `warn` takes `(message: string, ...)`
 * fits, while the plugins pass a message and whatever detail they hold.
 */
export interface PluginLogger {
  debug?(...args: LogDetail[]): void;
  info?(...args: LogDetail[]): void;
  warn?(...args: LogDetail[]): void;
  error?(...args: LogDetail[]): void;
}

/** What a plugin passes its logger: a message, then details such as an `Error`. */
export type LogDetail = string | number | boolean | null | undefined | object;

/**
 * Minimal logger contract — compatible with `console`, `pino`, `voltlog-io`,
 * or any custom object with these methods.
 *
 * All methods are optional so `console` works as-is.
 */
export interface LoggerLike {
  debug?(message: string, meta?: Record<string, unknown>): void;
  info?(message: string, meta?: Record<string, unknown>): void;
  warn?(message: string, meta?: Record<string, unknown>): void;
  error?(message: string, meta?: Record<string, unknown>): void;
  child?(context: Record<string, unknown>): LoggerLike;
}
/**
 * Minimal logger contract — compatible with `console`, `pino`, `voltlog-io`,
 * or any custom object with these methods.
 *
 * All methods are optional so `console` works as-is.
 * this is only not optional for the logger used by the library
 */
export interface LoggerLikeNotOptional {
  debug(message: string, meta?: Record<string, unknown>): void;
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
  child(context: Record<string, unknown>): LoggerLike;
}
/**
 * Logging configuration for OCPPClient and OCPPServer.
 *
 * @example Default (auto console logging)
 * ```ts
 * const client = new OCPPClient({ identity: 'CP-101', endpoint: '...' });
 * // → Logs to console via voltlog-io by default
 * ```
 *
 * @example Disable logging
 * ```ts
 * new OCPPClient({ identity: 'CP-101', endpoint: '...', logging: false });
 * ```
 *
 * @example Custom logger
 * ```ts
 * new OCPPClient({ identity: 'CP-101', endpoint: '...', logging: { handler: pino() } });
 * ```
 */
export interface LoggingConfig {
  /** Enable/disable logging (default: true) */
  enabled?: boolean | undefined;
  /**
   * Enable OCPP exchange logging (default: false).
   * Adds `direction: 'IN' | 'OUT'` to OCPP message logs.
   * When combined with `prettify`, renders styled exchange lines:
   * `⚡ CP-101  →  BootNotification  [IN]`
   */
  exchangeLog?: boolean | undefined;
  /**
   * Enable pretty-printed colored output (default: false).
   * Uses voltlog-io's prettyTransport with icons, colors, and timestamps.
   * Without this, logs are structured JSON.
   */
  prettify?: boolean | undefined;
  /** Log level for the default voltlog-io logger (default: 'INFO') */
  level?: string | undefined;
  /** Custom logger — replaces the default voltlog-io entirely */
  logger?: LoggerLike | undefined;
  /** Custom VoltLog transport function — receives formatted logs */
  handler?: ((entry: LogEntry) => void | Promise<void>) | undefined;

  // ─── Display Options (only apply to default voltlog-io logger) ──

  /**
   * Show trailing metadata object in log output (default: true).
   * `INFO Server listening {"port":5000,"host":"0.0.0.0"}`
   *                         ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^ ← hidden when false
   */
  showMetadata?: boolean | undefined;
  /**
   * Show source context object in log output (default: true).
   * `INFO Server listening {"component":"OCPPServer"} {"port":5000}`
   *                         ^^^^^^^^^^^^^^^^^^^^^^^^ ← hidden when false
   */
  showSourceMeta?: boolean | undefined;
  /**
   * Prettify source context into a compact tag (default: false).
   * `{"component":"OCPPServer","identity":"CP-1"}` → `[OCPPServer/CP-1]`
   */
  prettifySource?: boolean | undefined;
  /**
   * Prettify trailing metadata into readable key=value pairs (default: false).
   * `{"port":5000,"host":"0.0.0.0"}` → `port=5000 host=0.0.0.0`
   */
  prettifyMetadata?: boolean | undefined;
}
