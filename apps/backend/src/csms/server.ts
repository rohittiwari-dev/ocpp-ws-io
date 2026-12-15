import { OCPPServer, SecurityProfile } from "ocpp-ws-io";
import { config } from "../config.js";
import { chargerAuth } from "./auth.js";
import { board } from "./board.js";
import { registerHandlers } from "./handlers/index.js";
import { tenantFromQuery } from "./middleware.js";
import { csmsPlugins } from "./plugins.js";
import { CSMS_PROTOCOLS } from "./protocols.js";
import "./session.js";
import { createSmartCharging } from "./smart-charging.js";
import { TransactionStore } from "./transactions.js";

/**
 * The CSMS: one server for OCPP 1.6, 2.0.1 and 2.1, chargers on
 * /ocpp/:identity, security profile 1, schema checks both ways.
 * @see https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/quick-start
 * @see https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/api-reference#ocppserver
 */
export function createCsms() {
  const server = new OCPPServer({
    protocols: CSMS_PROTOCOLS,
    securityProfile: SecurityProfile.BASIC_AUTH,
    strictMode: true,
    duplicateConnection: "replace",
    // Unknown chargers get HTTP 404 before auth runs. A real CSMS looks the identity up in its database.
    isKnownIdentity: (identity) => identity.startsWith("CP-"),
    callTimeoutMs: 15_000,
    handlerTimeoutMs: 10_000,
    pingIntervalMs: 30_000,
    rateLimit: { limit: 50, windowMs: 1_000, onLimitExceeded: "ignore" },
    healthEndpoint: { auth: { bearer: config.metricsToken } },
    logging: { prettify: true },
  });

  server.use(tenantFromQuery);
  server.auth(chargerAuth);
  server.plugin(...csmsPlugins(), board.plugin);

  server.on("securityEvent", (event) => {
    console.warn(`[security] ${event.type} ${event.identity ?? ""}`);
  });

  const transactions = new TransactionStore();
  const smartCharging = createSmartCharging(server);
  const route = server.route("/ocpp/:identity");
  // N1: each handle() adds a listener to the route; more than 10 is not a leak.
  route.setMaxListeners(0);
  registerHandlers(route, { transactions, smartCharging });

  return { server, transactions, smartCharging };
}

export type Csms = ReturnType<typeof createCsms>;
