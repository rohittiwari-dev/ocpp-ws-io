import { OcppWsIoAdapter } from "../../src/proxy/adapters/ocpp-ws-io.adapter.js";
import { OCPPProtocolProxy } from "../../src/proxy/proxy.js";

/**
 * BX10: the proxy's protocols are OCPP versions (or ones declared in
 * OCPPMethodMap), so a typo is a compile error, not a refused handshake at
 * runtime. Compiled by `typecheck` (tsconfig.test.json); never run.
 */

new OCPPProtocolProxy({
  upstreamEndpoint: "ws://csms.example.com/ocpp",
  upstreamProtocol: "ocpp2.1",
});
new OCPPProtocolProxy({
  upstreamEndpoint: "ws://csms.example.com/ocpp",
  // @ts-expect-error "ocpp16" is not a protocol
  upstreamProtocol: "ocpp16",
});

new OcppWsIoAdapter({ port: 0, protocols: ["ocpp1.6", "ocpp2.0.1"] });
const fromConfig = ["ocpp1.6"] as const;
new OcppWsIoAdapter({ port: 0, protocols: fromConfig });
// @ts-expect-error "ocpp1.6j" is not a protocol
new OcppWsIoAdapter({ port: 0, protocols: ["ocpp1.6j"] });
