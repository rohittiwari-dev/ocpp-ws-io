import { OCPPClient, OCPPServer } from "ocpp-ws-io";
import { OCPPProtocolProxy, OcppWsIoAdapter, presets } from "ocpp-ws-io/proxy";

/**
 * A 1.6 charger talks to a CSMS that speaks only 2.1, through the
 * version-translating proxy. All three run in this one process.
 * Run: `bun run example:proxy`.
 * @see https://ocpp-ws-io.rohittiwari.me/docs/protocol-proxy
 */
const CSMS_PORT = 4201;
const PROXY_PORT = 4202;

// 1. A CSMS that knows only OCPP 2.1.
const csms = new OCPPServer({ protocols: ["ocpp2.1"], logging: false });
csms.on("client", (client) => {
  client.handle("BootNotification", ({ params }) => {
    console.log(
      `[csms 2.1] boot from ${params.chargingStation.vendorName} ${params.chargingStation.model}`,
    );
    return {
      status: "Accepted",
      currentTime: new Date().toISOString(),
      interval: 300,
    };
  });
  client.handle("Authorize", ({ params }) => {
    console.log(
      `[csms 2.1] Authorize ${params.idToken.idToken} (${params.idToken.type})`,
    );
    return { idTokenInfo: { status: "Accepted" } };
  });
});
await csms.listen(CSMS_PORT);

// 2. The proxy: accepts 1.6, forwards 2.1.
const proxy = new OCPPProtocolProxy({
  upstreamEndpoint: `ws://localhost:${CSMS_PORT}`,
  upstreamProtocol: "ocpp2.1",
  // The connection to the CSMS per charger: credentials, TLS and logging.
  upstream: { logging: false },
});
proxy.translate(presets.ocpp16_to_ocpp21);
proxy.on("connection", (identity, protocol) =>
  console.log(`[proxy] ${identity} connected over ${protocol}`),
);
proxy.on("translationError", (err, _msg, ctx) =>
  console.error(`[proxy] ${ctx.identity}: ${err.message}`),
);
// The chargers' side is an OCPPServer of your own, so it takes the options
// any server does. Here it admits one known charger; a real one checks the
// password as on https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/security.
const chargers = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
chargers.auth((ctx) => {
  if (ctx.handshake.identity !== "CP-LEGACY") return ctx.reject(404, "Unknown");
  ctx.accept();
});
await proxy.listenOnAdapter(
  new OcppWsIoAdapter({ port: PROXY_PORT, server: chargers }),
);

// 3. A 1.6 charger that only knows the proxy.
const charger = new OCPPClient({
  identity: "CP-LEGACY",
  endpoint: `ws://localhost:${PROXY_PORT}`,
  protocols: ["ocpp1.6"],
  logging: false,
});
await charger.connect();
const boot = await charger.call("BootNotification", {
  chargePointVendor: "Legacy",
  chargePointModel: "OneSix",
});
console.log("[charger 1.6] boot answer:", boot);
const auth = await charger.call("Authorize", { idTag: "TAG-1" });
console.log("[charger 1.6] authorize answer:", auth);

await charger.close();
await proxy.close();
await csms.close();
