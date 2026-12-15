import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, test, vi } from "vitest";
import { OCPPClient } from "../src/client/client.js";
import { unchecked } from "../src/core/unchecked.js";
import { OCPPServer } from "../src/server/server.js";

/** One more than Node's default limit of listeners per event. */
const PAST_DEFAULT_LIMIT = 11;
const names = Array.from({ length: PAST_DEFAULT_LIMIT }, (_, i) => `Vendor${i}`);

/**
 * N1: each handle() on a route added its own `client` listener, so a route
 * with 11 handlers printed MaxListenersExceededWarning, though nothing leaked.
 */
describe("N1: a route with many handlers prints no listener warning", () => {
  const closers: Array<() => Promise<unknown>> = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    await Promise.allSettled(closers.splice(0).reverse().map((close) => close()));
  });

  function listenerWarnings(): () => number {
    const spy = vi.spyOn(process, "emitWarning").mockImplementation(() => {});
    return () =>
      spy.mock.calls.filter(
        ([warning]) =>
          typeof warning !== "string" &&
          warning.name === "MaxListenersExceededWarning",
      ).length;
  }

  test("11 handlers: no warning, and a connection gets every one", async () => {
    const warnings = listenerWarnings();
    const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
    closers.push(() => server.close({ force: true }));
    const route = server.route("/ocpp/:identity");
    names.forEach((name, n) => {
      route.handle(unchecked(name), () => ({ n }));
    });
    expect(warnings()).toBe(0);

    const port = ((await server.listen(0)).address() as AddressInfo).port;
    const client = new OCPPClient({
      identity: "CP-N1",
      endpoint: `ws://localhost:${port}/ocpp`,
      protocols: ["ocpp1.6"],
      reconnect: false,
      logging: false,
    });
    closers.push(() => client.close({ force: true }));
    await client.connect();
    const answers = await Promise.all(
      names.map((name) => client.call(unchecked(name), {})),
    );
    expect(answers).toEqual(names.map((_, n) => ({ n })));
  });

  test("a route still warns about listeners of your own past the limit", () => {
    const warnings = listenerWarnings();
    const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
    closers.push(() => server.close({ force: true }));
    const route = server.route("/ocpp/:identity");
    names.forEach(() => {
      route.on("client", () => {});
    });
    expect(warnings()).toBe(1);
  });
});
