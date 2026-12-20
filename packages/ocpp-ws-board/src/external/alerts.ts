import { createHmac, randomUUID } from "node:crypto";
import type {
  AlertRuleInfo,
  AlertsInfo,
  BoardWebhookPayload,
  WebhookTestResult,
} from "../types/operations.js";
import type { PersistedPart } from "./persist.js";
import { jsonValue } from "./plugin.js";
import type {
  AlertRecord,
  AlertRule,
  BoardAlertEvent,
  BoardAlertOptions,
  BoardWebhookOptions,
  ConnectionRecord,
  JsonValue,
  SecurityEventRecord,
  StoredMessage,
} from "./types.js";

const SECOND_MS = 1000;
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DEFAULT_EVALUATE_MS = 30_000;
const MIN_PERIOD_MS = SECOND_MS;
const DEFAULT_WINDOW_MS = 300_000;
const DEFAULT_MIN_ANSWERS = 20;
const DEFAULT_WEBHOOK_TIMEOUT_MS = 5000;
const MAX_WEBHOOK_TIMEOUT_MS = 60_000;
const MAX_WEBHOOKS = 16;
const MAX_IN_FLIGHT = 32;
const MAX_OPEN = 10_000;
const RESOLVED_KEPT = 200;
/** Chargers whose answers are counted at once; more are not tracked. */
const MAX_TRACKED = 50_000;
/** Each counting window is kept as this many buckets. */
const BUCKETS = 10;
const PERCENT = 100;
const NODE_SUBJECT = "node";
const EVENTS: readonly BoardAlertEvent[] = ["alert.fired", "alert.resolved"];
const RULES: readonly AlertRule[] = ["offline", "errorRate", "authFailures"];
const UNITS: readonly AlertRecord["unit"][] = ["ms", "percent", "count"];

interface WebhookSettings {
  url: string;
  origin: string;
  secret: string | null;
  events: BoardAlertEvent[];
  timeoutMs: number;
}

export interface AlertSettings {
  offline: { afterMs: number } | null;
  errorRate: { percent: number; windowMs: number; minAnswers: number } | null;
  authFailures: { count: number; windowMs: number } | null;
  webhooks: WebhookSettings[];
  evaluateEveryMs: number;
  onError: (error: Error) => void;
}

/** What the rules found on one check: one alert each that should be open. */
type Finding = Pick<
  AlertRecord,
  "rule" | "subject" | "severity" | "message" | "value" | "threshold" | "unit"
>;

function period(name: string, value: number | undefined, fallback: number) {
  const ms = value ?? fallback;
  if (!Number.isFinite(ms) || ms < MIN_PERIOD_MS)
    throw new RangeError(`${name} must be at least ${MIN_PERIOD_MS} ms`);
  return ms;
}

function wholeNumber(name: string, value: number) {
  if (!Number.isInteger(value) || value < 1)
    throw new RangeError(`${name} must be a whole number of at least 1`);
  return value;
}

function readWebhook(
  hook: BoardWebhookOptions,
  index: number,
): WebhookSettings {
  const name = `alerts.webhooks[${index}]`;
  const url = URL.canParse(hook?.url) ? new URL(hook.url) : null;
  if (!url || !["http:", "https:"].includes(url.protocol))
    throw new TypeError(`${name}.url must be an http: or https: URL`);
  if (
    hook.secret !== undefined &&
    (typeof hook.secret !== "string" || hook.secret === "")
  )
    throw new TypeError(`${name}.secret must be a non-empty string`);
  const events = hook.events ?? [...EVENTS];
  if (
    !Array.isArray(events) ||
    events.length === 0 ||
    !events.every((event) => EVENTS.includes(event))
  )
    throw new TypeError(
      `${name}.events must list alert.fired, alert.resolved or both`,
    );
  const timeoutMs = hook.timeoutMs ?? DEFAULT_WEBHOOK_TIMEOUT_MS;
  if (
    !Number.isFinite(timeoutMs) ||
    timeoutMs <= 0 ||
    timeoutMs > MAX_WEBHOOK_TIMEOUT_MS
  )
    throw new RangeError(
      `${name}.timeoutMs must be above 0 and at most ${MAX_WEBHOOK_TIMEOUT_MS}`,
    );
  return {
    url: url.href,
    origin: url.origin,
    secret: hook.secret ?? null,
    events: [...new Set(events)],
    timeoutMs,
  };
}

