import type {
  ChargerActivity,
  ClusterGraphCharger,
  StoredMessage,
} from "./types.js";

export const ACTIVITY_WINDOW_MS = 60_000;
const MAX_RECENT_PER_CHARGER = 2000;
const MAX_TRACKED_CHARGERS = 50_000;
const MAX_SEEN_IDS = 1000;

interface RecentSample {
  ts: number;
  inbound: boolean;
  error: boolean;
}

interface ChargerEntry {
  total: number;
  lastMessageAt: string | null;
  lastMessageMs: number;
  recent: RecentSample[];
}

export function emptyActivity(): ChargerActivity {
  return {
    recentMessages: 0,
    inbound: 0,
    outbound: 0,
    errors: 0,
    totalMessages: 0,
    lastMessageAt: null,
  };
}

function isErrorMessage(message: StoredMessage): boolean {
  return message.type === "CALLERROR" || message.type === "CALLRESULTERROR";
}

function parseTime(timestamp: string, fallback: number): number {
  const ms = Date.parse(timestamp);
  return Number.isFinite(ms) ? ms : fallback;
}

function pruneSamples(samples: RecentSample[], cutoff: number): RecentSample[] {
  if (samples.length === 0) return samples;
  let firstKept = 0;
  while (firstKept < samples.length) {
    const sample = samples[firstKept];
    if (!sample || sample.ts >= cutoff) break;
    firstKept += 1;
  }
  const sliced = firstKept > 0 ? samples.slice(firstKept) : samples;
  return sliced.length > MAX_RECENT_PER_CHARGER
    ? sliced.slice(sliced.length - MAX_RECENT_PER_CHARGER)
    : sliced;
}

function toActivity(
  entry: ChargerEntry | undefined,
  cutoff: number,
): ChargerActivity {
  if (!entry) return emptyActivity();
  const kept = pruneSamples(entry.recent, cutoff);
  entry.recent = kept;
  let inbound = 0;
  let outbound = 0;
  let errors = 0;
  for (const sample of kept) {
    if (sample.inbound) inbound += 1;
    else outbound += 1;
    if (sample.error) errors += 1;
  }
  return {
    recentMessages: kept.length,
    inbound,
    outbound,
    errors,
    totalMessages: Math.max(entry.total, kept.length),
    lastMessageAt: entry.lastMessageAt,
  };
}

/**
 * Bounded per-charger message activity tracker for the cluster graph.
 * Live frames arrive through `record`; `snapshot` also folds unseen frames
 * from `store.getMessages()` (for example, restored snapshots or test inserts).
 */
export function createActivityTracker() {
  const chargers = new Map<string, ChargerEntry>();
  const seenRing: string[] = [];
  const seenIds = new Set<string>();

  function rememberId(id: string) {
    if (!id || seenIds.has(id)) return false;
    if (seenRing.length >= MAX_SEEN_IDS) {
      const oldest = seenRing.shift();
      if (oldest) seenIds.delete(oldest);
    }
    seenRing.push(id);
    seenIds.add(id);
    return true;
  }

  function addSample(
    target: Map<string, ChargerEntry>,
    message: StoredMessage,
    cutoff: number,
    now: number,
  ) {
    if (!message.identity) return;
    let entry = target.get(message.identity);
    if (!entry) {
      if (target.size >= MAX_TRACKED_CHARGERS) return;
      entry = {
        total: 0,
        lastMessageAt: null,
        lastMessageMs: -Infinity,
        recent: [],
      };
      target.set(message.identity, entry);
    }
    entry.total += 1;
    const ms = parseTime(message.timestamp, now);
    if (ms >= entry.lastMessageMs) {
      entry.lastMessageMs = ms;
      entry.lastMessageAt = message.timestamp;
    }
    if (ms >= cutoff) {
      entry.recent = pruneSamples(entry.recent, cutoff);
      if (entry.recent.length >= MAX_RECENT_PER_CHARGER) {
        entry.recent.shift();
      }
      entry.recent.push({
        ts: ms,
        inbound: message.direction === "IN",
        error: isErrorMessage(message),
      });
    }
  }

  return {
    record(message: StoredMessage, now = Date.now()) {
      rememberId(message.id);
      addSample(chargers, message, now - ACTIVITY_WINDOW_MS, now);
    },
    forget(identity: string) {
      chargers.delete(identity);
    },
    /** Builds the activity map per identity, folding unseen stored messages. */
    snapshot(
      storedMessages: readonly StoredMessage[] = [],
      now = Date.now(),
    ): Map<string, ChargerActivity> {
      const cutoff = now - ACTIVITY_WINDOW_MS;
      const merged = new Map<string, ChargerEntry>();
      for (const [identity, entry] of chargers) {
        const kept = pruneSamples(entry.recent, cutoff);
        entry.recent = kept;
        merged.set(identity, {
          total: entry.total,
          lastMessageAt: entry.lastMessageAt,
          lastMessageMs: entry.lastMessageMs,
          recent: [...kept],
        });
      }
      for (const message of storedMessages) {
        if (message.id && seenIds.has(message.id)) continue;
        addSample(merged, message, cutoff, now);
      }
      const out = new Map<string, ChargerActivity>();
      for (const [identity, entry] of merged) {
        out.set(identity, toActivity(entry, cutoff));
      }
      return out;
    },
  };
}

export function sumChargerActivity(
  chargers: readonly ClusterGraphCharger[],
): number {
  let sum = 0;
  for (const charger of chargers) sum += charger.activity.recentMessages;
  return sum;
}
