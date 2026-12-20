import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { OCPPClient } from "../src/client/client.js";
import { unchecked } from "../src/core/unchecked.js";
import type { OCPPServerClient } from "../src/server/server-client.js";
import { OCPPServer } from "../src/server/server.js";

// Regressions from artifacts/cli-run/REPORT.md: the ocpp CLI run against a
// server built with the library.

const servers: OCPPServer[] = [];
const clients: OCPPClient[] = [];

afterEach(async () => {
  await Promise.all(
    clients.splice(0).map((c) => c.close({ force: true }).catch(() => {})),
  );
  await Promise.all(
    servers.splice(0).map((s) => s.close({ force: true }).catch(() => {})),
  );
});

/** A strict 1.6 server whose connections record handlerError, and a plain client. */
async function setup(register: (c: OCPPServerClient<"ocpp1.6">) => void) {
  const server = new OCPPServer({
    protocols: ["ocpp1.6"],
    strictMode: true,
    logging: false,
  });
  servers.push(server);
  const handlerErrors: string[] = [];
  const callErrors: string[] = [];
  server.on("client", (c) => {
    c.on("handlerError", ({ method }) => handlerErrors.push(method));
    c.on("callError", ([, , code]) => callErrors.push(code));
    register(c);
  });
  const { port } = (await server.listen(0)).address() as AddressInfo;
  const client = new OCPPClient({
    identity: "CP1",
    endpoint: `ws://127.0.0.1:${port}`,
    protocols: ["ocpp1.6"],
    reconnect: false,
    logging: false,
  });
  clients.push(client);
  await client.connect();
  return { client, handlerErrors, callErrors };
}

describe("H1: handlerError reports a handler that ran, not a refused call", () => {
  it("is not emitted for an action with no handler", async () => {
    const { client, handlerErrors, callErrors } = await setup(() => {});
    await expect(
      client.call(unchecked("FakeAction"), {}),
    ).rejects.toMatchObject({ rpcErrorCode: "NotImplemented" });
    expect(callErrors).toEqual(["NotImplemented"]);
    expect(handlerErrors).toEqual([]);
  });

  it("is not emitted for a request strict mode refuses", async () => {
    let ran = false;
    const { client, handlerErrors, callErrors } = await setup((c) =>
      c.handle("Heartbeat", () => {
        ran = true;
        return { currentTime: new Date().toISOString() };
      }),
    );
    await expect(
      client.call(unchecked("Heartbeat"), { bogus: 1 }),
    ).rejects.toThrow();
    expect(ran).toBe(false);
    expect(callErrors).toHaveLength(1);
    expect(handlerErrors).toEqual([]);
  });

  it("is emitted when the handler throws", async () => {
    const { client, handlerErrors } = await setup((c) =>
      c.handle("Heartbeat", () => {
        throw new Error("storage down");
      }),
    );
    await expect(client.call("Heartbeat", {})).rejects.toMatchObject({
      rpcErrorCode: "InternalError",
    });
    expect(handlerErrors).toEqual(["Heartbeat"]);
  });

  it("is emitted when the handler's answer breaks the schema", async () => {
    const { client, handlerErrors } = await setup((c) =>
      c.handle(unchecked("Heartbeat"), () => ({})),
    );
    await expect(client.call("Heartbeat", {})).rejects.toMatchObject({
      rpcErrorCode: "InternalError",
    });
    expect(handlerErrors).toEqual(["Heartbeat"]);
  });
});
