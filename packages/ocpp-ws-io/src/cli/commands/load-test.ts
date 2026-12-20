import crypto from "node:crypto";
import * as p from "@clack/prompts";
import logUpdate from "log-update";
import pc from "picocolors";
import WebSocket from "ws";
import * as ask from "../lib/prompt.js";
import { generateReport } from "../lib/reporter.js";
import { parseDuration, stopOn } from "../lib/stop-on.js";
import type { CallFrame, OutgoingPayload } from "../types.js";

export interface LoadTestOptions {
  endpoint?: string | undefined;
  clients?: number | undefined;
  rampUp?: number | undefined; // seconds
  mode?: "heartbeat" | "authorize-spam" | undefined;
  protocol?: string | undefined;
  /** Stop after this many seconds, writing the report. Runs until Ctrl+C when unset. */
  duration?: number | undefined;
  report?: "json" | "md" | "txt" | undefined;
  reportDir?: string | undefined;
}

/** How long a dropped charger waits before it connects again. */
const RECONNECT_DELAY_MS = 5000;

export async function runLoadTest(
  options: LoadTestOptions = {},
): Promise<void> {
  return new Promise<void>((resolve) => {
    (async () => {
      let endpoint = options.endpoint;
      if (!endpoint) {
        const result = await ask.text({
          message: "Server WebSocket endpoint",
          initialValue: "ws://localhost:5000/ocpp",
          validate: (val) => {
            if (!val?.trim()) return "Endpoint is required";
            if (!val.startsWith("ws://") && !val.startsWith("wss://"))
              return "Must start with ws:// or wss://";
            return undefined;
          },
        });
        if (p.isCancel(result)) {
          p.cancel("Cancelled.");
          return resolve();
        }
        endpoint = result as string;
      }

      let numClients = options.clients ? Number(options.clients) : undefined;
      if (!numClients) {
        const result = await ask.text({
          message: "Number of concurrent simulated clients",
          initialValue: "100",
          validate: (val) => {
            if (!val?.trim() || Number.isNaN(Number(val)))
              return "Valid number is required";
            return undefined;
          },
        });
        if (p.isCancel(result)) {
          p.cancel("Cancelled.");
          return resolve();
        }
        numClients = Number(result);
      }

      let rampUpSeconds = options.rampUp ? Number(options.rampUp) : undefined;
      if (!rampUpSeconds) {
        const result = await ask.text({
          message: "Ramp-up time in seconds (staggered connect)",
          initialValue: "10",
          validate: (val) => {
            if (!val?.trim() || Number.isNaN(Number(val)))
              return "Valid number is required";
            return undefined;
          },
        });
        if (p.isCancel(result)) {
          p.cancel("Cancelled.");
          return resolve();
        }
        rampUpSeconds = Number(result);
      }

      let reportFormat = options.report;
      if (!reportFormat) {
        const wantsReport = await ask.confirm({
          message: "Do you want to save a report file?",
          initialValue: false,
        });
        if (p.isCancel(wantsReport)) {
          p.cancel("Cancelled.");
          return resolve();
        }

        if (wantsReport) {
          const formatResult = await ask.select({
            message: "Select report format",
            options: [
              { value: "json", label: "JSON" },
              { value: "md", label: "Markdown" },
              { value: "txt", label: "Text" },
            ],
          });
          if (p.isCancel(formatResult)) {
            p.cancel("Cancelled.");
            return resolve();
          }
          reportFormat = formatResult as "json" | "md" | "txt";
        }
      }

      // Update options so that generateReport uses it later
      options.report = reportFormat;

      const duration = parseDuration(options.duration);
      if ("error" in duration) {
        p.log.error(duration.error);
        return resolve();
      }

      const mode = options.mode || "heartbeat";
      const protocol = options.protocol || "ocpp1.6";

      p.log.info(pc.cyan(`Target Endpoint: ${pc.white(endpoint)}`));
      p.log.info(pc.cyan(`Total Clients:   ${pc.white(numClients)}`));
      p.log.info(pc.cyan(`Ramp-up Time:    ${pc.white(rampUpSeconds)}s`));
      p.log.info(pc.cyan(`Attack Mode:     ${pc.white(mode)}`));
      p.log.info(pc.cyan(`Subprotocol:     ${pc.white(protocol)}`));
      console.log("");

      const state = {
        pending: numClients,
        connecting: 0,
        connected: 0,
        failed: 0,
        dropped: 0,
        reconnects: 0,
        booted: 0,
        heartbeats: 0,
        authorizes: 0,
      };

      const startTime = Date.now();
      const messageLog: CallFrame[] = [];

      const renderDashboard = () => {
        const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
        const ui = `
${pc.bold(pc.bgBlue(pc.white(" DISTRIBUTED LOAD TEST ")))}  ${pc.dim(
          `⏱️ ${elapsed}s elapsed`,
        )}

  ${pc.yellow("●")} Pending:    ${pc.bold(state.pending)}
  ${pc.cyan("●")} Connecting: ${pc.bold(state.connecting)}
  ${pc.green("●")} Connected:  ${pc.bold(state.connected)}
  ${pc.magenta("●")} Booted:     ${pc.bold(state.booted)}
${
  mode === "heartbeat"
    ? `  ${pc.blue("●")} Heartbeats: ${pc.bold(state.heartbeats)}`
    : `  ${pc.red("●")} Authorize Spam: ${pc.bold(state.authorizes)}`
}
  ${pc.red("●")} Failed:     ${pc.bold(state.failed)}
  ${pc.red("●")} Dropped:    ${pc.bold(state.dropped)}
  ${pc.yellow("●")} Reconnects: ${pc.bold(state.reconnects)}

${pc.dim(
  duration.seconds === undefined
    ? "Press Ctrl+C to stop the load test..."
    : `Stops after ${duration.seconds}s, or press Ctrl+C...`,
)}
`;
        logUpdate(ui);
      };

      // Every timer the run starts, so stopping it clears them all; one left
      // running kept the process alive after Ctrl-C (report L9).
      const timers = new Set<NodeJS.Timeout>();
      let stopped = false;
      const every = (fn: () => void, ms: number): NodeJS.Timeout => {
        const timer = setInterval(fn, ms);
        timers.add(timer);
        return timer;
      };
      const after = (fn: () => void, ms: number): void => {
        const timer = setTimeout(() => {
          timers.delete(timer);
          fn();
        }, ms);
        timers.add(timer);
      };
      const stop = (timer: NodeJS.Timeout | undefined): void => {
        if (timer === undefined) return;
        clearInterval(timer);
        timers.delete(timer);
      };

      every(renderDashboard, 100);

      /** Each simulated charger's current socket, by its number. */
      const clients = new Map<number, WebSocket>();
      /** Chargers whose BootNotification was accepted at least once. */
      const bootedIds = new Set<number>();

      // Minimal WS Client for overhead reduction
      const spawnClient = (clientId: number): WebSocket => {
        state.connecting++;

        const identity = `LoadTester-${clientId}`;
        const url = `${endpoint}/${identity}`;
        const ws = new WebSocket(url, [protocol]);
        let actionTimer: NodeJS.Timeout | undefined;
        let dropTimer: NodeJS.Timeout | undefined;
        // Only a socket that opened counts as connected or dropped; a refused
        // one fires error and then close, and lowered "Connected" (C2).
        let opened = false;

        // We don't use real promises here to avoid massive memory heap overhead
        const sendMessage = (action: string, payload: OutgoingPayload) => {
          if (ws.readyState === WebSocket.OPEN) {
            const msgId = crypto.randomUUID();
            const rawMsg: CallFrame = [2, msgId, action, payload];
            ws.send(JSON.stringify(rawMsg));

            if (options.report) {
              messageLog.push(rawMsg);
              if (messageLog.length > 100) messageLog.shift();
            }
          }
        };

        ws.on("open", () => {
          opened = true;
          state.connecting--;
          state.connected++;

          // Send BootNotification immediately on connect
          if (protocol.startsWith("ocpp2")) {
            sendMessage("BootNotification", {
              chargingStation: {
                model: "LoadTester",
                vendorName: "OCPP-WS-CLI",
              },
              reason: "PowerUp",
            });
          } else {
            sendMessage("BootNotification", {
              chargePointVendor: "OCPP-WS-CLI",
              chargePointModel: "LoadTester",
            });
          }

          // Randomly drop sockets simulation (5% chance every 30 seconds)
          dropTimer = every(() => {
            if (ws.readyState === WebSocket.OPEN && Math.random() < 0.05) {
              try {
                ws.terminate();
              } catch {}
            }
          }, 30000);
        });

        ws.on("message", (raw) => {
          try {
            const parsed = JSON.parse(raw.toString());
            if (parsed[0] === 3) {
              // CallResult
              const payload = parsed[2];
              if (
                payload &&
                payload.status === "Accepted" &&
                payload.interval
              ) {
                // First accepted boot notification response
                if (!actionTimer) {
                  if (!bootedIds.has(clientId)) {
                    bootedIds.add(clientId);
                    state.booted++;
                  }

                  if (mode === "heartbeat") {
                    actionTimer = every(() => {
                      sendMessage("Heartbeat", {});
                      state.heartbeats++;
                    }, payload.interval * 1000);
                  } else if (mode === "authorize-spam") {
                    actionTimer = every(() => {
                      if (protocol.startsWith("ocpp2")) {
                        sendMessage("Authorize", {
                          idToken: {
                            idToken: `BID-${clientId}-${crypto
                              .randomUUID()
                              .substring(0, 4)}`,
                            type: "ISO14443",
                          },
                        });
                      } else {
                        sendMessage("Authorize", {
                          idTag: `BID-${clientId}-${crypto
                            .randomUUID()
                            .substring(0, 4)}`,
                        });
                      }
                      state.authorizes++;
                    }, 500); // Blast an authorize every 500ms
                  }
                }
              }
            }
          } catch (_e) {
            // Drop bad packets
          }
        });

        ws.on("close", () => {
          stop(actionTimer);
          stop(dropTimer);
          if (opened) {
            state.connected--;
            state.dropped++;
          } else {
            state.connecting--;
          }
          // A charger reconnects after it loses its connection, as real ones
          // do; the reconnect was a comment, so "Connected" only fell (C2).
          if (stopped) return;
          after(() => {
            if (stopped) return;
            state.reconnects++;
            clients.set(clientId, spawnClient(clientId));
          }, RECONNECT_DELAY_MS);
        });

        ws.on("error", () => {
          // Connection refused, timeout or DNS failure before it opened; an
          // error after that is followed by close, which counts the drop.
          if (!opened) state.failed++;
        });

        return ws;
      };

      // Ramp-up logic
      const delayMs = (rampUpSeconds * 1000) / numClients;
      for (let i = 1; i <= numClients; i++) {
        after(() => {
          if (stopped) return;
          state.pending--;
          clients.set(i, spawnClient(i));
        }, i * delayMs);
      }

      // One finish for Ctrl+C, SIGTERM and --duration (C1).
      const finish = async () => {
        stopped = true;
        for (const timer of timers) clearTimeout(timer);
        timers.clear();
        logUpdate.clear();
        const elapsedMs = Date.now() - startTime;
        console.log(
          `\n${pc.bgRed(pc.white(" TEST STOPPED "))} after ${(elapsedMs / 1000).toFixed(1)}s, closing ${clients.size} connections...`,
        );
        p.log.info(
          [
            `Connected:   ${state.connected} of ${numClients}`,
            `Booted:      ${state.booted}`,
            mode === "heartbeat"
              ? `Heartbeats:  ${state.heartbeats}`
              : `Authorizes:  ${state.authorizes}`,
            `Failed:      ${state.failed}`,
            `Dropped:     ${state.dropped}`,
            `Reconnects:  ${state.reconnects}`,
          ].join("\n"),
        );

        if (options.report) {
          await generateReport(
            {
              command: "load-test",
              elapsedMs,
              metrics: state,
              metadata: {
                endpoint,
                numClients,
                rampUpSeconds,
                mode,
                protocol,
              },
              messages: messageLog,
            },
            { format: options.report, dir: options.reportDir },
          );
        }

        clients.forEach((ws) => {
          ws.removeAllListeners();
          ws.on("error", () => {});
          try {
            ws.close();
          } catch {}
        });

        p.log.success("\nYielding back to interactive menu...\n");
        resolve();
      };

      stopOn(finish, duration.seconds);
    })();
  });
}
