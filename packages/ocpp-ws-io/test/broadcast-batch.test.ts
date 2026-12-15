import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, test } from "vitest";
import { InMemoryAdapter } from "../src/adapters/adapter.js";
import { OCPPClient } from "../src/client/client.js";
import { OCPPServer } from "../src/server/server.js";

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

async function node(adapter?: InMemoryAdapter) {
  const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
  servers.push(server);
  if (adapter) await server.setAdapter(adapter);
  const port = ((await server.listen(0)).address() as AddressInfo).port;
  return { server, port };
}

async function charger(port: number, identity: string, accept: boolean) {
  const client = new OCPPClient({
    endpoint: `ws://localhost:${port}`,
    identity,
    protocols: ["ocpp1.6"],
    reconnect: false,
    logging: false,
  });
  client.on("error", () => {});
  client.handle("ocpp1.6", "Reset", () => {
    if (!accept) throw new Error("busy");
    return { status: "Accepted" };
  });
  clients.push(client);
  await client.connect();
}

describe("broadcastBatch result per identity (F5)", () => {
  test("delivered, failed, published to another node, or not found", async () => {
    const adapter = new InMemoryAdapter();
    const a = await node(adapter);
    const b = await node(adapter);
    await charger(a.port, "CP-OK", true);
    await charger(a.port, "CP-ERR", false);
    await charger(b.port, "CP-REMOTE", true);

    const result = await a.server.broadcastBatch(
      ["CP-OK", "CP-ERR", "CP-REMOTE", "CP-GONE"],
      "Reset",
      { type: "Hard" },
    );

    expect(result.delivered).toEqual(["CP-OK"]);
    expect(result.failed.map((f) => f.identity)).toEqual(["CP-ERR"]);
    expect(result.failed[0]?.error).toMatch(/internal error/i);
    expect(result.published).toEqual(["CP-REMOTE"]);
    expect(result.notFound).toEqual(["CP-GONE"]);
  });

  test("without an adapter, a charger not on this node is not found", async () => {
    const a = await node();
    await charger(a.port, "CP-OK", true);

    const result = await a.server.broadcastBatch(
      ["CP-OK", "CP-ELSEWHERE"],
      "Reset",
      { type: "Hard" },
    );

    expect(result).toEqual({
      delivered: ["CP-OK"],
      failed: [],
      published: [],
      notFound: ["CP-ELSEWHERE"],
    });
  });
});
