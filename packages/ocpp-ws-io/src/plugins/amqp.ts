import type { OCPPPlugin } from "../types/index.js";
import type { AsyncWorkerPlugin } from "./async-worker.js";
import { ignoreRejection } from "./ignore-rejection.js";
import { percentEncode } from "./percent-encode.js";

/** `.` separates routing-key words; `*` and `#` are the binding wildcards. */
const ROUTING_WORD_SPECIAL = ".*#";

/**
 * Minimal AMQP channel contract — compatible with `amqplib`.
 * Users bring their own AMQP dependency; this plugin does not bundle one.
 */
export interface AmqpChannelLike {
  /** Publish a message to an exchange with a routing key. */
  publish(
    exchange: string,
    routingKey: string,
    content: Buffer,
    options?: Record<string, unknown>,
  ): boolean;
  /** Close the channel. */
  close(): Promise<void> | void;
}

export type AmqpEvent =
  | "connect"
  | "disconnect"
  | "message"
  | "security"
  | "auth_failed"
  | "eviction";

/**
 * Options for the AMQP plugin.
 */
export interface AmqpPluginOptions {
  /**
   * User-provided AMQP channel (from `amqplib`).
   * The plugin does NOT manage connections — users provide a ready channel.
   *
   * @example
   * ```ts
   * const conn = await amqp.connect('amqp://localhost');
   * const channel = await conn.createChannel();
   * await channel.assertExchange('ocpp.events', 'topic', { durable: true });
   * ```
   */
  channel: AmqpChannelLike;

  /**
   * Called when a publish throws — in practice, when the channel has closed.
   *
   * The plugin does not manage the channel and does not reconnect, so once
   * amqplib closes it every later publish throws and is swallowed. Without
   * this the plugin goes quiet and stays quiet with no signal. Supply it to
   * detect that and re-create the channel yourself.
   *
   * Purely observational — it cannot retry, and the plugin's behaviour is
   * unchanged whether or not it is set.
   */
  onError?:
    | ((error: Error, ctx: { event: string; routingKey: string }) => void)
    | undefined;

  /**
   * Exchange to publish to.
   * @default "ocpp.events"
   */
  exchange?: string | undefined;

  /**
   * Routing key pattern. `{event}` and `{identity}` are interpolated. The
   * charger chooses its identity, so `%`, `.`, `*` and `#` in it are
   * percent-encoded (`a.b` is `a%2Eb`): it stays one word.
   * @default "ocpp.{event}.{identity}"
   */
  routingKey?: string | undefined;

  /**
   * Which events to publish.
   * @default ["connect", "disconnect", "message", "security"]
   */
  events?: AmqpEvent[] | undefined;

  /**
   * AMQP publish options.
   */
  publishOptions?:
    | {
        /** Mark messages as persistent (survives broker restart). @default true */
        persistent?: boolean | undefined;
        /** Message priority (0-9). */
        priority?: number | undefined;
        /** Content type header. @default "application/json" */
        contentType?: string | undefined;
      }
    | undefined;

  /**
   * Include full message payloads.
   * @default false
   */
  includePayload?: boolean | undefined;

  /**
   * Optional async worker for non-blocking publishes.
   */
  worker?: AsyncWorkerPlugin | undefined;
}

/**
 * Publishes OCPP events to an AMQP exchange (RabbitMQ, Azure Service Bus, etc).
 *
 * For enterprise integrations where guaranteed delivery and topic-based
 * routing are critical. Uses AMQP `topic` exchange by default so consumers
 * can subscribe to specific event patterns.
 *
 * @example
 * ```ts
 * import amqp from 'amqplib';
 * import { amqpPlugin } from 'ocpp-ws-io/plugins';
 *
 * const conn = await amqp.connect('amqp://localhost');
 * const channel = await conn.createChannel();
 * await channel.assertExchange('ocpp.events', 'topic', { durable: true });
 *
 * server.plugin(amqpPlugin({
 *   channel,
 *   exchange: 'ocpp.events',
 *   events: ['connect', 'disconnect', 'message', 'security'],
 * }));
 *
 * // Consumer binds:
 * // ocpp.connect.*     — all connection events
 * // ocpp.message.CP-101 — messages from CP-101
 * // ocpp.security.*    — all security events
 * ```
 */
