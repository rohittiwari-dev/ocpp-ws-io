import { expectTypeOf } from "vitest";
import { SecurityProfile } from "../../src/index.js";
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

/**
 * N5: the proxy's connection to the CSMS takes the charger's credentials,
 * TLS, headers and logging. The proxy keeps the endpoint, identity and
 * version.
 */
const passwords = new Map<string, string>([["CP-1", "s3cret"]]);
new OCPPProtocolProxy({
  upstreamEndpoint: "wss://csms.example.com/ocpp",
  upstreamProtocol: "ocpp2.0.1",
  upstream: { securityProfile: SecurityProfile.TLS_BASIC_AUTH, logging: false },
});
new OCPPProtocolProxy({
  upstreamEndpoint: "ws://csms.example.com/ocpp",
  upstreamProtocol: "ocpp2.0.1",
  // The charger's own password, which may be undefined, passed on.
  upstream: ({ password }) => ({
    securityProfile: SecurityProfile.BASIC_AUTH,
    password,
  }),
});
new OCPPProtocolProxy({
  upstreamEndpoint: "ws://csms.example.com/ocpp",
  upstreamProtocol: "ocpp2.0.1",
  upstream: ({ identity, protocol }) => {
    expectTypeOf(identity).toEqualTypeOf<string>();
    expectTypeOf(protocol).toEqualTypeOf<string>();
    return { password: passwords.get(identity) };
  },
});
new OCPPProtocolProxy({
  upstreamEndpoint: "ws://csms.example.com/ocpp",
  upstreamProtocol: "ocpp2.0.1",
  // @ts-expect-error the proxy sets the identity of its connection
  upstream: { identity: "CP-OTHER" },
});
