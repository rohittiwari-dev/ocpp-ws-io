import { clearInterval, setInterval } from "node:timers";
import type {
  AdapterHealthReport,
  AdapterHealthSample,
  AdapterWarning,
  JsonObject,
  JsonValue,
} from "./types.js";

const SAMPLE_INTERVAL_MS = 10_000;
/** Ten minutes of samples at one per interval. */
const MAX_SAMPLES = 60;
const MS_PER_MINUTE = 60_000;

function isJsonObject(value: JsonValue | null): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function count(metrics: JsonObject, key: string): number | null {
  const value = metrics[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function toSample(metrics: JsonObject): AdapterHealthSample {
  return {
    at: new Date().toISOString(),
    pendingMessages: count(metrics, "pendingMessages"),
    pollErrors: count(metrics, "pollErrors"),
    streamOverruns: count(metrics, "streamOverruns"),
  };
}

/** How much a counter grew across the retained samples, and over how many minutes. */
function rise(
  samples: readonly AdapterHealthSample[],
  key: "pollErrors" | "streamOverruns",
) {
  const first = samples.find((sample) => sample[key] !== null);
  const last = [...samples].reverse().find((sample) => sample[key] !== null);
  if (!first || !last || first === last) return null;
  const grew = (last[key] ?? 0) - (first[key] ?? 0);
  const minutes = Math.max(
    1,
    Math.round((Date.parse(last.at) - Date.parse(first.at)) / MS_PER_MINUTE),
  );
  return grew > 0 ? ` It rose by ${grew} in the last ${minutes} min.` : "";
}

/** Warnings an operator should act on, from the counters `RedisAdapter.metrics()` reports. */
export function adapterWarnings(
  latest: JsonObject | null,
  samples: readonly AdapterHealthSample[],
): AdapterWarning[] {
  if (!latest) return [];
  const warnings: AdapterWarning[] = [];
  const pollErrors = count(latest, "pollErrors");
  if (pollErrors !== null && pollErrors > 0) {
    warnings.push({
      kind: "pollErrors",
      message: `${pollErrors} stream read ${pollErrors === 1 ? "failure" : "failures"} since the adapter started: messages from other nodes are not reaching this one.${rise(samples, "pollErrors") ?? ""}`,
    });
  }
  const overruns = count(latest, "streamOverruns");
  if (overruns !== null && overruns > 0) {
    warnings.push({
      kind: "streamOverruns",
      message: `This node fell a whole stream behind ${overruns} ${overruns === 1 ? "time" : "times"}, so messages may have been trimmed before it read them. Raise streamMaxLen, or find what blocks the event loop.${rise(samples, "streamOverruns") ?? ""}`,
    });
  }
  const lastPollError = latest.lastPollError;
  if (typeof lastPollError === "string" && lastPollError) {
    warnings.push({
      kind: "lastPollError",
      message: `Last stream read error: ${lastPollError}`,
    });
  }
  const details = latest.streamDetails;
  if (isJsonObject(details)) {
    const failed = Object.values(details).filter((length) => length === -1);
    if (failed.length > 0) {
      warnings.push({
        kind: "streamLength",
        message: `The adapter could not read the length of ${failed.length} ${failed.length === 1 ? "stream" : "streams"}.`,
      });
    }
  }
  return warnings;
}

/**
 * Samples the adapter's metrics every 10 seconds and keeps the last 10 minutes.
 * A report taken when the newest sample is older than that samples first.
 */
export function createAdapterHealth(
  readMetrics: () => Promise<JsonValue | null>,
) {
  const samples: AdapterHealthSample[] = [];
  let latest: JsonObject | null = null;
  let inFlight: Promise<void> | null = null;

  async function read() {
    try {
      const metrics = await readMetrics();
      latest = isJsonObject(metrics) ? metrics : null;
      if (!latest) return;
      samples.push(toSample(latest));
      if (samples.length > MAX_SAMPLES) samples.shift();
    } catch {
      latest = null;
    } finally {
      inFlight = null;
    }
  }

  /** One read at a time: a slow adapter cannot pile up overlapping reads. */
  function sample(): Promise<void> {
    inFlight ??= read();
    return inFlight;
  }

  const timer = setInterval(sample, SAMPLE_INTERVAL_MS);
  timer.unref();

  async function report(): Promise<AdapterHealthReport> {
    const newest = samples.at(-1);
    if (!newest || Date.now() - Date.parse(newest.at) >= SAMPLE_INTERVAL_MS) {
      await sample();
    }
    return {
      available: latest !== null,
      latest,
      samples: [...samples],
      warnings: adapterWarnings(latest, samples),
    };
  }

  return { report, cleanup: () => clearInterval(timer) };
}
