// E4: an ES module gets the ESM declarations (.d.mts). With one .d.ts for both
// conditions, `ocpp-ws-io/hono` failed here with TS1479, and the .d.mts files
// were never checked (TS2709 on ajv's default import).
import { createValidator, OCPPServer } from "ocpp-ws-io";
import { BrowserOCPPClient } from "ocpp-ws-io/browser";
import { attachOcppHonoNode } from "ocpp-ws-io/hono";
import { heartbeatPlugin } from "ocpp-ws-io/plugins";
import { buildOcpp16Profile } from "ocpp-ws-io/smart-charge/builders";

export const server = new OCPPServer({ protocols: ["ocpp1.6"] });
server.plugin(heartbeatPlugin());
export const validator = createValidator("ocpp1.6", []);
export const browser = new BrowserOCPPClient({
  identity: "CP1",
  endpoint: "ws://localhost:9220",
  protocols: ["ocpp1.6"],
});
export type Attach = typeof attachOcppHonoNode;
export type Build16 = typeof buildOcpp16Profile;
