import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, test } from "vitest";
import { OCPPClient } from "../../src/client/client.js";
import { OcppWsIoAdapter } from "../../src/proxy/adapters/ocpp-ws-io.adapter.js";
import { presets } from "../../src/proxy/presets/index.js";
import { OCPPProtocolProxy } from "../../src/proxy/proxy.js";
import { OCPPServer } from "../../src/server/server.js";

const HEARTBEAT_INTERVAL_S = 300;
const UNAUTHORIZED = 401;

/**
 * N2: the adapter created its charger-facing server with only `protocols`,
 * so chargers reached the proxy with no auth, TLS or limits. It now takes
 * your own OCPPServer, configured as any other.
 */
describe("N2: the proxy's charger port can be your own OCPPServer", () => {
  const closers: Array<() => Promise<unknown>> = [];

  afterEach(async () => {
    await Promise.allSettled(closers.splice(0).reverse().map((close) => close()));
  });

  async function startProxy(chargers: OCPPServer<"ocpp1.6">): Promise<number> {
    const csms = new OCPPServer({ protocols: ["ocpp2.1"], logging: false });
    closers.push(() => csms.close({ force: true }));
    csms.on("client", (client) => {
      client.handle("BootNotification", () => ({
        currentTime: new Date().toISOString(),
        interval: HEARTBEAT_INTERVAL_S,
        status: "Accepted",
      }));
    });
    const csmsPort = ((await csms.listen(0)).address() as AddressInfo).port;

    const proxy = new OCPPProtocolProxy({
      upstreamEndpoint: `ws://localhost:${csmsPort}`,
      upstreamProtocol: "ocpp2.1",
    });
    closers.push(() => proxy.close());
    proxy.translate({ ...presets.ocpp16_to_ocpp21 });
    const adapter = new OcppWsIoAdapter({ port: 0, server: chargers });
    await proxy.listenOnAdapter(adapter);
    return (adapter.httpServer?.address() as AddressInfo).port;
  }

  function charger(identity: string, port: number): OCPPClient<"ocpp1.6"> {
    const client = new OCPPClient({
      identity,
      endpoint: `ws://localhost:${port}`,
      protocols: ["ocpp1.6"],
      reconnect: false,
      logging: false,
    });
    client.on("error", () => {});
    closers.push(() => client.close({ force: true }));
    return client;
  }

  test("its auth refuses a charger it does not know and admits one it does", async () => {
    const chargers = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
    chargers.auth((ctx) => {
      if (ctx.handshake.identity !== "CP-KNOWN") ctx.reject(UNAUTHORIZED, "Unknown");
      ctx.accept();
    });
    const port = await startProxy(chargers);

    await expect(charger("CP-STRANGER", port).connect()).rejects.toMatchObject({
      statusCode: UNAUTHORIZED,
    });

    const known = charger("CP-KNOWN", port);
    await known.connect();
    const boot = await known.call("BootNotification", {
      chargePointModel: "M1",
      chargePointVendor: "Vendor",
    });
    expect(boot.status).toBe("Accepted");
  });
});
