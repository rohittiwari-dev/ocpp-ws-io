import type { IncomingMessage, ServerResponse } from "node:http";
import { metrics } from "../csms/plugins.js";
import type { Csms } from "../csms/server.js";
import { readJsonBody, sendJson } from "./body.js";
import { type CommandName, commands } from "./commands.js";

/**
 * A REST API to drive the CSMS by hand:
 *   GET  /api/stations                      connected chargers
 *   GET  /api/stats                         server.stats()
 *   GET  /api/metrics                       metricsPlugin snapshot
 *   GET  /api/transactions                  open transactions
 *   GET  /api/smart-charging                the engine's sessions
 *   POST /api/stations/:identity/:command   one of the commands in commands.ts
 *   POST /api/broadcast/heartbeat           TriggerMessage Heartbeat to every charger
 * Error text stays in the server log; replies carry only what the charger answered.
 */
export async function handleRest(
  req: IncomingMessage,
  res: ServerResponse,
  csms: Csms,
): Promise<boolean> {
  const { server, transactions, smartCharging } = csms;
  const url = new URL(req.url ?? "/", "http://localhost");
  const path = url.pathname;

  if (req.method === "GET" && path === "/api/stations") {
    sendJson(
      res,
      200,
      [...server.clients].map((client) => ({
        identity: client.identity,
        protocol: client.protocol,
        tenantId: client.session.tenantId ?? null,
        connectedAt: client.session.connectedAt ?? null,
      })),
    );
    return true;
  }
  if (req.method === "GET" && path === "/api/stats") {
    sendJson(res, 200, server.stats());
    return true;
  }
  if (req.method === "GET" && path === "/api/metrics") {
    sendJson(res, 200, metrics.getMetrics());
    return true;
  }
  if (req.method === "GET" && path === "/api/transactions") {
    sendJson(res, 200, transactions.list());
    return true;
  }
  if (req.method === "GET" && path === "/api/smart-charging") {
    sendJson(res, 200, smartCharging.engine.getSnapshot());
    return true;
  }

  if (req.method === "POST" && path === "/api/broadcast/heartbeat") {
    const identities = [...server.clients].map((client) => client.identity);
    const result = await server.broadcastBatch(identities, "TriggerMessage", {
      requestedMessage: "Heartbeat",
    });
    sendJson(res, 200, result);
    return true;
  }

  const match = /^\/api\/stations\/([^/]+)\/([a-zA-Z]+)$/.exec(path);
  if (req.method === "POST" && match) {
    const identity = decodeURIComponent(match[1] ?? "");
    const name = match[2] ?? "";
    if (!isCommand(name)) {
      sendJson(res, 404, {
        error: `Unknown command. Use one of: ${Object.keys(commands).join(", ")}`,
      });
      return true;
    }
    const client = server.getLocalClient(identity);
    if (!client) {
      sendJson(res, 404, { error: "Station not connected" });
      return true;
    }
    try {
      const answer = await commands[name](client, await readJsonBody(req));
      sendJson(res, 200, {
        identity,
        protocol: client.protocol,
        command: name,
        answer,
      });
    } catch (err) {
      console.error(`[rest] ${name} to ${identity} failed:`, err);
      sendJson(res, 502, { error: `${name} failed; see the server log` });
    }
    return true;
  }

  return false;
}

function isCommand(name: string): name is CommandName {
  return Object.hasOwn(commands, name);
}
