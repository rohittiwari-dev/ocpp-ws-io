import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { beforeAll, describe, expect, it } from "vitest";

/**
 * Editor suggestions in handler returns and call params, asked of the
 * TypeScript language service, the engine editors such as VS Code run. The
 * source below is never compiled on its own: an incomplete `{ }` is exactly
 * where a user asks for suggestions.
 *
 * Two things must hold for them to appear: no untyped fallback overload that
 * the incomplete object matches (its expected type is `any`), and the
 * method-only overloads declared before the version-named ones (with every
 * overload failing, the editor uses the first that takes enough arguments).
 */
const source = `
import { BrowserOCPPClient } from "../src/browser/client.js";
import { OCPPClient } from "../src/client/client.js";
import { OCPPServer } from "../src/server/server.js";
import { createValidator } from "../src/core/validation/validator.js";

void createValidator("", []);

const v16 = new OCPPServer({ protocols: ["ocpp1.6"] });
const mixed = new OCPPServer({ protocols: ["ocpp1.6", "ocpp2.0.1"] });

v16.on("client", (client) => {
  client.forProtocol("ocpp1.6")?.handle("BootNotification", () => {
    return { /*forProtocol-handle*/ };
  });
  client.handle("BootNotification", () => ({ /*handle*/ }));
  client.handle("BootNotification", () => ({ currentTime: "", /*handle-partial*/ }));
  client.handle("ocpp1.6", "BootNotification", () => ({ /*version-handle*/ }));
});

mixed.on("client", (client) => {
  client.handle("BootNotification", () => ({ /*mixed-handle*/ }));
});

v16.route("/ocpp/:identity").on("client", (client) => {
  client.handle("Heartbeat", () => ({ /*route-connection-handle*/ }));
});

const charger = new OCPPClient({ identity: "CP1", endpoint: "ws://x", protocols: ["ocpp1.6"] });
void charger.call("BootNotification", { /*call-params*/ });
void charger.call("ocpp1.6", "BootNotification", { /*version-call-params*/ });

v16.route("/r/:id").handle("Heartbeat", () => ({ /*router-handle*/ }));
void v16.sendToClient("CP1", "ChangeAvailability", { /*send-to-client-params*/ });
void v16.sendToClient("CP1", "ocpp1.6", "ChangeAvailability", { /*version-send-to-client-params*/ });
void v16.broadcast("ChangeAvailability", { /*broadcast-params*/ });

v16.on("client", (client) => {
  client.handle("Heartbeat", async () => ({ /*async-handle*/ }));
  client.handle("ocpp1.6", "Heartbeat", ({ unconfirmed }) => {
    void unconfirmed;
    return { /*block-handle*/ };
  });
});

const browser = new BrowserOCPPClient({ identity: "CP1", endpoint: "ws://x", protocols: ["ocpp1.6"] });
void browser.call("BootNotification", { /*browser-call-params*/ });
browser.handle("Heartbeat", () => ({ /*browser-handle*/ }));

v16.on("client", (client) => {
  client.handle("Heartbeat", () => ({ currentTime: "", /*full-handle*/ }));
  client.handle("Heartbeat", async () => ({ currentTime: "", /*full-async-handle*/ }));
  client.handle("ocpp1.6", "Heartbeat", ({ unconfirmed }) => {
    void unconfirmed;
    return { currentTime: "", /*full-block-handle*/ };
  });
  client.forProtocol("ocpp1.6")?.handle("Heartbeat", async () => ({ currentTime: "", /*full-forProtocol-handle*/ }));
});
charger.handle("Reset", () => ({ status: "Accepted", /*full-client-handle*/ }));
charger.handle("Reset", async () => ({ status: "Accepted", /*full-async-client-handle*/ }));
v16.route("/f/:id").handle("Heartbeat", () => ({ currentTime: "", /*full-router-handle*/ }));
v16.route("/fa/:id").handle("Heartbeat", async () => ({ currentTime: "", /*full-async-router-handle*/ }));
browser.handle("Heartbeat", () => ({ currentTime: "", /*full-browser-handle*/ }));
browser.handle("Heartbeat", async () => ({ currentTime: "", /*full-async-browser-handle*/ }));

// UX1: several versions. Their requests and responses share few fields.
const twoVersions = new OCPPClient({ identity: "CP1", endpoint: "ws://x", protocols: ["ocpp1.6", "ocpp2.0.1"] });
twoVersions.handle("BootNotification", (ctx) => {
  void ctx.params./*mixed-params*/;
  if (ctx.protocol === "ocpp2.0.1") void ctx.params./*mixed-params-narrowed*/;
  if (ctx.protocol === "ocpp1.6") { const /*hover-narrowed*/p16 = ctx.params; void p16; }
  const /*hover-unnarrowed*/both = ctx.params;
  void both;
  return { status: "Accepted", currentTime: "", interval: 1 };
});
twoVersions.handle("Reset", (ctx) => {
  if (ctx.protocol === "ocpp1.6") { const /*hover-shared*/r16 = ctx.params; void r16; }
  return { status: "Accepted" };
});
mixed.on("client", (client) => {
  client.handle("BootNotification", (ctx) => {
    void ctx.params./*mixed-connection-params*/;
    return { status: "Accepted", currentTime: "", interval: 1 };
  });
});
mixed.route("/m/:id").handle("BootNotification", (ctx) => {
  void ctx.params./*mixed-route-params*/;
  return { status: "Accepted", currentTime: "", interval: 1 };
});
void twoVersions.call("BootNotification", { chargePointVendor: "v", chargePointModel: "m" }).then((r) => r./*mixed-call-result*/);
void mixed.sendToClient("CP1", "Reset", { type: "Hard" }).then((r) => r?./*mixed-send-to-client-result*/);

// OP2: no protocol with types. OCPP names and fields are suggested; any name
// and object are still accepted.
const emptyList = new OCPPClient({ identity: "CP1", endpoint: "ws://x", protocols: [] });
const vendorOnly = new OCPPClient({ identity: "CP1", endpoint: "ws://x", protocols: ["vendor-x"] });
const emptyServer = new OCPPServer({ protocols: [] });
// Names are asked on their own calls: an editor that just completed a name
// can answer the same call's handler from a stale check.
emptyList.handle("Heartbeat", () => ({}));
vendorOnly.handle("Heartbeat", () => ({}));
emptyServer.route("/e/:id").handle("Heartbeat", () => ({}));
void emptyList.call("Heartbeat", {});
void vendorOnly.safeCall("Heartbeat", {});
void emptyServer.sendToClient("CP1", "Heartbeat", {});
emptyList.handle("BootNotification", (ctx) => { void ctx.params./*op2-params*/; return {}; });
vendorOnly.handle("BootNotification", (ctx) => { void ctx.params./*op2-vendor-params*/; return {}; });
emptyServer.route("/e/:id").handle("BootNotification", (ctx) => { void ctx.params./*op2-route-params*/; return {}; });
void emptyList.call("BootNotification", { /*op2-call-params*/ });
void vendorOnly.safeCall("BootNotification", { /*op2-vendor-call-params*/ });
void emptyServer.sendToClient("CP1", "BootNotification", { /*op2-send-to-client-params*/ });
void emptyList.call("VendorPing", { anything: 1 });
`;

