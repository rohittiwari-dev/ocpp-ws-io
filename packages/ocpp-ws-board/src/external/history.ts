import type {
  ChargerMeters,
  ChargingSession,
  ConnectorMeter,
  EnergyHeatmap,
  JsonObject,
  JsonValue,
  PowerSeries,
  StationInfo,
  StoredMessage,
} from "./types.js";

/** The most an answer carries, so one charger's history cannot flood the adapter. */
export const MAX_ANSWER_BYTES = 1_000_000;
/** The messages a charger page shows. */
export const HISTORY_MESSAGES = 100;
const MAX_CONNECTORS = 64;
const MAX_POINTS = 2000;
const MAX_SESSIONS = 1000;
const MAX_HOURS = 48;

const DIRECTIONS = ["IN", "OUT"] as const;
const FRAME_TYPES = [
  "CALL",
  "CALLRESULT",
  "CALLERROR",
  "CALLRESULTERROR",
  "SEND",
] as const;
const SOURCES = ["ocpp-ws-io", "smart-charge", "protocol-proxy"] as const;
const UNITS = ["connector", "evse"] as const;
const POWER_SOURCES = ["measured", "derived"] as const;

/** What the board of a charger's node answers for its charger page. */
export interface MessagesAnswer {
  messages: StoredMessage[];
  /** The messages that board holds, up to {@link HISTORY_MESSAGES}. */
  total: number;
  sessionData: JsonObject;
}

/** An answer field: its value, or `undefined` when it has the wrong shape. */
type Field<T> = T | undefined;

function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: JsonValue | undefined): Field<string> {
  return typeof value === "string" ? value : undefined;
}

