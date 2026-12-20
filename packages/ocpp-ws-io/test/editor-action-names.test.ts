import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { describe, expect, it } from "vitest";

/**
 * ED1: the editor suggests action names while the call's later arguments are
 * already written, `call("|", {})`. Before the fix the language service never
 * answered these requests, in any version since 3.1. A request that hangs
 * blocks its thread, which a test timeout cannot interrupt, so the requests
 * run in a worker that is terminated at the deadline.
 */
const source = `
import { BrowserOCPPClient } from "../src/browser/client.js";
import { OCPPClient } from "../src/client/client.js";
import { OCPPServer } from "../src/server/server.js";

const c16 = new OCPPClient({ identity: "CP1", endpoint: "ws://x", protocols: ["ocpp1.6"] });
const c201 = new OCPPClient({ identity: "CP1", endpoint: "ws://x", protocols: ["ocpp2.0.1"] });
const c21 = new OCPPClient({ identity: "CP1", endpoint: "ws://x", protocols: ["ocpp2.1"] });
const b16 = new BrowserOCPPClient({ identity: "CP1", endpoint: "ws://x", protocols: ["ocpp1.6"] });
const server = new OCPPServer({ protocols: ["ocpp1.6"] });

void c16.call("§call", {});
void c16.call("Heart§inside", {});
void c201.call("§call201", {});
void c16.safeCall("§safeCall", {});
c16.handle("§handle", () => ({}));
void c21.send("§send", {});
void b16.call("§browserCall", {});
server.on("client", (client) => {
  void client.call("§connectionCall", {});
});
void server.sendToClient("CP1", "§sendToClient", {});
`;

/**
 * Each marker's position in the source with every marker removed. A marker is
 * `§` and a name that runs to the closing quote: `"§call"`, `"Heart§inside"`.
 */
function markers(text: string): { text: string; at: Record<string, number> } {
  const [head = "", ...rest] = text.split("§");
  return rest.reduce(
    (acc, part) => {
      const name = part.slice(0, part.indexOf('"'));
      acc.at[name] = acc.text.length;
      acc.text += part.slice(name.length);
      return acc;
    },
    { text: head, at: {} as Record<string, number> },
  );
}

/** Runs in the worker: builds a language service and asks at each marker. */
const workerCode = `
const { parentPort, workerData } = require("node:worker_threads");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const ts = require(require.resolve("typescript", { paths: [workerData.pkg] }));
const file = join(workerData.pkg, "test", "__action_names__.ts").replace(/\\\\/g, "/");
const config = ts.getParsedCommandLineOfConfigFile(join(workerData.pkg, "tsconfig.test.json"), {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} });
const host = {
  getScriptFileNames: () => [file],
  getScriptVersion: () => "1",
  getScriptSnapshot: (name) => name.replace(/\\\\/g, "/") === file ? ts.ScriptSnapshot.fromString(workerData.text) : ts.sys.fileExists(name) ? ts.ScriptSnapshot.fromString(readFileSync(name, "utf8")) : undefined,
  getCurrentDirectory: () => workerData.pkg,
  getCompilationSettings: () => config.options,
  getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
  fileExists: (name) => name.replace(/\\\\/g, "/") === file || ts.sys.fileExists(name),
  readFile: (name) => name.replace(/\\\\/g, "/") === file ? workerData.text : ts.sys.readFile(name),
  readDirectory: ts.sys.readDirectory,
  directoryExists: ts.sys.directoryExists,
  getDirectories: ts.sys.getDirectories,
};
const service = ts.createLanguageService(host, ts.createDocumentRegistry());
service.getSemanticDiagnostics(file);
for (const [name, pos] of Object.entries(workerData.at)) {
  const list = service.getCompletionsAtPosition(file, pos, {});
  const names = (list?.entries ?? []).filter((e) => e.kind === ts.ScriptElementKind.string).map((e) => e.name);
  parentPort.postMessage({ name, names });
}
parentPort.postMessage({ done: true });
`;

interface Answer {
  name?: string;
  names?: string[];
  done?: boolean;
}

/** Action names suggested at each marker, or the markers that never answered. */
function askAll(deadlineMs: number): Promise<Map<string, string[]>> {
  const { text, at } = markers(source);
  const answers = new Map<string, string[]>();
  const worker = new Worker(workerCode, {
    eval: true,
    workerData: { pkg: join(__dirname, ".."), text, at },
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const pending = Object.keys(at).filter((name) => !answers.has(name));
      void worker.terminate();
      reject(new Error(`no answer within ${deadlineMs} ms at: ${pending.join(", ")}`));
    }, deadlineMs);
    worker.on("message", (answer: Answer) => {
      if (answer.done) {
        clearTimeout(timer);
        void worker.terminate();
        resolve(answers);
        return;
      }
      if (answer.name && answer.names) answers.set(answer.name, answer.names);
    });
    worker.on("error", (err: Error) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

/** Building and checking the program takes seconds, more under a parallel run. */
const DEADLINE_MS = 60_000;
/** Room for the test itself past the worker's deadline. */
const TEST_SLACK_MS = 10_000;

describe("ED1: action names are suggested with later arguments written", () => {
  it(
    "answers every request, with the names of the right version",
    async () => {
      const answers = await askAll(DEADLINE_MS);
      ["call", "inside", "safeCall", "handle", "browserCall", "connectionCall", "sendToClient"].forEach((name) => {
        expect(answers.get(name), name).toEqual(
          expect.arrayContaining(["BootNotification", "Heartbeat"]),
        );
      });
      expect(answers.get("call201")).toEqual(
        expect.arrayContaining(["BootNotification", "TransactionEvent"]),
      );
      expect(answers.get("send")).toEqual(["NotifyPeriodicEventStream"]);
    },
    DEADLINE_MS + TEST_SLACK_MS,
  );
});
