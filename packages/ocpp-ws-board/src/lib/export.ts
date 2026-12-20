import {
  type Column,
  EXPORT_MEDIA_TYPES,
  type ExportFormat,
  encodeRows,
} from "@/lib/tabular";
import type { WorkspaceSettings } from "@/types";

function download(fileName: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Downloads rows as JSON, CSV or NDJSON. CSV starts with a BOM so spreadsheets read UTF-8. */
export function downloadRows<Row>(
  name: string,
  format: ExportFormat,
  rows: readonly Row[],
  columns: readonly Column<Row>[],
) {
  const body = encodeRows(format, rows, columns);
  download(
    `${name}-${new Date().toISOString().slice(0, 10)}.${format}`,
    EXPORT_MEDIA_TYPES[format],
    format === "csv" ? `\uFEFF${body}` : body,
  );
}

export function downloadJson<T>(name: string, data: T) {
  download(
    `${name}-${new Date().toISOString().slice(0, 10)}.json`,
    EXPORT_MEDIA_TYPES.json,
    JSON.stringify(data, null, 2),
  );
}
type TimeDisplay = WorkspaceSettings["timeZone"];
let display: TimeDisplay = "local";

/** The layout sets this from the workspace settings before its pages render. */
export function setTimeDisplay(next: TimeDisplay) {
  display = next;
}

/** Adds the workspace's time zone to date formatting options. */
export function inZone(
  options: Intl.DateTimeFormatOptions = {},
): Intl.DateTimeFormatOptions {
  return display === "utc" ? { ...options, timeZone: "UTC" } : options;
}

/** A date and time; in UTC it says so. */
export function time(value: string | number | Date) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unavailable";
  return date.toLocaleString(
    undefined,
    inZone(display === "utc" ? { timeZoneName: "short" } : {}),
  );
}

/** A time of day. */
export function clock(
  value: string | number | Date,
  options: Intl.DateTimeFormatOptions = {},
) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unavailable";
  return date.toLocaleTimeString(undefined, inZone(options));
}
export function duration(seconds: number) {
  return seconds >= 86400
    ? `${Math.floor(seconds / 86400)}d ${Math.floor((seconds % 86400) / 3600)}h`
    : seconds >= 3600
      ? `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`
      : `${Math.floor(seconds / 60)}m ${Math.floor(seconds % 60)}s`;
}