function count(value: JsonValue | undefined): Field<number> {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function nullable<T>(
  read: (value: JsonValue | undefined) => Field<T>,
): (value: JsonValue | undefined) => Field<T | null> {
  return (value) => (value === null ? null : read(value));
}

const maybeText = nullable(text);
const maybeCount = nullable(count);

function oneOf<T extends string>(
  options: readonly T[],
): (value: JsonValue | undefined) => Field<T> {
  return (value) => options.find((option) => option === value);
}

function list<T>(
  value: JsonValue | undefined,
  max: number,
  read: (item: JsonValue) => Field<T>,
): Field<T[]> {
  if (!Array.isArray(value) || value.length > max) return undefined;
  const items = value.map(read);
  return items.every((item): item is T => item !== undefined)
    ? items
    : undefined;
}

/** True when every field read well, which narrows the fields to their types. */
function complete<T extends object>(
  fields: {
    [K in keyof T]: Field<T[K]>;
  },
): fields is { [K in keyof T]: T[K] } {
  return Object.values(fields).every((field) => field !== undefined);
}

function readMessage(value: JsonValue): Field<StoredMessage> {
  if (!isObject(value)) return undefined;
  const fields = {
    id: text(value.id),
    identity: text(value.identity),
    direction: oneOf(DIRECTIONS)(value.direction),
    type: oneOf(FRAME_TYPES)(value.type),
    method: text(value.method),
    messageId: text(value.messageId),
    timestamp: text(value.timestamp),
    protocol: text(value.protocol),
    source: oneOf(SOURCES)(value.source),
  };
  if (!complete(fields)) return undefined;
  const latencyMs = count(value.latencyMs);
  return {
    ...fields,
    ...(value.params !== undefined && { params: value.params }),
    ...(value.payload !== undefined && { payload: value.payload }),
    ...(latencyMs !== undefined && { latencyMs }),
  };
}

/** The messages answer of another board, or `null` when it has the wrong shape. */
export function readMessagesAnswer(
  value: JsonValue | null,
  identity: string,
): MessagesAnswer | null {
  if (!isObject(value) || !isObject(value.sessionData)) return null;
  const messages = list(value.messages, HISTORY_MESSAGES, readMessage);
  const total = count(value.total);
  if (!messages || total === undefined) return null;
  if (messages.some((message) => message.identity !== identity)) return null;
  return { messages, total, sessionData: value.sessionData };
}

/** The newest messages, newest first, that fit in {@link MAX_ANSWER_BYTES}. */
export function newestWithin(messages: StoredMessage[]): StoredMessage[] {
  let used = 0;
  const ends = messages.map((message) => {
    used += JSON.stringify(message).length;
    return used;
  });
  return messages.filter(
    (_, index) => (ends[index] ?? Number.POSITIVE_INFINITY) <= MAX_ANSWER_BYTES,
  );
}

function readStation(value: JsonValue | undefined): Field<StationInfo | null> {
  if (value === null) return null;
  if (!isObject(value)) return undefined;
  const fields = {
    vendor: maybeText(value.vendor),
    model: maybeText(value.model),
    serialNumber: maybeText(value.serialNumber),
    firmwareVersion: maybeText(value.firmwareVersion),
    bootedAt: maybeText(value.bootedAt),
  };
  return complete(fields) ? fields : undefined;
}

function readConnector(value: JsonValue): Field<ConnectorMeter> {
  if (!isObject(value)) return undefined;
  const fields = {
    id: count(value.id),
    status: maybeText(value.status),
    errorCode: maybeText(value.errorCode),
    statusAt: maybeText(value.statusAt),
    powerKw: maybeCount(value.powerKw),
    powerSource: nullable(oneOf(POWER_SOURCES))(value.powerSource),
    energyKwh: maybeCount(value.energyKwh),
    currentA: maybeCount(value.currentA),
    voltageV: maybeCount(value.voltageV),
    socPercent: maybeCount(value.socPercent),
    readAt: maybeText(value.readAt),
    activeTransaction: maybeText(value.activeTransaction),
  };
  return complete(fields) ? fields : undefined;
}

function readPower(value: JsonValue): Field<PowerSeries> {
  if (!isObject(value)) return undefined;
  const fields = {
    connector: count(value.connector),
    points: list(value.points, MAX_POINTS, (point) => {
      if (!isObject(point)) return undefined;
      const reading = { t: text(point.t), kw: count(point.kw) };
      return complete(reading) ? reading : undefined;
    }),
  };
  return complete(fields) ? fields : undefined;
}

function readSession(value: JsonValue): Field<ChargingSession> {
  if (!isObject(value)) return undefined;
  const fields = {
    transactionId: text(value.transactionId),
    connector: maybeCount(value.connector),
    startedAt: maybeText(value.startedAt),
    endedAt: maybeText(value.endedAt),
    energyKwh: maybeCount(value.energyKwh),
    stopReason: maybeText(value.stopReason),
    idTag: maybeText(value.idTag),
  };
  return complete(fields) ? fields : undefined;
}

function readHeatmap(value: JsonValue | undefined): Field<EnergyHeatmap> {
  if (!isObject(value)) return undefined;
  const fields = {
    hours: list(value.hours, MAX_HOURS, text),
    rows: list(value.rows, MAX_CONNECTORS, (row) => {
      if (!isObject(row)) return undefined;
      const cells = {
        connector: count(row.connector),
        kwh: list(row.kwh, MAX_HOURS, maybeCount),
      };
      return complete(cells) ? cells : undefined;
    }),
  };
  return complete(fields) ? fields : undefined;
}

/** The meters answer of another board, or `null` when it has the wrong shape. */
export function readMetersAnswer(
  value: JsonValue | null,
  identity: string,
): ChargerMeters | null {
  if (!isObject(value) || value.identity !== identity) return null;
  const coverage = value.coverage;
  if (!isObject(coverage)) return null;
  const covered = {
    messages: count(coverage.messages),
    readings: count(coverage.readings),
    from: maybeText(coverage.from),
    to: maybeText(coverage.to),
  };
  const fields = {
    identity,
    unit: oneOf(UNITS)(value.unit),
    station: readStation(value.station),
    connectors: list(value.connectors, MAX_CONNECTORS, readConnector),
    power: list(value.power, MAX_CONNECTORS, readPower),
    sessions: list(value.sessions, MAX_SESSIONS, readSession),
    heatmap: readHeatmap(value.heatmap),
    coverage: complete(covered) ? covered : undefined,
  };
  return complete(fields) ? fields : null;
}

/** True when a value fits in one answer. */
export function fitsAnswer(value: JsonValue): boolean {
  return JSON.stringify(value).length <= MAX_ANSWER_BYTES;
}
