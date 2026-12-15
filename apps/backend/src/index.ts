import { createServer } from "node:http";
import { handleRest } from "./api/rest.js";
import { config, ocppEndpoint } from "./config.js";
import { board } from "./csms/board.js";
import { createCsms } from "./csms/server.js";
import { startStations } from "./stations/index.js";

/**
 * One port for everything: the REST API, the board, /health and /metrics, and
 * the OCPP WebSocket upgrade on /ocpp/:identity.
 * @see https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/frameworks/bun-deno
 */
const csms = createCsms();
const NOT_FOUND = 404;
const SERVER_ERROR = 500;
const STATION_CLOSE_MS = 2_000;
const SERVER_CLOSE_MS = 5_000;

const http = createServer(async (req, res) => {
  try {
    if (req.url === "/board" || req.url?.startsWith("/board/")) {
      // The handler expects the URL as Express passes it to a mounted app: without /board.
      req.url = req.url.slice("/board".length) || "/";
      return void (await board.handler(req, res));
    }
    if (await handleRest(req, res, csms)) return;
    // /health and /metrics are answered by the OCPP server's own listener.
    if (req.url === "/health" || req.url === "/metrics") return;
    res.writeHead(NOT_FOUND, { "Content-Type": "text/plain" });
    res.end("Not found. See apps/backend/README.md for the routes.");
  } catch (err) {
    console.error("[http] request failed:", err);
    if (!res.headersSent) res.writeHead(SERVER_ERROR);
    res.end();
  }
});

await csms.server.listen(config.port, undefined, { server: http });
http.listen(config.port, () => {
  console.log(`CSMS on http://localhost:${config.port}`);
  console.log(
    `  chargers: ${ocppEndpoint}/<identity> (Basic Auth password: CHARGER_PASSWORD)`,
  );
  console.log(
    `  board:    http://localhost:${config.port}/board (token: BOARD_TOKEN)`,
  );
  console.log(`  REST:     http://localhost:${config.port}/api/stations`);
});

const stations = config.startStations ? await startStations() : [];

async function shutdown(): Promise<void> {
  await Promise.allSettled(
    stations.map((station) => station.close({ timeoutMs: STATION_CLOSE_MS })),
  );
  await csms.server.close({ timeoutMs: SERVER_CLOSE_MS });
  http.close();
  board.cleanup();
  process.exit(0);
}
process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
