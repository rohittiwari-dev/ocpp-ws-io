import { createPlugin, type OCPPPlugin } from "ocpp-ws-io";
import {
  anomalyPlugin,
  circuitBreakerPlugin,
  connectionGuardPlugin,
  heartbeatPlugin,
  metricsPlugin,
  piiRedactorPlugin,
  rateLimitNotifierPlugin,
  sessionLogPlugin,
} from "ocpp-ws-io/plugins";
import { slowCallWarning } from "./middleware.js";
import type { CsmsProtocol } from "./protocols.js";

/**
 * Plugins that need no broker, in the order the docs recommend.
 * @see https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/plugins#recommended-registration-order
 */

/** Kept so the REST API can read its snapshot and Prometheus lines. */
export const metrics = metricsPlugin({ intervalMs: 0 });

/** The app's own plugin, typed for this CSMS's versions. */
export const connectionSetup = createPlugin<CsmsProtocol>({
  name: "connection-setup",
  onConnection(client) {
    client.use(slowCallWarning);
    console.log(
      `[csms] ${client.identity} connected over ${client.protocol}, tenant ${client.session.tenantId}`,
    );
  },
});

export function csmsPlugins(): OCPPPlugin<CsmsProtocol>[] {
  return [
    // Level 4: changes payloads, so it runs first. Keys the demo never handles.
    piiRedactorPlugin({ sensitiveKeys: ["email", "phoneNumber"] }),
    // Level 2: guards connections.
    connectionGuardPlugin({ maxConnections: 1_000 }),
    anomalyPlugin({ reconnectThreshold: 10 }),
    circuitBreakerPlugin({
      failureThreshold: 3,
      resetTimeoutMs: 15_000,
      onStateChange: (identity, from, to) =>
        console.warn(`[circuit] ${identity}: ${from} -> ${to}`),
    }),
    // Level 1: observes.
    heartbeatPlugin(),
    metrics,
    sessionLogPlugin(),
    rateLimitNotifierPlugin({
      sink: {
        send: async (alert) =>
          console.warn(`[rate limit] ${alert.identity}: ${alert.count} events`),
      },
    }),
    connectionSetup,
  ];
}
