import type {
  ConnectionRecord,
  ErrorRecord,
  JsonValue,
  SecurityEventRecord,
  StoredMessage,
  SystemEvent,
} from "../types/index.js";
import type { CommandRecord } from "../types/operations.js";

/** Shared by the UI and the server, so it uses neither DOM nor Node APIs. */

export type Cell = string | number | boolean | null | undefined;

export interface Column<Row> {
  header: string;
  value: (row: Row) => Cell;
}

export type ExportFormat = "json" | "csv" | "ndjson";

export const EXPORT_MEDIA_TYPES: Record<ExportFormat, string> = {
  json: "application/json",
  csv: "text/csv; charset=utf-8",
  ndjson: "application/x-ndjson",
};

/**
 * A cell a spreadsheet would run as a formula. Matches "=SUM(A1)", "+1",
 * "-2", "@cmd"; rejects "Harbor-01" and "1+1".
 */
const FORMULA_START = /^[=+\-@\t\r]/;

/** A field that needs quotes. Matches "a,b", "say \"hi\"", "two\nlines"; rejects "plain". */
const NEEDS_QUOTES = /[",\r\n]/;

const JSON_INDENT = 2;

function csvField(cell: Cell): string {
  if (cell === null || cell === undefined) return "";
  let text = String(cell);
  if (typeof cell === "string" && FORMULA_START.test(text)) text = `'${text}`;
  return NEEDS_QUOTES.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** RFC 4180 CSV with a header row and CRLF line endings. */
export function toCsv<Row>(
  rows: readonly Row[],
  columns: readonly Column<Row>[],
): string {
  const lines = [
    columns.map((column) => csvField(column.header)),
    ...rows.map((row) => columns.map((column) => csvField(column.value(row)))),
  ];
  return `${lines.map((line) => line.join(",")).join("\r\n")}\r\n`;
}

/** One JSON object per line. */
export function toNdjson<Row>(rows: readonly Row[]): string {
  return rows.map((row) => `${JSON.stringify(row)}\n`).join("");
}

export function encodeRows<Row>(
  format: ExportFormat,
  rows: readonly Row[],
  columns: readonly Column<Row>[],
): string {
  if (format === "csv") return toCsv(rows, columns);
  if (format === "ndjson") return toNdjson(rows);
  return JSON.stringify(rows, null, JSON_INDENT);
}

export function isExportFormat(
  value: string | undefined,
): value is ExportFormat {
  return value === "json" || value === "csv" || value === "ndjson";
}

const json = (value: JsonValue | undefined) =>
  value === undefined ? undefined : JSON.stringify(value);

export const MESSAGE_COLUMNS: readonly Column<StoredMessage>[] = [
  { header: "timestamp", value: (m) => m.timestamp },
  { header: "identity", value: (m) => m.identity },
  { header: "direction", value: (m) => m.direction },
  { header: "type", value: (m) => m.type },
  { header: "action", value: (m) => m.method },
  { header: "messageId", value: (m) => m.messageId },
  { header: "protocol", value: (m) => m.protocol },
  { header: "latencyMs", value: (m) => m.latencyMs },
  { header: "source", value: (m) => m.source },
  { header: "params", value: (m) => json(m.params) },
  { header: "payload", value: (m) => json(m.payload) },
];

export const SECURITY_EVENT_COLUMNS: readonly Column<SecurityEventRecord>[] = [
  { header: "timestamp", value: (e) => e.timestamp },
  { header: "identity", value: (e) => e.identity },
  { header: "category", value: (e) => e.category },
  { header: "severity", value: (e) => e.severity },
  { header: "message", value: (e) => e.message },
  { header: "details", value: (e) => json(e.details) },
];

/** Errors and server lifecycle events, as the Diagnostics page lists them. */
export const DIAGNOSTIC_COLUMNS: readonly Column<ErrorRecord | SystemEvent>[] =
  [
    { header: "timestamp", value: (row) => row.timestamp },
    { header: "identity", value: (row) => row.identity },
    {
      header: "kind",
      value: (row) => ("category" in row ? row.category : row.type),
    },
    {
      header: "action",
      value: (row) => ("category" in row ? row.method : undefined),
    },
    { header: "message", value: (row) => row.message },
    {
      header: "details",
      value: (row) => ("category" in row ? undefined : json(row.details)),
    },
  ];

export const COMMAND_COLUMNS: readonly Column<CommandRecord>[] = [
  { header: "timestamp", value: (c) => c.timestamp },
  { header: "identity", value: (c) => c.identity },
  { header: "action", value: (c) => c.method },
  { header: "protocol", value: (c) => c.protocol },
  { header: "operator", value: (c) => c.operator },
  { header: "status", value: (c) => c.status },
  { header: "durationMs", value: (c) => c.durationMs },
  { header: "error", value: (c) => c.error },
  { header: "params", value: (c) => json(c.params) },
  { header: "result", value: (c) => json(c.result) },
];

export const CHARGER_COLUMNS: readonly Column<ConnectionRecord>[] = [
  { header: "identity", value: (c) => c.identity },
  { header: "status", value: (c) => c.status },
  { header: "protocol", value: (c) => c.protocol },
  { header: "node", value: (c) => c.node ?? "" },
  { header: "securityProfile", value: (c) => c.securityProfile },
  { header: "remoteAddress", value: (c) => c.remoteAddress },
  { header: "connectedAt", value: (c) => c.connectedAt },
  { header: "disconnectedAt", value: (c) => c.disconnectedAt },
  { header: "errorCount", value: (c) => c.errorCount ?? 0 },
];
