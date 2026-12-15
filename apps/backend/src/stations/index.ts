import type { AnyOCPPClient } from "ocpp-ws-io";
import { createMultiStation } from "./multi.js";
import { createStation2x } from "./v2x.js";
import { createStation16 } from "./v16.js";

/**
 * Starts one simulated charger per version, plus one that offers two.
 * Run alone with `bun run stations` against a running CSMS.
 */
export async function startStations(): Promise<AnyOCPPClient[]> {
  const stations = [
    createStation16("CP-16"),
    createStation2x("CP-201", "ocpp2.0.1"),
    createStation2x("CP-21", "ocpp2.1"),
    createMultiStation("CP-MULTI"),
  ];
  for (const station of stations) {
    station.client.on("error", (err) =>
      console.error(`[station] ${err.message}`),
    );
  }
  await Promise.all(stations.map((station) => station.boot()));
  return stations.map((station) => station.client);
}

if (import.meta.main) {
  const clients = await startStations();
  process.once("SIGINT", () => {
    void Promise.allSettled(
      clients.map((client) => client.close({ timeoutMs: 2_000 })),
    ).then(() => process.exit(0));
  });
}