/** Checks `alerts` before the board starts anything, so a bad option leaves nothing running. */
export function readAlertOptions(options: BoardAlertOptions): AlertSettings {
  const { offline, errorRate, authFailures } = options;
  if (errorRate && !(errorRate.percent > 0 && errorRate.percent <= PERCENT))
    throw new RangeError(
      "alerts.errorRate.percent must be above 0 and at most 100",
    );
  const webhooks = options.webhooks ?? [];
  if (!Array.isArray(webhooks) || webhooks.length > MAX_WEBHOOKS)
    throw new RangeError(
      `alerts.webhooks must be a list of at most ${MAX_WEBHOOKS}`,
    );
  return {
    offline: offline
      ? {
          afterMs: period(
            "alerts.offline.afterMs",
            offline.afterMs,
            Number.NaN,
          ),
        }
      : null,
    errorRate: errorRate
      ? {
          percent: errorRate.percent,
          windowMs: period(
            "alerts.errorRate.windowMs",
            errorRate.windowMs,
            DEFAULT_WINDOW_MS,
          ),
          minAnswers: wholeNumber(
            "alerts.errorRate.minAnswers",
            errorRate.minAnswers ?? DEFAULT_MIN_ANSWERS,
          ),
        }
      : null,
    authFailures: authFailures
      ? {
          count: wholeNumber("alerts.authFailures.count", authFailures.count),
          windowMs: period(
            "alerts.authFailures.windowMs",
            authFailures.windowMs,
            DEFAULT_WINDOW_MS,
          ),
        }
      : null,
    webhooks: webhooks.map(readWebhook),
    evaluateEveryMs: period(
      "alerts.evaluateEveryMs",
      options.evaluateEveryMs,
      DEFAULT_EVALUATE_MS,
    ),
    onError: options.onError ?? ((error: Error) => console.warn(error.message)),
  };
}

interface Bucket {
  start: number;
  total: number;
  hits: number;
}

/** Counts events per key over a sliding window, kept as a few buckets per key. */
function createCounter(windowMs: number) {
  const size = windowMs / BUCKETS;
  const counts = new Map<string, Bucket[]>();
  const live = (buckets: Bucket[], now: number) =>
    buckets.filter((bucket) => bucket.start > now - windowMs);
  return {
    add(key: string, hit: boolean, now: number) {
      const buckets = counts.get(key);
      if (!buckets && counts.size >= MAX_TRACKED) return;
      const start = Math.floor(now / size) * size;
      const kept = live(buckets ?? [], now);
      const last = kept.at(-1);
      const current =
        last?.start === start ? last : { start, total: 0, hits: 0 };
      const rest = last?.start === start ? kept.slice(0, -1) : kept;
      counts.set(key, [
        ...rest,
        {
          start,
          total: current.total + 1,
          hits: current.hits + Number(hit),
        },
      ]);
    },
    /** Every key's totals within the window; keys with none left are dropped. */
    read(now: number) {
      return [...counts].flatMap(([key, buckets]) => {
        const kept = live(buckets, now);
        if (kept.length === 0) {
          counts.delete(key);
          return [];
        }
        counts.set(key, kept);
        const total = kept.reduce((sum, bucket) => sum + bucket.total, 0);
        const hits = kept.reduce((sum, bucket) => sum + bucket.hits, 0);
        return [{ key, total, hits }];
      });
    },
  };
}

/** Why fetch failed, with its cause (such as ECONNREFUSED). Never the URL's path. */
function fetchFailure(error: Error) {
  return error.cause instanceof Error
    ? `${error.message}: ${error.cause.message}`
    : error.message;
}

