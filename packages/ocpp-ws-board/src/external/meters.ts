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

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const HEATMAP_HOURS = 24;
const WINDOW_MS = HEATMAP_HOURS * HOUR_MS;
/** Five minutes. */
const POWER_BUCKET_MS = 300_000;
/**
 * Two energy readings further apart than this give no power figure; a reading
 * older than this beside the newest is not current; and power, current,
 * voltage and EV charge are not shown once the newest reading is this old.
 */
const FRESH_MS = HOUR_MS;
const KILO = 1000;
const DECIMAL_BASE = 10;
const KWH_DECIMALS = 3;
const KW_DECIMALS = 2;

/** The measurand a sample without one carries, in OCPP 1.6 (§7.45) and the 2.0.1 and 2.1 schemas. */
const DEFAULT_MEASURAND = "Energy.Active.Import.Register";

type Field = "energyKwh" | "powerKw" | "currentA" | "voltageV" | "socPercent";
type Combine = (values: number[]) => number;

const sum: Combine = (values) =>
  values.reduce((total, value) => total + value, 0);
const max: Combine = (values) => Math.max(...values);
const mean: Combine = (values) => sum(values) / values.length;

const MEASURAND_FIELD: Record<string, Field> = {
  "Energy.Active.Import.Register": "energyKwh",
  "Power.Active.Import": "powerKw",
  "Current.Import": "currentA",
  Voltage: "voltageV",
  SoC: "socPercent",
};

/**
 * For each figure: the unit a sample without one is read in, the units it
 * converts from, and how per-phase samples combine when there is no total.
 * OCPP defaults the unit to Wh; for a non-energy measurand the board reads
 * its natural unit instead, as chargers that leave it out mean.
 */
const FIELDS: Record<
  Field,
  { defaultUnit: string; units: Record<string, number>; combine: Combine }
> = {
  energyKwh: {
    defaultUnit: "Wh",
    units: { Wh: 1 / KILO, kWh: 1 },
    combine: sum,
  },
  powerKw: { defaultUnit: "W", units: { W: 1 / KILO, kW: 1 }, combine: sum },
  currentA: { defaultUnit: "A", units: { A: 1 }, combine: max },
  voltageV: { defaultUnit: "V", units: { V: 1 }, combine: mean },
  socPercent: { defaultUnit: "Percent", units: { Percent: 1 }, combine: max },
};

/** Phase samples that add up to a figure; neutral and line-to-line samples are left out. */
const COMBINED_PHASES = new Set(["L1", "L2", "L3", "L1-N", "L2-N", "L3-N"]);

interface Sample {
  field: Field;
  value: number;
  phase: string | null;
}

interface Snapshot {
  at: number;
  connector: number;
  transactionId: string | null;
  values: Partial<Record<Field, number>>;
}

interface EnergyReading {
  at: number;
  kwh: number;
}

interface Status {
  connector: number;
  status: string;
  errorCode: string | null;
  at: number;
}

interface SessionDraft extends ChargingSession {
  startKwh: number | null;
  stopKwh: number | null;
}

function obj(value: JsonValue | undefined): JsonObject | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value
    : null;
}

function list(value: JsonValue | undefined): JsonValue[] {
  return Array.isArray(value) ? value : [];
}

function str(value: JsonValue | undefined): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

/** A number, or a numeric string as OCPP 1.6 sends meter values. */
function num(value: JsonValue | undefined): number | null {
  const parsed =
    typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null;
}

/** A transaction id: a 2.x string or a 1.6 integer. */
function idOf(value: JsonValue | undefined): string | null {
  return str(value) ?? (num(value) === null ? null : String(value));
}

function timeOf(value: string | null, fallback: number): number {
  const parsed = value === null ? Number.NaN : Date.parse(value);
  return Number.isNaN(parsed) ? fallback : parsed;
}