const pkg = join(__dirname, "..");
const file = join(pkg, "test", "__suggestions__.ts").replace(/\\/g, "/");
let service: ts.LanguageService;

/** The editor's hover text for the identifier right after a marker. */
function hoverAt(marker: string): string {
  const pos = source.indexOf(`/*${marker}*/`) + `/*${marker}*/`.length;
  const info = service.getQuickInfoAtPosition(file, pos);
  return ts.displayPartsToString(info?.displayParts ?? []);
}

/** Property names the editor suggests at a marker. */
function suggestionsAt(marker: string): string[] {
  const pos = source.indexOf(`/*${marker}*/`);
  if (pos < 0) throw new Error(`no marker ${marker}`);
  const list = service.getCompletionsAtPosition(file, pos, {});
  return (list?.entries ?? [])
    .filter((e) => e.kind === ts.ScriptElementKind.memberVariableElement)
    .map((e) => e.name)
    .sort();
}

describe("editor suggestions", () => {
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
    const host: ts.LanguageServiceHost = {
      getScriptFileNames: () => [file],
      getScriptVersion: () => "1",
      getScriptSnapshot: (name) => {
        if (name.replace(/\\/g, "/") === file) {
          return ts.ScriptSnapshot.fromString(source);
        }
        return ts.sys.fileExists(name)
          ? ts.ScriptSnapshot.fromString(readFileSync(name, "utf8"))
          : undefined;
      },
      getCurrentDirectory: () => pkg,
      getCompilationSettings: () => config.options,
      getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
      fileExists: (name) =>
        name.replace(/\\/g, "/") === file || ts.sys.fileExists(name),
      readFile: (name) =>
        name.replace(/\\/g, "/") === file ? source : ts.sys.readFile(name),
      readDirectory: ts.sys.readDirectory,
      directoryExists: ts.sys.directoryExists,
      getDirectories: ts.sys.getDirectories,
    };
    service = ts.createLanguageService(host, ts.createDocumentRegistry());
    // The service builds and checks the program on its first query (seconds,
    // more under a parallel turbo run); pay that here, not in the first test.
    suggestionsAt("handle");
  }, 120_000);

  const boot16 = ["currentTime", "interval", "status"];

  it.each([
    ["forProtocol-handle", boot16],
    ["handle", boot16],
    ["handle-partial", ["interval", "status"]],
    ["version-handle", boot16],
    ["route-connection-handle", ["currentTime"]],
    ["browser-handle", ["currentTime"]],
    ["router-handle", ["currentTime"]],
  ])("suggests the response fields in %s", (marker, expected) => {
    expect(suggestionsAt(marker)).toEqual(expected);
  });

  // A handler may return a promise, but its answer is never one: the
  // promise's own members must not be suggested as response fields, in an
  // empty object or in one that has every field.
  it.each([
    ["handle"],
    ["async-handle"],
    ["block-handle"],
    ["version-handle"],
    ["router-handle"],
    ["browser-handle"],
    ["forProtocol-handle"],
    ["full-handle"],
    ["full-async-handle"],
    ["full-block-handle"],
    ["full-forProtocol-handle"],
    ["full-client-handle"],
    ["full-async-client-handle"],
    ["full-router-handle"],
    ["full-async-router-handle"],
    ["full-browser-handle"],
    ["full-async-browser-handle"],
  ])("does not suggest then, catch or finally in %s", (marker) => {
    const pos = source.indexOf(`/*${marker}*/`);
    const all = (service.getCompletionsAtPosition(file, pos, {})?.entries ?? []).map((e) => e.name);
    expect(all).not.toEqual(expect.arrayContaining(["then"]));
    expect(all).not.toEqual(expect.arrayContaining(["catch"]));
    expect(all).not.toEqual(expect.arrayContaining(["finally"]));
  });

  it("suggests the declared protocols in createValidator", () => {
    const pos = source.indexOf('createValidator("') + 'createValidator("'.length;
    const names = (service.getCompletionsAtPosition(file, pos, {})?.entries ?? []).map((e) => e.name);
    expect(names).toEqual(expect.arrayContaining(["ocpp1.6", "ocpp2.0.1", "ocpp2.1"]));
  });

  it("suggests the fields of every configured version on a mixed server", () => {
    expect(suggestionsAt("mixed-handle")).toEqual([
      "currentTime",
      "customData",
      "interval",
      "status",
      "statusInfo",
    ]);
  });

  it.each([
    ["send-to-client-params"],
    ["version-send-to-client-params"],
    ["broadcast-params"],
  ])("suggests the request fields in %s", (marker) => {
    expect(suggestionsAt(marker)).toEqual(["connectorId", "type"]);
  });

  // UX1. An editor suggests only the fields every version has, and 1.6 and
  // 2.0.1 share none in BootNotification, so the list was empty.
  const bootBoth = ["chargePointVendor", "chargingStation", "reason"];
  it.each([
    ["mixed-params", bootBoth],
    ["mixed-connection-params", bootBoth],
    ["mixed-route-params", bootBoth],
    ["mixed-params-narrowed", ["chargingStation", "reason"]],
    ["mixed-call-result", ["currentTime", "statusInfo"]],
    ["mixed-send-to-client-result", ["status", "statusInfo"]],
  ])("suggests the fields of every version in %s", (marker, expected) => {
    expect(suggestionsAt(marker)).toEqual(expect.arrayContaining(expected));
  });

  // UX1a. The other versions' fields are named as one type in hover text,
  // not listed one by one as `?: never`.
  it("names the other versions' fields as one type in hover text", () => {
    expect(hoverAt("hover-narrowed")).toBe(
      "const p16: OCPP16.BootNotificationRequest & NotInThisVersion<keyof OCPP201.BootNotificationRequest>",
    );
    expect(hoverAt("hover-unnarrowed")).not.toContain("?: never");
    expect(hoverAt("hover-shared")).toMatch(
      /^const r16: OCPP16\.ResetRequest & NotInThisVersion<("evseId" \| "customData"|"customData" \| "evseId")>$/,
    );
  });

  // OP2. With `protocols: []` or only untyped protocols, any action name is
  // accepted; the OCPP names and their fields are now suggested too.
  it.each([
    ['emptyList.handle("'],
    ['vendorOnly.handle("'],
    ['emptyServer.route("/e/:id").handle("'],
    ['emptyList.call("'],
    ['vendorOnly.safeCall("'],
    ['emptyServer.sendToClient("CP1", "'],
  ])("suggests the OCPP action names after %s", (prefix) => {
    const pos = source.indexOf(prefix) + prefix.length;
    const names = (service.getCompletionsAtPosition(file, pos, {})?.entries ?? []).map((e) => e.name);
    expect(names).toEqual(expect.arrayContaining(["BootNotification", "TransactionEvent", "StartTransaction"]));
  });

  it.each([
    ["op2-params"],
    ["op2-vendor-params"],
    ["op2-route-params"],
    ["op2-call-params"],
    ["op2-vendor-call-params"],
    ["op2-send-to-client-params"],
  ])("suggests the OCPP request fields in %s", (marker) => {
    expect(suggestionsAt(marker)).toEqual(expect.arrayContaining(bootBoth));
  });

  it.each([
    ["call-params"],
    ["version-call-params"],
    ["browser-call-params"],
  ])("suggests the request fields in %s", (marker) => {
    expect(suggestionsAt(marker)).toEqual(
      expect.arrayContaining(["chargePointModel", "chargePointVendor"]),
    );
  });
});