function duration(ms: number) {
  if (ms >= HOUR_MS)
    return `${Math.floor(ms / HOUR_MS)} h ${Math.floor((ms % HOUR_MS) / MINUTE_MS)} min`;
  if (ms >= MINUTE_MS) return `${Math.floor(ms / MINUTE_MS)} min`;
  return `${Math.floor(ms / SECOND_MS)} s`;
}

const ANSWERS: ReadonlySet<StoredMessage["type"]> = new Set([
  "CALLRESULT",
  "CALLERROR",
  "CALLRESULTERROR",
]);

function isAlertRecord(value: JsonValue): value is JsonValue & AlertRecord {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return false;
  const record: { [key: string]: JsonValue | undefined } = value;
  const text = ["id", "subject", "message", "firedAt"].every(
    (key) => typeof record[key] === "string",
  );
  const numbers = ["value", "threshold"].every(
    (key) => typeof record[key] === "number",
  );
  return (
    text &&
    numbers &&
    RULES.some((rule) => rule === record.rule) &&
    UNITS.some((unit) => unit === record.unit) &&
    (record.severity === "warning" || record.severity === "critical") &&
    (record.resolvedAt === undefined || typeof record.resolvedAt === "string")
  );
}

export interface AlertSources {
  /** This board's charger records. */
  localChargers(): Promise<ConnectionRecord[]>;
  /** True while another node of the cluster has the charger online. */
  onlineElsewhere(identity: string): boolean;
  /** This board's cluster node name, or null without `cluster`. */
  node(): string | null;
}