/** `Map.groupBy`, which the ES2022 library this code compiles against lacks. */
function groupBy<T, K>(items: T[], key: (item: T) => K): Map<K, T[]> {
  return items.reduce((groups, item) => {
    const k = key(item);
    groups.set(k, [...(groups.get(k) ?? []), item]);
    return groups;
  }, new Map<K, T[]>());
}

function last<T>(items: T[], test: (item: T) => boolean): T | undefined {
  return items.filter(test).at(-1);
}

function round(value: number, decimals: number): number {
  const scale = DECIMAL_BASE ** decimals;
  return Math.round(value * scale) / scale;
}

function iso(at: number | null): string | null {
  return at === null ? null : new Date(at).toISOString();
}

function readSample(raw: JsonValue): Sample | null {
  const sample = obj(raw);
  if (!sample || sample.format === "SignedData") return null;
  const field = MEASURAND_FIELD[str(sample.measurand) ?? DEFAULT_MEASURAND];
  if (!field) return null;
  const unitOfMeasure = obj(sample.unitOfMeasure);
  const unit =
    str(sample.unit) ?? str(unitOfMeasure?.unit) ?? FIELDS[field].defaultUnit;
  const factor = FIELDS[field].units[unit];
  const value = num(sample.value);
  if (factor === undefined || value === null) return null;
  const multiplier = num(unitOfMeasure?.multiplier) ?? 0;
  return {
    field,
    value: value * DECIMAL_BASE ** multiplier * factor,
    phase: str(sample.phase),
  };
}

/** One `meterValue` entry: its figures, a total preferred over its phases. */
function readSnapshot(
  raw: JsonValue,
  connector: number,
  transactionId: string | null,
  fallbackAt: number,
): Snapshot[] {
  const meterValue = obj(raw);
  if (!meterValue) return [];
  const samples = list(meterValue.sampledValue).flatMap(
    (sample) => readSample(sample) ?? [],
  );
  const values: Partial<Record<Field, number>> = Object.fromEntries(
    [...new Set(samples.map((sample) => sample.field))].flatMap((field) => {
      const own = samples.filter((sample) => sample.field === field);
      const total = own.find((sample) => sample.phase === null);
      const phases = own
        .filter((sample) => sample.phase && COMBINED_PHASES.has(sample.phase))
        .map((sample) => sample.value);
      if (total) return [[field, total.value]];
      return phases.length > 0 ? [[field, FIELDS[field].combine(phases)]] : [];
    }),
  );
  if (Object.keys(values).length === 0) return [];
  return [
    {
      at: timeOf(str(meterValue.timestamp), fallbackAt),
      connector,
      transactionId,
      values,
    },
  ];
}

function readSnapshots(
  meterValues: JsonValue | undefined,
  connector: number | null,
  transactionId: string | null,
  fallbackAt: number,
): Snapshot[] {
  if (connector === null) return [];
  return list(meterValues).flatMap((meterValue) =>
    readSnapshot(meterValue, connector, transactionId, fallbackAt),
  );
}

function at(message: StoredMessage): number {
  return timeOf(message.timestamp, 0);
}

