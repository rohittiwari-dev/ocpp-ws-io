import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, test } from "vitest";
import { InMemoryAdapter } from "../src/adapters/adapter.js";
import { OCPPClient } from "../src/client/client.js";
import { TimeoutError } from "../src/core/errors.js";
import { OCPPServer } from "../src/server/server.js";

const CALL_TIMEOUT_MS = 1000;
const GRACE_MS = 50;
/** A close code in the private range RFC 6455 leaves to applications. */
const MAINTENANCE_CODE = 4001;
const PRESENCE_TTL_SEC = 60;
const SHORT_TIMEOUT_MS = 100;
const LONG_TIMEOUT_MS = 5000;

/** Two nodes on one InMemoryAdapter, as cross-node-rpc.test.ts builds them. */
async function twoNodes() {
  const adapter = new InMemoryAdapter();
  const options = {
    protocols: ["ocpp1.6"] as const,
    logging: false as const,
    callTimeoutMs: CALL_TIMEOUT_MS,
    remoteCallGraceMs: GRACE_MS,
  };
  const a = new OCPPServer(options);
  const b = new OCPPServer(options);
  await a.setAdapter(adapter);
  await b.setAdapter(adapter);
  const httpA = await a.listen(0);
  const httpB = await b.listen(0);
  return {
    adapter,
    a,
    b,
    portA: (httpA.address() as AddressInfo).port,
    portB: (httpB.address() as AddressInfo).port,
  };
}

describe("server.disconnectClient (P8e)", () => {
  const servers: OCPPServer[] = [];
  const clients: OCPPClient[] = [];

  afterEach(async () => {
    await Promise.all(
      clients.splice(0).map((c) => c.close({ force: true }).catch(() => {})),
    );
    await Promise.all(servers.splice(0).map((s) => s.close().catch(() => {})));
  });

  async function charger(port: number, identity: string) {
    const client = new OCPPClient({
      endpoint: `ws://localhost:${port}`,
      identity,
      protocols: ["ocpp1.6"],
      reconnect: false,
      logging: false,
    });
    client.on("error", () => {});
    clients.push(client);
    await client.connect();
    const closed = new Promise<{ code: number; reason: string }>((resolve) =>
      client.once("close", resolve),
    );
    return { client, closed };
  }

  test("closes a charger on this node with the code and reason given", async () => {
    const { a, portA } = await twoNodes();
    servers.push(a);
    const { closed } = await charger(portA, "CP-LOCAL");
    await expect(
      a.disconnectClient("CP-LOCAL", { code: MAINTENANCE_CODE, reason: "Maintenance" }),
    ).resolves.toBe(true);
    expect(await closed).toEqual({ code: MAINTENANCE_CODE, reason: "Maintenance" });
    expect(a.hasLocalClient("CP-LOCAL")).toBe(false);
  });

  test("closes a charger held by another node", async () => {
    const { a, b, portB } = await twoNodes();
    servers.push(a, b);
    const { closed } = await charger(portB, "CP-REMOTE");
    expect(a.hasLocalClient("CP-REMOTE")).toBe(false);
    await expect(
      a.disconnectClient("CP-REMOTE", {
        code: MAINTENANCE_CODE,
        reason: "Maintenance",
      }),
    ).resolves.toBe(true);
    expect(await closed).toEqual({ code: MAINTENANCE_CODE, reason: "Maintenance" });
    expect(b.hasLocalClient("CP-REMOTE")).toBe(false);
  });

  test("resolves false when no node holds the charger", async () => {
    const { a, b } = await twoNodes();
    servers.push(a, b);
    await expect(a.disconnectClient("CP-NOWHERE")).resolves.toBe(false);
    const single = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
    servers.push(single);
    await expect(single.disconnectClient("CP-NOWHERE")).resolves.toBe(false);
  });

  test("names the charger in identity, so a node older than 3.2.1 never calls it", async () => {
    const { adapter, a, b, portB } = await twoNodes();
    servers.push(a, b);
    await charger(portB, "CP-REMOTE");
    const owner = await adapter.getPresence("CP-REMOTE");
    const seen: object[] = [];
    await adapter.subscribe(`ocpp:node:${owner}`, (message) => {
      if (typeof message === "object" && message !== null) seen.push(message);
    });
    await a.disconnectClient("CP-REMOTE", { force: true });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({
      __type: "disconnect",
      identity: "CP-REMOTE",
      force: true,
    });
    expect(seen[0]).not.toHaveProperty("target");
  });

  test("a malformed request is answered with an error and closes nothing", async () => {
    const { adapter, a, b, portB } = await twoNodes();
    servers.push(a, b);
    await charger(portB, "CP-REMOTE");
    const owner = await adapter.getPresence("CP-REMOTE");
    const replies: object[] = [];
    await adapter.subscribe("ocpp:node:test-origin", (message) => {
      if (typeof message === "object" && message !== null) replies.push(message);
    });
    await adapter.publish(`ocpp:node:${owner}`, {
      __type: "disconnect",
      source: "test-origin",
      correlationId: "c-1",
      identity: "CP-REMOTE",
      code: "4001",
    });
    await expect.poll(() => replies.length).toBe(1);
    expect(replies[0]).toMatchObject({
      __type: "callResult",
      correlationId: "c-1",
      ok: false,
      error: { message: "Malformed disconnect request" },
    });
    expect(b.hasLocalClient("CP-REMOTE")).toBe(true);
  });

  test("an owning node that never answers times out, and close() settles a pending one", async () => {
    const { adapter, a } = await twoNodes();
    servers.push(a);
    await adapter.setPresence("CP-GHOST", "ghost-node", PRESENCE_TTL_SEC);
    await expect(
      a.disconnectClient("CP-GHOST", { timeoutMs: SHORT_TIMEOUT_MS }),
    ).rejects.toBeInstanceOf(TimeoutError);

    const settle = async () => {
      try {
        await a.disconnectClient("CP-GHOST", { timeoutMs: LONG_TIMEOUT_MS });
        return "resolved";
      } catch {
        return "rejected";
      }
    };
    const outcome = settle();
    await a.close({ force: true });
    expect(await outcome).toBe("rejected");
  });
});
