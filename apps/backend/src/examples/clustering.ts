import { InMemoryAdapter, OCPPClient, OCPPServer } from "ocpp-ws-io";

/**
 * Two CSMS nodes in one process share an adapter, as two processes would
 * share Redis. A charger connects to node A; node B reaches it through the
 * adapter's presence registry and pub/sub.
 * Run: `bun run example:clustering`.
 * @see https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/clustering
 */
const adapter = new InMemoryAdapter();

async function startNode(name: string, port: number) {
  const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
  await server.setAdapter(adapter);
  server.on("client", (client) =>
    console.log(`[${name}] ${client.identity} connected`),
  );
  await server.listen(port);
  return server;
}

const nodeA = await startNode("node A", 4101);
const nodeB = await startNode("node B", 4102);

const charger = new OCPPClient({
  identity: "CP-CLUSTER",
  endpoint: "ws://localhost:4101",
  protocols: ["ocpp1.6"],
  logging: false,
});
charger.handle("TriggerMessage", ({ params }) => {
  console.log(
    `[charger] TriggerMessage ${params.requestedMessage}, sent by node B through node A`,
  );
  return { status: "Accepted" };
});
await charger.connect();

// Node B has no socket for CP-CLUSTER. sendToClient finds node A in the
// presence registry and relays the call there.
console.log(
  `[node B] local client: ${nodeB.getLocalClient("CP-CLUSTER") ? "yes" : "no"}`,
);
const answer = await nodeB.sendToClient("CP-CLUSTER", "TriggerMessage", {
  requestedMessage: "Heartbeat",
});
console.log("[node B] answer:", answer);

await charger.close();
await Promise.all([nodeA.close(), nodeB.close()]);
