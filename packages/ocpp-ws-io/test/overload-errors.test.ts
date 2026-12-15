import { join } from "node:path";
import ts from "typescript";
import { beforeAll, describe, expect, it } from "vitest";

/**
 * BX11: a payload mistake in a version-named call is reported as the payload
 * mistake. TypeScript shows only the last overload's error when more than
 * three overloads take that many arguments, so the typed version-named
 * overload is declared last. Each line below sends Reset a `type` that 2.0.1
 * does not have.
 */
const lines = [
  'import { BrowserOCPPClient } from "../src/browser/client.js";',
  'import { OCPPClient } from "../src/client/client.js";',
  'import { OCPPServer } from "../src/server/server.js";',
  'const c = new OCPPClient({ identity: "CP1", endpoint: "ws://x", protocols: ["ocpp2.0.1"] });',
  'const b = new BrowserOCPPClient({ identity: "CP1", endpoint: "ws://x", protocols: ["ocpp2.0.1"] });',
  'const s = new OCPPServer({ protocols: ["ocpp2.0.1"] });',
  'void c.call("ocpp2.0.1", "Reset", { type: "Later" }); // call',
  'void c.call("ocpp2.0.1", "Reset", { type: "Later" }, { timeoutMs: 1 }); // call-options',
  'void c.safeCall("ocpp2.0.1", "Reset", { type: "Later" }); // safeCall',
  'void c.safeCall("ocpp2.0.1", "Reset", { type: "Later" }, { timeoutMs: 1 }); // safeCall-options',
  'void b.call("ocpp2.0.1", "Reset", { type: "Later" }); // browser-call',
  's.on("client", (cl) => { void cl.call("ocpp2.0.1", "Reset", { type: "Later" }); }); // connection-call',
  'void s.sendToClient("CP1", "ocpp2.0.1", "Reset", { type: "Later" }); // sendToClient',
  'void s.safeSendToClient("CP1", "ocpp2.0.1", "Reset", { type: "Later" }); // safeSendToClient',
  'void c.call("Reset", { type: "Later" }); // method-only',
];
const source = `${lines.join("\n")}\n`;

const pkg = join(__dirname, "..");
const file = join(pkg, "test", "__overload_errors__.ts").replaceAll("\\", "/");
/** Building the program reads the package's sources: slow under load. */
const SETUP_TIMEOUT_MS = 120_000;
let errors = new Map<string, string>();

const isSnippet = (name: string) => name.replaceAll("\\", "/") === file;

describe("BX11: a version-named call reports the payload mistake", () => {
  beforeAll(() => {
    const config = ts.getParsedCommandLineOfConfigFile(
      join(pkg, "tsconfig.test.json"),
      {},
      {
        ...ts.sys,
        onUnRecoverableConfigFileDiagnostic: (d) => {
          throw new Error(ts.flattenDiagnosticMessageText(d.messageText, "\n"));
        },
      },
    );
    if (!config) throw new Error("tsconfig.test.json did not parse");
    const host = ts.createCompilerHost(config.options);
    const getSourceFile = host.getSourceFile.bind(host);
    host.getSourceFile = (name, target, ...rest) =>
      isSnippet(name)
        ? ts.createSourceFile(name, source, target)
        : getSourceFile(name, target, ...rest);
    const fileExists = host.fileExists.bind(host);
    host.fileExists = (name) => isSnippet(name) || fileExists(name);
    const program = ts.createProgram([file], config.options, host);
    const sf = program.getSourceFile(file);
    if (!sf) throw new Error("snippet not compiled");
    errors = new Map(
      ts.getPreEmitDiagnostics(program, sf).flatMap((d) => {
        const line =
          d.start === undefined
            ? -1
            : sf.getLineAndCharacterOfPosition(d.start).line;
        const tag = lines[line]?.split("// ")[1];
        return tag
          ? [[tag, ts.flattenDiagnosticMessageText(d.messageText, "\n")]]
          : [];
      }),
    );
  }, SETUP_TIMEOUT_MS);

  it.each([
    "call",
    "call-options",
    "safeCall",
    "browser-call",
    "connection-call",
    "sendToClient",
    "safeSendToClient",
  ])("%s: names the payload's type, not UncheckedAction", (tag) => {
    const message = errors.get(tag);
    expect(message, `no error on the ${tag} line`).toBeDefined();
    expect(message).toContain("ResetEnumType");
    expect(message).not.toContain("UncheckedAction");
  });

  // Three overloads or fewer take that many arguments, so TypeScript lists
  // them all, a typed one first.
  it.each(["method-only", "safeCall-options"])(
    "%s: names the payload's type first",
    (tag) => {
      const message = errors.get(tag) ?? "";
      expect(message).toContain("ResetEnumType");
      expect(message.indexOf("ResetEnumType")).toBeLessThan(
        message.indexOf("UncheckedAction"),
      );
    },
  );
});
