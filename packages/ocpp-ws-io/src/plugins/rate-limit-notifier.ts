import { LRUMap } from "../core/lru-map.js";
import type {
  OCPPPlugin,
  PluginLogger,
  SecurityEvent,
} from "../types/index.js";

/**
 * Destination for rate-limit alerts.
 */
export interface AlertSink {
  /** Send an alert payload. Returns a promise that resolves on success. */
  send(payload: RateLimitAlert): void | Promise<void>;
}

export interface RateLimitAlert {
  /** The event type that triggered the alert */
  eventType: "RATE_LIMIT_EXCEEDED" | "CONNECTION_RATE_LIMIT";
  /** Station identity (if known) */
  identity?: string | undefined;
  /** Remote IP address */
  ip?: string | undefined;
  /** ISO 8601 timestamp of the event */
  timestamp: string;
  /** Number of times the event occurred in the current window */
  count: number;
  /** Window duration in ms */
  windowMs: number;
}

export interface RateLimitNotifierOptions {
  /**
   * Where to send alerts. Can be a webhook URL (string), a Kafka-like sink
   * object, or any object with a `send(payload)` method.
   *
   * @example Webhook URL
   * ```ts
   * rateLimitNotifierPlugin({ sink: 'https://alerts.example.com/hook' })
   * ```
   *
   * @example Custom sink
   * ```ts
   * rateLimitNotifierPlugin({
   *   sink: {
   *     send: (alert) => kafka.send({ topic: 'rate-limits', messages: [{ value: JSON.stringify(alert) }] })
   *   }
   * })
   * ```
   */
  sink: string | AlertSink;

  /**
   * Minimum interval (ms) between alerts for the same identity.
   * Prevents alert storms.
   * @default 60000 (1 minute)
   */
  cooldownMs?: number | undefined;

  /**
   * Number of rate-limit events before an alert is sent.
   * @default 1
   */
  threshold?: number | undefined;

  /**
   * Sliding window in ms to count rate limit events.
   * @default 300000 (5 minutes)
   */
  windowMs?: number | undefined;

  /**
   * Maximum number of distinct identities/IPs to track alert state for.
   * Bounds memory under identity/IP churn (LRU eviction of the oldest keys).
   * @default 10000
   */
  maxTrackedKeys?: number | undefined;

  /**
   * Custom HTTP headers for webhook sink.
   */
  headers?: Record<string, string> | undefined;

  /**
   * Optional logger.
   */
  logger?: PluginLogger | undefined;
}

/**
 * Rate Limit Notifier Plugin (Level 1: Passive Hook)
 *
 * Fires alerts to an external sink (webhook URL or custom sink) whenever a
 * client exceeds the server's rate limit. Implements per-identity cooldown
 * and threshold-based alerting to prevent alert storms.
 *
 * @example
 * ```ts
 * server.plugin(rateLimitNotifierPlugin({
 *   sink: 'https://slack.example.com/webhook',
 *   cooldownMs: 120_000,
 *   threshold: 3,
 * }));
 * ```
 */
export function rateLimitNotifierPlugin(
  options: RateLimitNotifierOptions,
): OCPPPlugin {
  const cooldownMs = options.cooldownMs ?? 60_000;
  const threshold = options.threshold ?? 1;
  const windowMs = options.windowMs ?? 300_000;
  const maxTrackedKeys = options.maxTrackedKeys ?? 10_000;
  const log = options.logger;

  // Per-identity sliding window of event timestamps (LRU-bounded against churn).
  const eventWindows = new LRUMap<string, number[]>(maxTrackedKeys);
  // Per-identity cooldown tracker (LRU-bounded against churn).
  const lastAlerted = new LRUMap<string, number>(maxTrackedKeys);

  function getSink(): AlertSink {
    if (typeof options.sink === "string") {
      return {
        async send(payload: RateLimitAlert) {
          await fetch(options.sink as string, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...options.headers,
            },
            body: JSON.stringify(payload),
          });
        },
      };
    }
    return options.sink;
  }

  function pruneWindow(key: string): number[] {
    const now = Date.now();
    const timestamps = eventWindows.get(key) ?? [];
    const valid = timestamps.filter((t) => now - t < windowMs);
    eventWindows.set(key, valid);
    return valid;
  }

  function trackAndAlert(
    identity: string | undefined,
    ip: string | undefined,
    eventType: RateLimitAlert["eventType"],
  ): void {
    const key = identity ?? ip ?? "unknown";
    const now = Date.now();

    // Add to sliding window
    const window = pruneWindow(key);
    window.push(now);

    // Check threshold
    if (window.length < threshold) return;

    // Check cooldown
    const lastTime = lastAlerted.get(key) ?? 0;
    if (now - lastTime < cooldownMs) return;

    // Fire alert
    lastAlerted.set(key, now);

    const sink = getSink();
    const alert: RateLimitAlert = {
      eventType,
      identity,
      ip,
      timestamp: new Date().toISOString(),
      count: window.length,
      windowMs,
    };

    Promise.resolve(sink.send(alert)).catch((err) => {
      log?.error?.("[rate-limit-notifier] Alert delivery failed:", err);
    });
  }

  return {
    name: "rate-limit-notifier",

    onRateLimitExceeded(client, _rawData) {
      trackAndAlert(
        client.identity,
        client.handshake.remoteAddress,
        "RATE_LIMIT_EXCEEDED",
      );
    },

    onSecurityEvent(event: SecurityEvent) {
      if (
        event.type === "RATE_LIMIT_EXCEEDED" ||
        event.type === "CONNECTION_RATE_LIMIT"
      ) {
        trackAndAlert(event.identity, event.ip, event.type);
      }
    },

    onClose() {
      eventWindows.clear();
      lastAlerted.clear();
    },
  };
}