/** Transactions, from 1.6 StartTransaction and StopTransaction and 2.x TransactionEvent. */
function readSessions(
  calls: StoredMessage[],
  results: StoredMessage[],
): Map<string, SessionDraft> {
  const answers = new Map(
    results
      .filter((result) => result.method === "StartTransaction")
      .map((result) => [result.messageId, obj(result.params)]),
  );
  const drafts = new Map<string, SessionDraft>();
  const draft = (transactionId: string): SessionDraft => {
    const known = drafts.get(transactionId);
    if (known) return known;
    const created: SessionDraft = {
      transactionId,
      connector: null,
      startedAt: null,
      endedAt: null,
      energyKwh: null,
      stopReason: null,
      idTag: null,
      startKwh: null,
      stopKwh: null,
    };
    drafts.set(transactionId, created);
    return created;
  };
  calls.forEach((message) => {
    const params = obj(message.params);
    if (!params) return;
    if (message.method === "StartTransaction") {
      const transactionId = idOf(answers.get(message.messageId)?.transactionId);
      if (!transactionId) return;
      const session = draft(transactionId);
      session.connector = num(params.connectorId);
      session.startedAt = iso(timeOf(str(params.timestamp), at(message)));
      session.idTag = str(params.idTag);
      const meterStart = num(params.meterStart);
      session.startKwh = meterStart === null ? null : meterStart / KILO;
    }
    if (message.method === "StopTransaction") {
      const transactionId = idOf(params.transactionId);
      if (!transactionId) return;
      const session = draft(transactionId);
      session.endedAt = iso(timeOf(str(params.timestamp), at(message)));
      session.stopReason = str(params.reason) ?? "Local";
      session.idTag ??= str(params.idTag);
      const meterStop = num(params.meterStop);
      session.stopKwh = meterStop === null ? null : meterStop / KILO;
    }
    if (message.method === "TransactionEvent") {
      const transactionId = idOf(obj(params.transactionInfo)?.transactionId);
      if (!transactionId) return;
      const session = draft(transactionId);
      const eventAt = iso(timeOf(str(params.timestamp), at(message)));
      session.connector ??= num(obj(params.evse)?.id);
      session.idTag ??= str(obj(params.idToken)?.idToken);
      if (params.eventType === "Started") session.startedAt = eventAt;
      if (params.eventType === "Ended") {
        session.endedAt = eventAt;
        session.stopReason = str(obj(params.transactionInfo)?.stoppedReason);
      }
    }
  });
  return drafts;
}

function readStatus(message: StoredMessage): Status[] {
  const params = obj(message.params);
  const connector = num(params?.connectorId);
  const evse = num(params?.evseId);
  const status = str(params?.connectorStatus) ?? str(params?.status);
  const id = evse ?? connector;
  if (!params || id === null || !status) return [];
  const errorCode = str(params.errorCode);
  return [
    {
      connector: id,
      status,
      errorCode: errorCode === "NoError" ? null : errorCode,
      at: timeOf(str(params.timestamp), at(message)),
    },
  ];
}

function readStation(message: StoredMessage | undefined): StationInfo | null {
  const params = obj(message?.params);
  if (!message || !params) return null;
  const station = obj(params.chargingStation);
  return {
    vendor: str(station?.vendorName) ?? str(params.chargePointVendor),
    model: str(station?.model) ?? str(params.chargePointModel),
    serialNumber:
      str(station?.serialNumber) ?? str(params.chargePointSerialNumber),
    firmwareVersion:
      str(station?.firmwareVersion) ?? str(params.firmwareVersion),
    bootedAt: message.timestamp,
  };
}

function energyReadings(snapshots: Snapshot[]): EnergyReading[] {
  return snapshots.flatMap((snapshot) =>
    snapshot.values.energyKwh === undefined
      ? []
      : [{ at: snapshot.at, kwh: snapshot.values.energyKwh }],
  );
}

/** Consecutive register readings as (start, end, energy) spans; a register that goes back is skipped. */
function energySpans(readings: EnergyReading[]) {
  return readings.slice(1).flatMap((end, index) => {
    const start = readings[index];
    if (!start || end.at <= start.at || end.kwh < start.kwh) return [];
    return [{ from: start.at, to: end.at, kwh: end.kwh - start.kwh }];
  });
}

function derivedPower(readings: EnergyReading[]): { at: number; kw: number }[] {
  return energySpans(readings).flatMap((span) =>
    span.to - span.from > FRESH_MS
      ? []
      : [{ at: span.to, kw: span.kwh / ((span.to - span.from) / HOUR_MS) }],
  );
}

function powerSource(
  measured: number | null,
  derived: number | null,
): ConnectorMeter["powerSource"] {
  if (measured !== null) return "measured";
  return derived === null ? null : "derived";
}

