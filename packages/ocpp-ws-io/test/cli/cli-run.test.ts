import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runBench } from "../../src/cli/commands/bench.js";
import { runFuzz } from "../../src/cli/commands/fuzz.js";
import { runLoadTest } from "../../src/cli/commands/load-test.js";
import { stopOn } from "../../src/cli/lib/stop-on.js";
import { OCPPServer } from "../../src/server/server.js";
import type { OCPPServerClient } from "../../src/server/server-client.js";

/** Findings C1 to C3 of the CLI run against this library's server. */

/** Run with console and stdout muted; the commands draw to the terminal. */
async function quietly<T>(run: () => Promise<T>): Promise<T> {
  const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    return await run();
  } finally {
    write.mockRestore();
    log.mockRestore();
  }
}

interface Report {
  command: string;
  elapsedSeconds: number;
  metrics: Record<string, number | string>;
}

/** The one report a command wrote to dir. */
function readReport(dir: string): Report {
  const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  expect(files).toHaveLength(1);
  return JSON.parse(readFileSync(join(dir, files[0] ?? ""), "utf8")) as Report;
}

const servers: OCPPServer<"ocpp1.6">[] = [];
const dirs: string[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => s.close({ force: true }).catch(() => {})));
  dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true }));
});

/** A 1.6 server that accepts boots and heartbeats, and its endpoint. */
async function start(
  onClient: (client: OCPPServerClient<"ocpp1.6">) => void = () => {},
): Promise<string> {
  const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
  servers.push(server);
  server.on("client", (client) => {
    client.handle("BootNotification", () => ({
      status: "Accepted",
      currentTime: new Date().toISOString(),
      interval: HEARTBEAT_INTERVAL_SEC,
    }));
    client.handle("Heartbeat", () => ({ currentTime: new Date().toISOString() }));
    onClient(client);
  });
  const http = await server.listen(0, "127.0.0.1");
  return `ws://127.0.0.1:${(http.address() as AddressInfo).port}`;
}

function reportDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "ocpp-cli-run-"));
  dirs.push(dir);
  return dir;
}

/** Slack for a run that should end at its duration. */
const RUN_SLACK_MS = 5000;
const MS_PER_SECOND = 1000;
/** Heartbeat interval the server hands out, long enough not to fire in a test. */
const HEARTBEAT_INTERVAL_SEC = 300;
/** Chargers in a short load test, the seconds to ramp them up and to run. */
const CHARGERS = 2;
const RAMP_UP_SEC = 0.2;
const SHORT_RUN_SEC = 2;
/** How long after connecting the server drops the first charger. */
const DROP_AFTER_MS = 200;

describe("C1: fuzz and load-test stop at --duration and write the report", () => {
  it("fuzz ends after its duration with the counts in the report", async () => {
    const endpoint = await start();
    const dir = reportDir();
    const durationSec = 1;
    const started = Date.now();
    await quietly(() =>
      runFuzz({ endpoint, workers: 1, flood: false, duration: durationSec, report: "json", reportDir: dir }),
    );
    expect(Date.now() - started).toBeLessThan(durationSec * MS_PER_SECOND + RUN_SLACK_MS);
    const report = readReport(dir);
    expect(report.command).toBe("fuzz");
    expect(Number(report.metrics.anomaliesSent)).toBeGreaterThan(0);
  });

  it("load-test ends after its duration with the counts in the report", async () => {
    const endpoint = await start();
    const dir = reportDir();
    await quietly(() =>
      runLoadTest({ endpoint, clients: CHARGERS, rampUp: RAMP_UP_SEC, duration: SHORT_RUN_SEC, report: "json", reportDir: dir }),
    );
    const report = readReport(dir);
    expect(report.command).toBe("load-test");
    expect(report.metrics.booted).toBe(CHARGERS);
    expect(report.metrics.connected).toBe(CHARGERS);
  });

  it("refuses a duration that is not a positive number", async () => {
    const dir = reportDir();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await quietly(() =>
        runFuzz({ endpoint: "ws://127.0.0.1:1", workers: 1, flood: false, duration: -1, report: "json", reportDir: dir }),
      );
    } finally {
      error.mockRestore();
    }
    expect(readdirSync(dir)).toEqual([]);
  });

  it("SIGTERM ends the run through the same finish as Ctrl+C", () => {
    // Only this test's listener may see the emitted signal: the runner has
    // its own, and one of them could end the run.
    const others = process.listeners("SIGTERM");
    others.forEach((l) => process.removeListener("SIGTERM", l));
    try {
      const finish = vi.fn();
      stopOn(finish);
      process.emit("SIGTERM");
      process.emit("SIGINT");
      expect(finish).toHaveBeenCalledTimes(1);
      expect(process.listenerCount("SIGTERM")).toBe(0);
    } finally {
      others.forEach((l) => process.on("SIGTERM", l));
    }
  });
});