export function amqpPlugin(options: AmqpPluginOptions): OCPPPlugin {
  const exchange = options.exchange ?? "ocpp.events";
  const routingKeyPattern = options.routingKey ?? "ocpp.{event}.{identity}";
  const allowedEvents = new Set<AmqpEvent>(
    options.events ?? ["connect", "disconnect", "message", "security"],
  );
  const pubOpts = {
    persistent: options.publishOptions?.persistent ?? true,
    contentType: options.publishOptions?.contentType ?? "application/json",
    ...(options.publishOptions?.priority !== undefined && {
      priority: options.publishOptions.priority,
    }),
  };
  // Keyed by the client object rather than the identity string. A duplicate
  // identity evicts the older connection, and the new connection's
  // onConnection fires before the evicted socket's onDisconnect — so keyed by
  // identity, that late disconnect reads and deletes the entry the
  // replacement had just written. A WeakMap also releases an evicted client
  // without waiting for its close to arrive.
  const connectionTimes = new WeakMap<object, number>();

  function buildRoutingKey(event: string, identity?: string): string {
    // Replacer functions, so `$&` and the like in an identity stay literal.
    const word =
      identity === undefined
        ? "server"
        : percentEncode(identity, ROUTING_WORD_SPECIAL);
    return routingKeyPattern
      .replace("{event}", () => event)
      .replace("{identity}", () => word);
  }

  function send(
    event: string,
    identity: string | undefined,
    data: Record<string, unknown>,
  ): void {
    // Sub-typed events carry a suffix in the routing key ("message.inbound"),
    // but `events` is configured with base names ("message"). Gate on the base
    // or every sub-typed event is silently dropped.
    const base = event.split(".")[0] as AmqpEvent;
    if (!allowedEvents.has(base)) return;

    const routingKey = buildRoutingKey(event, identity);
    const content = Buffer.from(JSON.stringify(data));

    if (options.worker) {
      options.worker.enqueue("amqp-publish", async () => {
        options.channel.publish(exchange, routingKey, content, pubOpts);
      });
    } else {
      // channel.publish is synchronous (writes to TCP buffer)
      try {
        options.channel.publish(exchange, routingKey, content, pubOpts);
      } catch (err) {
        // A closed channel throws here and keeps throwing, so this is the
        // only place the plugin can report that it has gone dead.
        if (options.onError) {
          try {
            options.onError(err as Error, { event, routingKey });
          } catch {
            // An onError that throws must not break message processing.
          }
        }
      }
    }
  }

  return {
    name: "amqp",

    onConnection(client) {
      connectionTimes.set(client, Date.now());

      send("connect", client.identity, {
        identity: client.identity,
        ip: client.handshake.remoteAddress,
        protocol: client.protocol,
        timestamp: new Date().toISOString(),
      });
    },

    onDisconnect(client, code, reason) {
      const startTime = connectionTimes.get(client);
      const durationSec = startTime
        ? Math.round((Date.now() - startTime) / 1000)
        : 0;
      connectionTimes.delete(client);

      send("disconnect", client.identity, {
        identity: client.identity,
        code,
        reason,
        durationSec,
        timestamp: new Date().toISOString(),
      });
    },

    onMessage(client, payload) {
      const msgData: Record<string, unknown> = {
        identity: client.identity,
        direction: payload.direction,
        messageType: payload.message[0],
        timestamp: payload.ctx.timestamp,
      };

      if (payload.message[0] === 2 && payload.message[2]) {
        msgData.method = payload.message[2];
      }

      if (payload.ctx.latencyMs !== undefined) {
        msgData.latencyMs = payload.ctx.latencyMs;
      }

      if (options.includePayload) {
        msgData.payload = payload.message;
      }

      send(`message.${payload.direction}`, client.identity, msgData);
    },

    onSecurityEvent(event) {
      send("security", event.identity, {
        type: event.type,
        identity: event.identity,
        ip: event.ip,
        timestamp: event.timestamp,
        details: event.details,
      });
    },

    onAuthFailed(handshake, code, reason) {
      send("auth_failed", handshake.identity, {
        identity: handshake.identity,
        ip: handshake.remoteAddress,
        code,
        reason,
        timestamp: new Date().toISOString(),
      });
    },

    onEviction(evictedClient, newClient) {
      send("eviction", evictedClient.identity, {
        identity: evictedClient.identity,
        evictedBy: newClient.handshake.remoteAddress,
        timestamp: new Date().toISOString(),
      });
    },

    onClosing() {
      // Publish server-closing event
      send("closing", undefined, {
        timestamp: new Date().toISOString(),
      });
    },

    onClose() {
      // connectionTimes is a WeakMap — entries are released with their clients.
      try {
        // amqplib's close() rejects on a channel already closed (report X13).
        void ignoreRejection(options.channel.close());
      } catch {
        // Ignore — channel may already be closed
      }
    },
  };
}