function readConnector(
  id: number,
  snapshots: Snapshot[],
  statuses: Status[],
  sessions: ChargingSession[],
  now: number,
): ConnectorMeter {
  const latestAt = snapshots.at(-1)?.at ?? null;
  // The energy register keeps counting, so its last value stays true; the
  // other figures describe a moment that has passed.
  const live = latestAt !== null && now - latestAt <= FRESH_MS;
  const fresh = snapshots.filter(
    (snapshot) => latestAt !== null && latestAt - snapshot.at <= FRESH_MS,
  );
  const latest = (field: Field): number | null =>
    last(fresh, (snapshot) => snapshot.values[field] !== undefined)?.values[
      field
    ] ?? null;
  const moment = (field: Field) => (live ? latest(field) : null);
  const measured = moment("powerKw");
  const derived = live
    ? (derivedPower(energyReadings(fresh)).at(-1)?.kw ?? null)
    : null;
  const status = statuses.at(-1);
  const powerKw = measured ?? derived;
  return {
    id,
    status: status?.status ?? null,
    errorCode: status?.errorCode ?? null,
    statusAt: iso(status?.at ?? null),
    powerKw: powerKw === null ? null : round(powerKw, KW_DECIMALS),
    powerSource: powerSource(measured, derived),
    energyKwh: latest("energyKwh"),
    currentA: moment("currentA"),
    voltageV: moment("voltageV"),
    socPercent: moment("socPercent"),
    readAt: iso(latestAt),
    activeTransaction:
      sessions.find(
        (session) =>
          session.connector === id && session.startedAt && !session.endedAt,
      )?.transactionId ?? null,
  };
}

function powerSeries(
  connector: number,
  snapshots: Snapshot[],
  since: number,
): PowerSeries[] {
  const measured = snapshots.flatMap((snapshot) =>
    snapshot.values.powerKw === undefined
      ? []
      : [{ at: snapshot.at, kw: snapshot.values.powerKw }],
  );
  const points = (
    measured.length > 0 ? measured : derivedPower(energyReadings(snapshots))
  ).filter((point) => point.at >= since);
  if (points.length === 0) return [];
  const buckets = groupBy(
    points,
    (point) => Math.floor(point.at / POWER_BUCKET_MS) * POWER_BUCKET_MS,
  );
  return [
    {
      connector,
      points: [...buckets]
        .sort(([a], [b]) => a - b)
        .map(([bucket, inBucket]) => ({
          t: new Date(bucket).toISOString(),
          kw: round(mean(inBucket.map((point) => point.kw)), KW_DECIMALS),
        })),
    },
  ];
}

/** Energy per local hour: each span between two readings is spread evenly over the time it covers. */
function heatmap(
  byConnector: Map<number, Snapshot[]>,
  now: number,
  offsetMinutes: number,
): EnergyHeatmap {
  const offset = offsetMinutes * MINUTE_MS;
  const currentHour = Math.floor((now + offset) / HOUR_MS) * HOUR_MS - offset;
  const hours = Array.from(
    { length: HEATMAP_HOURS },
    (_, index) => currentHour - (HEATMAP_HOURS - 1 - index) * HOUR_MS,
  );
  const rows = [...byConnector].flatMap(([connector, snapshots]) => {
    const spans = energySpans(energyReadings(snapshots)).filter(
      (span) => span.to - span.from <= WINDOW_MS,
    );
    if (spans.length === 0) return [];
    const kwh = hours.map((hour) => {
      const parts = spans.flatMap((span) => {
        const overlap =
          Math.min(span.to, hour + HOUR_MS) - Math.max(span.from, hour);
        return overlap > 0
          ? [(span.kwh * overlap) / (span.to - span.from)]
          : [];
      });
      return parts.length > 0 ? round(sum(parts), KWH_DECIMALS) : null;
    });
    return [{ connector, kwh }];
  });
  return { hours: hours.map((hour) => new Date(hour).toISOString()), rows };
}

/**
 * What a charger's stored messages say about its connectors, power, sessions
 * and energy per hour. Reads only what the charger sent and the server's
 * answers to StartTransaction; changes nothing.
 */
