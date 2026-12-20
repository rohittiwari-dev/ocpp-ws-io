import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, test } from "vitest";
import { OCPPClient, OCPPServer } from "../../src/index.js";
import { OcppWsIoAdapter } from "../../src/proxy/adapters/ocpp-ws-io.adapter.js";
import { MessageType } from "../../src/proxy/core/types.js";
import { OCPPProtocolProxy } from "../../src/proxy/proxy.js";

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  // In reverse order, one after another: the charger closes before the proxy.
  await cleanups
    .splice(0)
    .reverse()
    .reduce<Promise<void>>(
      (done, cleanup) => done.then(() => cleanup().catch(() => {})),
      Promise.resolve(),
    );
});

/**
 * A 2.1 CSMS, a proxy whose Heartbeat mapper and middleware throw a string,
 * and a 1.6 charger behind it.
 */
async function setup() {
  const csms = new OCPPServer({ protocols: ["ocpp2.1"], logging: false });
  csms.on("client", (client) => {
    client.handle(() => ({ currentTime: new Date().toISOString() }));
  });
  const csmsPort = ((await csms.listen(0)).address() as AddressInfo).port;
  cleanups.push(() => csms.close({ force: true }));

  const proxy = new OCPPProtocolProxy({
    upstreamEndpoint: `ws://localhost:${csmsPort}`,
    upstreamProtocol: "ocpp2.1",
    middlewares: [
      async (_message, _context, direction, phase) => {
        if (direction === "upstream" && phase === "pre") {
          throw "middleware says no";
        }
        return undefined;
      },
    ],
  });
  proxy.translate({
    upstream: {
      "ocpp1.6:Heartbeat": () => {
        throw "mapper says no";
      },
    },
  });
  const adapter = new OcppWsIoAdapter({ port: 0, protocols: ["ocpp1.6"] });
  const connected = new Promise<void>((resolve) =>
    proxy.once("connection", () => resolve()),
  );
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
  await charger.connect();
  cleanups.push(async () => {
    await charger.close({ force: true });
  });
  await connected;
  return { proxy, charger };
}

describe("PX1: proxy events", () => {
  test("a thrown value that is not an Error reaches listeners as an Error", async () => {
    const { proxy, charger } = await setup();
    const middlewareErrors: Error[] = [];
    const translationErrors: Error[] = [];
    proxy.on("middlewareError", (err, message, context) => {
      middlewareErrors.push(err);
      expect(message.type).toBe(MessageType.CALL);
      expect(context.identity).toBe("CP-1");
    });
    proxy.on("translationError", (err) => translationErrors.push(err));

    await expect(charger.call("Heartbeat", {})).rejects.toMatchObject({
      rpcErrorCode: "InternalError",
      message: "mapper says no",
    });

    expect(middlewareErrors.map((e) => [e instanceof Error, e.message])).toEqual(
      [[true, "middleware says no"]],
    );
    expect(
      translationErrors.map((e) => [e instanceof Error, e.message]),
    ).toEqual([[true, "mapper says no"]]);
  });
});