/** The reconnect waits 5 s; the run must outlast it. */
const RECONNECT_RUN_SEC = 7;
const RECONNECT_TEST_MS = 20_000;

describe("C2: load-test reconnects a dropped charger and counts only sockets that opened", () => {
  it(
    "connects again after the server closes a charger",
    async () => {
      const seen: string[] = [];
      const endpoint = await start((client) => {
        seen.push(client.identity);
        if (seen.length === 1) setTimeout(() => void client.close(), DROP_AFTER_MS);
      });
      const dir = reportDir();
      await quietly(() =>
        runLoadTest({ endpoint, clients: 1, rampUp: RAMP_UP_SEC, duration: RECONNECT_RUN_SEC, report: "json", reportDir: dir }),
      );
      expect(seen).toEqual(["LoadTester-1", "LoadTester-1"]);
      const report = readReport(dir);
      expect(report.metrics.reconnects).toBe(1);
      expect(report.metrics.dropped).toBe(1);
      expect(report.metrics.connected).toBe(1);
      expect(report.metrics.booted).toBe(1);
    },
    RECONNECT_TEST_MS,
  );

  it("a refused connection is failed, not connected and dropped", async () => {
    const endpoint = await start();
    // Closing the server leaves a port nothing listens on.
    await servers.splice(0)[0]?.close({ force: true });
    const dir = reportDir();
    await quietly(() =>
      runLoadTest({ endpoint, clients: CHARGERS, rampUp: RAMP_UP_SEC, duration: 1, report: "json", reportDir: dir }),
    );
    const report = readReport(dir);
    expect(report.metrics.connected).toBe(0);
    expect(report.metrics.dropped).toBe(0);
    expect(Number(report.metrics.failed)).toBeGreaterThanOrEqual(CHARGERS);
  });
});

/** A 10 ms timer allows at most 100 calls a second per client. */
const TIMER_CAP_MSG_PER_SEC = 100;

describe("C3: bench sends the next Heartbeat when the answer arrives", () => {
  it("measures more than a 10 ms timer allows, one call outstanding", async () => {
    let outstanding = 0;
    let most = 0;
    const endpoint = await start((client) => {
      client.use(async (ctx, next) => {
        if (ctx.type !== "incoming_call") return next();
        outstanding++;
        most = Math.max(most, outstanding);
        try {
          return await next();
        } finally {
          outstanding--;
        }
      });
    });
    const dir = reportDir();
    await quietly(() =>
      runBench({ endpoint, duration: SHORT_RUN_SEC, concurrency: 1, protocol: "ocpp1.6", report: "json", reportDir: dir }),
    );
    const report = readReport(dir);
    expect(Number(report.metrics.throughputMsgPerSec)).toBeGreaterThan(TIMER_CAP_MSG_PER_SEC);
    expect(report.metrics.errors).toBe(0);
    expect(most).toBe(1);
  });
});
