import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, test } from "vitest";
import { OCPPClient, OCPPServer } from "../../src/index.js";
import type { OCPPServerClient } from "../../src/server/server-client.js";
import { OcppWsIoAdapter } from "../../src/proxy/adapters/ocpp-ws-io.adapter.js";
import type { TranslationMap } from "../../src/proxy/core/types.js";
import {
  OCPPProtocolProxy,
  type OCPPProtocolProxyOptions,
} from "../../src/proxy/proxy.js";

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) {
    await cleanup().catch(() => {});
  }
});

/**
 * A 2.1 CSMS that accepts anything, a proxy with the given map, and a 1.6
 * charger behind it. Returns what each side received.
 */
async function setup(
  map: Partial<TranslationMap>,
  validateTranslations?: OCPPProtocolProxyOptions["validateTranslations"],
) {
  const csmsGot: string[] = [];
  const chargerGot: string[] = [];
  let csmsClient: OCPPServerClient | undefined;

  const csms = new OCPPServer({ protocols: ["ocpp2.1"], logging: false });
  csms.on("client", (client) => {
    csmsClient = client;
    client.handle((ctx) => {
      csmsGot.push(ctx.method);
      return { currentTime: new Date().toISOString(), interval: 60, status: "Accepted" };
    });
  });
  const csmsPort = ((await csms.listen(0)).address() as AddressInfo).port;
  cleanups.push(() => csms.close({ force: true }));

  const proxy = new OCPPProtocolProxy({
    upstreamEndpoint: `ws://localhost:${csmsPort}`,
    upstreamProtocol: "ocpp2.1",
    ...(validateTranslations ? { validateTranslations } : {}),
  });
  proxy.translate(map);
  const invalid: string[] = [];
  proxy.on("invalidTranslation", (err: Error) => invalid.push(err.message));
  proxy.on("translationError", () => {});
  const adapter = new OcppWsIoAdapter({ port: 0, protocols: ["ocpp1.6"] });
  await proxy.listenOnAdapter(adapter);
  cleanups.push(() => proxy.close());
  const proxyPort = (adapter.httpServer?.address() as AddressInfo).port;

  const charger = new OCPPClient({
    identity: "CP-1",
    endpoint: `ws://localhost:${proxyPort}`,
    protocols: ["ocpp1.6"],
    reconnect: false,
    logging: false,
  });
  charger.on("error", () => {});
  charger.handle((ctx) => {
    chargerGot.push(ctx.method);
    return { status: "Accepted" };
  });
  await charger.connect();
  cleanups.push(async () => {
    await charger.close({ force: true });
  });
  while (!csmsClient) await new Promise((r) => setTimeout(r, 5));

  return { charger, csmsClient, csmsGot, chargerGot, invalid };
}

/** Heartbeat from the charger, translated into a BootNotification 2.1 refuses. */
const badCall: Partial<TranslationMap> = {
  upstream: {
    "ocpp1.6:Heartbeat": () => ({ action: "BootNotification", payload: {} }),
  },
};

describe("proxy validateTranslations (F7)", () => {
  test("refuse: a translated call that breaks the target schema is not sent", async () => {
    const s = await setup(badCall, "refuse");
    await expect(s.charger.call("Heartbeat", {})).rejects.toMatchObject({
      rpcErrorCode: "InternalError",
    });
    expect(s.csmsGot).toEqual([]);
    expect(s.invalid).toHaveLength(1);
    expect(s.invalid[0]).toMatch(/BootNotification.*ocpp2\.1/);
  });

  test("warn: it is reported, and sent anyway", async () => {
    const s = await setup(badCall, "warn");
    await s.charger.call("Heartbeat", {}).catch(() => {});
    expect(s.csmsGot).toEqual(["BootNotification"]);
    expect(s.invalid[0]).toMatch(/BootNotification.*ocpp2\.1/);
  });

  test("off by default: nothing is checked", async () => {
    const s = await setup(badCall);
    await s.charger.call("Heartbeat", {}).catch(() => {});
    expect(s.csmsGot).toEqual(["BootNotification"]);
    expect(s.invalid).toEqual([]);
  });

  test("refuse: a translated answer to the charger is checked against its version", async () => {
    const s = await setup(
      {
        responses: {
          "ocpp2.1:HeartbeatResponse": () => ({ currentTime: 5 }),
        },
      },
      "refuse",
    );
    await expect(s.charger.call("Heartbeat", {})).rejects.toMatchObject({
      rpcErrorCode: "InternalError",
    });
    expect(s.csmsGot).toEqual(["Heartbeat"]);
    expect(s.invalid[0]).toMatch(/Heartbeat.*ocpp1\.6/);
  });

  test("refuse: a CSMS call translated for the charger is checked, and so is its answer", async () => {
    const s = await setup(
      {
        downstream: {
          "ocpp2.1:Reset": () => ({ action: "Reset", payload: { type: "Bogus" } }),
          "ocpp2.1:UnlockConnector": () => ({
            action: "UnlockConnector",
            payload: { connectorId: 1 },
          }),
        },
        responses: {
          "ocpp1.6:UnlockConnectorResponse": () => ({ status: "Bogus" }),
        },
      },
      "refuse",
    );
    await expect(
      s.csmsClient.call("Reset", { type: "Immediate" }),
    ).rejects.toMatchObject({ rpcErrorCode: "InternalError" });
    expect(s.chargerGot).toEqual([]);

    await expect(
      s.csmsClient.call("UnlockConnector", { evseId: 1, connectorId: 1 }),
    ).rejects.toMatchObject({ rpcErrorCode: "InternalError" });
    expect(s.chargerGot).toEqual(["UnlockConnector"]);
    expect(s.invalid).toHaveLength(2);
    expect(s.invalid[1]).toMatch(/UnlockConnector.*ocpp2\.1/);
  });

  test("an invalid mode throws", () => {
    expect(
      () =>
        new OCPPProtocolProxy({
          upstreamEndpoint: "ws://localhost:1",
          upstreamProtocol: "ocpp2.1",
          validateTranslations: "log" as never,
        }),
    ).toThrow(/validateTranslations/);
  });
});