export function readMeters(
  identity: string,
  messages: StoredMessage[],
  options: { now: number; offsetMinutes: number },
): ChargerMeters {
  const own = messages.filter((message) => message.identity === identity);
  const chronological = [...own].sort((a, b) => at(a) - at(b));
  const calls = chronological.filter(
    (message) => message.direction === "IN" && message.type === "CALL",
  );
  const results = chronological.filter(
    (message) => message.direction === "OUT" && message.type === "CALLRESULT",
  );
  const drafts = readSessions(calls, results);
  const connectorOf = (transactionId: string | null) =>
    transactionId === null
      ? null
      : (drafts.get(transactionId)?.connector ?? null);

  const snapshots = calls
    .flatMap((message) => {
      const params = obj(message.params);
      if (!params) return [];
      if (message.method === "MeterValues") {
        const transactionId = idOf(params.transactionId);
        const connector = num(params.connectorId) ?? num(params.evseId);
        return readSnapshots(
          params.meterValue,
          connector,
          transactionId,
          at(message),
        );
      }
      if (message.method === "StopTransaction") {
        const transactionId = idOf(params.transactionId);
        return readSnapshots(
          params.transactionData,
          connectorOf(transactionId),
          transactionId,
          at(message),
        );
      }
      if (message.method === "TransactionEvent") {
        const transactionId = idOf(obj(params.transactionInfo)?.transactionId);
        const connector =
          num(obj(params.evse)?.id) ?? connectorOf(transactionId);
        return readSnapshots(
          params.meterValue,
          connector,
          transactionId,
          at(message),
        );
      }
      return [];
    })
    .sort((a, b) => a.at - b.at);

  const sessions: ChargingSession[] = [...drafts.values()]
    .map(({ startKwh, stopKwh, ...session }) => {
      const own = energyReadings(
        snapshots.filter(
          (snapshot) => snapshot.transactionId === session.transactionId,
        ),
      );
      const start = startKwh ?? own[0]?.kwh ?? null;
      const end = stopKwh ?? own.at(-1)?.kwh ?? null;
      return {
        ...session,
        energyKwh:
          start === null || end === null || end < start
            ? null
            : round(end - start, KWH_DECIMALS),
      };
    })
    .sort(
      (a, b) =>
        Date.parse(b.startedAt ?? b.endedAt ?? "") -
        Date.parse(a.startedAt ?? a.endedAt ?? ""),
    );

  const statuses = calls
    .filter((message) => message.method === "StatusNotification")
    .flatMap(readStatus)
    .sort((a, b) => a.at - b.at);
  const byConnector = new Map(
    [...groupBy(snapshots, (snapshot) => snapshot.connector)].sort(
      ([a], [b]) => a - b,
    ),
  );
  const ids = [
    ...new Set([
      ...byConnector.keys(),
      ...statuses.map((status) => status.connector),
      ...sessions.flatMap((session) =>
        session.connector === null ? [] : [session.connector],
      ),
    ]),
  ].sort((a, b) => a - b);
  const since = options.now - WINDOW_MS;
  const newest = chronological.at(-1);

  return {
    identity,
    unit:
      newest?.protocol.startsWith("ocpp1.6") === false ? "evse" : "connector",
    station: readStation(
      last(calls, (message) => message.method === "BootNotification"),
    ),
    connectors: ids.map((id) =>
      readConnector(
        id,
        byConnector.get(id) ?? [],
        statuses.filter((status) => status.connector === id),
        sessions,
        options.now,
      ),
    ),
    power: [...byConnector].flatMap(([connector, own]) =>
      powerSeries(connector, own, since),
    ),
    sessions,
    heatmap: heatmap(byConnector, options.now, options.offsetMinutes),
    coverage: {
      messages: own.length,
      readings: snapshots.length,
      from: chronological[0]?.timestamp ?? null,
      to: newest?.timestamp ?? null,
    },
  };
}