export function createAlerts(settings: AlertSettings, sources: AlertSources) {
  const { offline, errorRate, authFailures, onError } = settings;
  const startedAt = Date.now();
  const answers = createCounter(errorRate?.windowMs ?? DEFAULT_WINDOW_MS);
  const failures = createCounter(authFailures?.windowMs ?? DEFAULT_WINDOW_MS);
  const open = new Map<string, AlertRecord>();
  let resolved: AlertRecord[] = [];
  const inFlight = new Map<AbortController, Promise<WebhookTestResult>>();
  let evaluating = false;
  let closed = false;

  const keyOf = (alert: Pick<AlertRecord, "rule" | "subject">) =>
    `${alert.rule}:${alert.subject}`;

  function offlineFindings(
    records: ConnectionRecord[],
    now: number,
  ): Finding[] {
    if (!offline) return [];
    return records.flatMap((record) => {
      const left = record.disconnectedAt
        ? Date.parse(record.disconnectedAt)
        : Number.NaN;
      const away = now - left;
      const due =
        record.status !== "online" &&
        away >= offline.afterMs &&
        !sources.onlineElsewhere(record.identity);
      if (!due) return [];
      return [
        {
          rule: "offline" as const,
          subject: record.identity,
          severity: "warning" as const,
          message: `${record.identity} has been offline for ${duration(away)} (alert after ${duration(offline.afterMs)})`,
          value: away,
          threshold: offline.afterMs,
          unit: "ms" as const,
        },
      ];
    });
  }

  function errorRateFindings(now: number): Finding[] {
    if (!errorRate) return [];
    return answers.read(now).flatMap(({ key, total, hits }) => {
      const share = Math.round((hits * PERCENT * BUCKETS) / total) / BUCKETS;
      if (total < errorRate.minAnswers || share < errorRate.percent) return [];
      return [
        {
          rule: "errorRate" as const,
          subject: key,
          severity: "warning" as const,
          message: `${share}% of ${key}'s last ${total} answers were errors (alert at ${errorRate.percent}%)`,
          value: share,
          threshold: errorRate.percent,
          unit: "percent" as const,
        },
      ];
    });
  }

  function authFindings(now: number): Finding[] {
    if (!authFailures) return [];
    return failures.read(now).flatMap(({ total }) => {
      if (total < authFailures.count) return [];
      return [
        {
          rule: "authFailures" as const,
          subject: NODE_SUBJECT,
          severity: "critical" as const,
          message: `${total} charger authentication failures in ${duration(authFailures.windowMs)} (alert at ${authFailures.count})`,
          value: total,
          threshold: authFailures.count,
          unit: "count" as const,
        },
      ];
    });
  }

  /**
   * A counted rule resolves only once a whole window has been counted, so an
   * alert restored after a restart is not resolved by an empty window.
   */
  function canResolve(rule: AlertRule, now: number) {
    const windows: Record<AlertRule, number> = {
      offline: 0,
      errorRate: errorRate?.windowMs ?? 0,
      authFailures: authFailures?.windowMs ?? 0,
    };
    return now - startedAt >= windows[rule];
  }

  function failure(hook: WebhookSettings, reason: string, status?: number) {
    return {
      origin: hook.origin,
      ok: false,
      error: reason,
      ...(status === undefined ? {} : { status }),
    };
  }

  /** One POST. Never rejects: a failure is reported and returned. */
  async function deliver(
    hook: WebhookSettings,
    payload: BoardWebhookPayload,
    controller: AbortController,
  ): Promise<WebhookTestResult> {
    const body = JSON.stringify(payload);
    const timestamp = String(Date.now());
    const signature: Record<string, string> = hook.secret
      ? {
          "x-board-signature": `sha256=${createHmac("sha256", hook.secret)
            .update(`${timestamp}.${body}`)
            .digest("hex")}`,
        }
      : {};
    const timer = setTimeout(() => controller.abort(), hook.timeoutMs);
    try {
      const response = await fetch(hook.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "user-agent": "ocpp-ws-board",
          "x-board-event": payload.type,
          "x-board-timestamp": timestamp,
          ...signature,
        },
        body,
        redirect: "error",
        signal: controller.signal,
      });
      await response.body?.cancel();
      if (response.ok)
        return { origin: hook.origin, ok: true, status: response.status };
      const reason = `answered ${response.status}`;
      onError(
        new Error(
          `ocpp-ws-board: webhook ${payload.type} to ${hook.origin} failed: ${reason}`,
        ),
      );
      return failure(hook, reason, response.status);
    } catch (error: unknown) {
      if (closed) return failure(hook, "the board closed");
      const reason = controller.signal.aborted
        ? `no answer within ${hook.timeoutMs} ms`
        : fetchFailure(
            error instanceof Error ? error : new Error(String(error)),
          );
      onError(
        new Error(
          `ocpp-ws-board: webhook ${payload.type} to ${hook.origin} failed: ${reason}`,
        ),
      );
      return failure(hook, reason);
    } finally {
      clearTimeout(timer);
    }
  }

  async function settle(
    controller: AbortController,
    delivery: Promise<WebhookTestResult>,
  ) {
    try {
      return await delivery;
    } finally {
      inFlight.delete(controller);
    }
  }

  async function send(hook: WebhookSettings, payload: BoardWebhookPayload) {
    if (closed) return failure(hook, "the board closed");
    if (inFlight.size >= MAX_IN_FLIGHT) {
      const reason = `${MAX_IN_FLIGHT} deliveries already in flight`;
      onError(
        new Error(
          `ocpp-ws-board: webhook ${payload.type} to ${hook.origin} skipped: ${reason}`,
        ),
      );
      return failure(hook, reason);
    }
    const controller = new AbortController();
    const delivery = settle(controller, deliver(hook, payload, controller));
    inFlight.set(controller, delivery);
    return delivery;
  }

  function announce(type: BoardAlertEvent, alert: AlertRecord) {
    const payload: BoardWebhookPayload = {
      type,
      sentAt: new Date().toISOString(),
      node: sources.node(),
      alert,
    };
    settings.webhooks
      .filter((hook) => hook.events.includes(type))
      .forEach((hook) => void send(hook, payload));
  }

  function reconcile(findings: Finding[], now: number) {
    const due = new Map(findings.map((finding) => [keyOf(finding), finding]));
    const stamp = new Date(now).toISOString();
    [...open]
      .filter(([key, alert]) => !due.has(key) && canResolve(alert.rule, now))
      .forEach(([key, alert]) => {
        open.delete(key);
        const done = { ...alert, resolvedAt: stamp };
        resolved = [done, ...resolved].slice(0, RESOLVED_KEPT);
        announce("alert.resolved", done);
      });
    [...due].forEach(([key, finding]) => {
      const known = open.get(key);
      if (known) {
        open.set(key, {
          ...known,
          value: finding.value,
          message: finding.message,
        });
        return;
      }
      if (open.size >= MAX_OPEN) return;
      const alert: AlertRecord = {
        ...finding,
        id: randomUUID(),
        firedAt: stamp,
      };
      open.set(key, alert);
      announce("alert.fired", alert);
    });
  }

  async function evaluate() {
    if (evaluating || closed) return;
    evaluating = true;
    try {
      const now = Date.now();
      const records = offline ? await sources.localChargers() : [];
      reconcile(
        [
          ...offlineFindings(records, now),
          ...errorRateFindings(now),
          ...authFindings(now),
        ],
        now,
      );
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      onError(new Error(`ocpp-ws-board: alert check failed: ${reason}`));
    } finally {
      evaluating = false;
    }
  }

  const timer = setInterval(() => void evaluate(), settings.evaluateEveryMs);
  timer.unref();

  const rules: AlertRuleInfo[] = [
    ...(offline
      ? [
          {
            rule: "offline" as const,
            threshold: offline.afterMs,
            unit: "ms" as const,
          },
        ]
      : []),
    ...(errorRate
      ? [
          {
            rule: "errorRate" as const,
            threshold: errorRate.percent,
            unit: "percent" as const,
            windowMs: errorRate.windowMs,
            minAnswers: errorRate.minAnswers,
          },
        ]
      : []),
    ...(authFailures
      ? [
          {
            rule: "authFailures" as const,
            threshold: authFailures.count,
            unit: "count" as const,
            windowMs: authFailures.windowMs,
          },
        ]
      : []),
  ];

  const part: PersistedPart = {
    key: "alerts",
    snapshot: () => jsonValue({ open: [...open.values()], resolved }),
    restore(value) {
      if (typeof value !== "object" || value === null || Array.isArray(value))
        return;
      const saved: { [key: string]: JsonValue | undefined } = value;
      const list = (entries: JsonValue | undefined) =>
        Array.isArray(entries) ? entries.filter(isAlertRecord) : [];
      list(saved.open)
        .filter((alert) => alert.resolvedAt === undefined)
        .slice(0, MAX_OPEN)
        .forEach((alert) => open.set(keyOf(alert), alert));
      resolved = list(saved.resolved).slice(0, RESOLVED_KEPT);
    },
  };

  return {
    part,
    /** Counts a charger's answers for `errorRate`. */
    noteMessage(message: StoredMessage) {
      if (errorRate && ANSWERS.has(message.type))
        answers.add(
          message.identity,
          message.type !== "CALLRESULT",
          Date.now(),
        );
    },
    /** Counts authentication failures for `authFailures`. */
    noteSecurity(event: SecurityEventRecord) {
      if (authFailures && event.category === "AUTH_FAILED")
        failures.add(NODE_SUBJECT, true, Date.now());
    },
    evaluate,
    info(): AlertsInfo {
      const newestFirst = [...open.values()].sort((a, b) =>
        b.firedAt.localeCompare(a.firedAt),
      );
      return {
        configured: true,
        evaluateEveryMs: settings.evaluateEveryMs,
        rules,
        webhooks: settings.webhooks.map(({ origin, events }) => ({
          origin,
          events,
        })),
        open: newestFirst,
        resolved,
      };
    },
    /** Sends an `alert.test` to every webhook and reports each answer. */
    async testWebhooks(): Promise<WebhookTestResult[]> {
      const payload: BoardWebhookPayload = {
        type: "alert.test",
        sentAt: new Date().toISOString(),
        node: sources.node(),
        alert: null,
      };
      return Promise.all(settings.webhooks.map((hook) => send(hook, payload)));
    },
    /** Stops the checks and ends every webhook still in flight. */
    async close() {
      closed = true;
      clearInterval(timer);
      [...inFlight.keys()].forEach((controller) => controller.abort());
      await Promise.all(inFlight.values());
    },
  };
}
