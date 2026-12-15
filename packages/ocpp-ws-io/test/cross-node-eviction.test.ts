import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, test } from "vitest";
import { InMemoryAdapter } from "../src/adapters/adapter.js";
import { OCPPClient } from "../src/client/client.js";
import { OCPPServer } from "../src/server/server.js";
import { ConnectionState } from "../src/types/protocol.js";
import type { ServerOptions } from "../src/types/server.js";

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

async function node(adapter: InMemoryAdapter, options: Partial<ServerOptions> = {}) {
  const server = new OCPPServer({
    protocols: ["ocpp1.6"],
    logging: false,
    ...options,
  });
  servers.push(server);
  await server.setAdapter(adapter);
  const port = ((await server.listen(0)).address() as AddressInfo).port;
  return { server, port };
}

async function charger(port: number) {
  const client = new OCPPClient({
    endpoint: `ws://localhost:${port}`,
    identity: "CP-MOVED",
    protocols: ["ocpp1.6"],
    reconnect: false,
    logging: false,
  });
  client.on("error", () => {});
  clients.push(client);
  await client.connect();
  return client;
}

/** Test seam: one presence heartbeat, as the timer would run it. */
function heartbeat(server: OCPPServer): Promise<void> {
  return (
    server as unknown as { _refreshPresence(t: number): Promise<void> }
  )._refreshPresence(300);
}

describe("a charger that reconnected to another node (F9)", () => {
  test("the node holding its old socket closes it with 4000", async () => {
    const adapter = new InMemoryAdapter();
    const a = await node(adapter);
    const b = await node(adapter);
    const old = await charger(a.port);
    const closed = new Promise<{ code: number; reason: string }>((r) =>
      old.once("close", r),
    );
    const before = await adapter.getPresence("CP-MOVED");
    await charger(b.port);
    const owner = await adapter.getPresence("CP-MOVED");
    expect(owner).not.toBe(before);

    await heartbeat(a.server);

    expect(await closed).toEqual({
      code: 4000,
      reason: "Evicted by new connection",
    });
    expect(a.server.clients.size).toBe(0);
    // The new owner's entry survives the old socket's close.
    expect(await adapter.getPresence("CP-MOVED")).toBe(owner);
  });

  test('with duplicateConnection "reject", the old socket stays', async () => {
    const adapter = new InMemoryAdapter();
    const a = await node(adapter, { duplicateConnection: "reject" });
    const b = await node(adapter, { duplicateConnection: "reject" });
    const old = await charger(a.port);
    await charger(b.port);

    await heartbeat(a.server);

    expect(old.state).toBe(ConnectionState.OPEN);
    expect(a.server.clients.size).toBe(1);
  });
});
