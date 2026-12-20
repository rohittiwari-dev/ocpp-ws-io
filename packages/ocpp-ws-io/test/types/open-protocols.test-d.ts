import { createRouter, OCPPClient, OCPPServer, unchecked } from "../../src/index.js";

// OP1: protocols without types are sent and handled by name, as in ocpp-rpc,
// while typed versions keep exact params and their action names suggested.

export function noProtocolList() {
  // No list: P is a plain string, which stands for the typed versions.
  const server = new OCPPServer({});
  server.on("client", (c) => {
    c.handle("Heartbeat", () => ({ currentTime: "" }));
    // @ts-expect-error a vendor action needs unchecked() or a listed protocol
    void c.call("VendorPing", {});
    // @ts-expect-error a typo of Reset is caught
    void c.call("Rest", { type: "Soft" });
    void c.call(unchecked("VendorPing"), {});
  });
}

export function emptyList() {
  // WS-2: [] negotiates no protocol, so any action is taken, untyped.
  const server = new OCPPServer({ protocols: [] });
  server.on("client", (c) => {
    c.handle("Heartbeat", () => ({ currentTime: "" }));
    c.handle("VendorPing", () => ({}));
    void c.call("VendorPing", {});
    void c.call<{ ok: boolean }>("VendorPing", {});
    c.removeHandler("VendorPing");
    // @ts-expect-error a CALL is still answered with an object
    c.handle("VendorPing", () => "text");
  });
  createRouter("/apps/:id").config({ protocols: [] });
}

export function vendorOnly() {
  const server = new OCPPServer({ protocols: ["vendor-x"] });
  server.on("client", (c) => {
    c.handle("VendorPing", () => ({}));
    c.handle("vendor-x", "VendorPing", () => ({}));
    void c.call("VendorPing", { a: 1 });
    void c.call("vendor-x", "VendorPing", { a: 1 });
    c.removeHandler("vendor-x", "VendorPing");
    c.removeHandler("VendorPing");
  });
  void server.sendToClient("CP1", "VendorPing", {});
  void server.sendToClient("CP1", "vendor-x", "VendorPing", {});
  const client = new OCPPClient({ identity: "CP1", endpoint: "ws://x", protocols: ["vendor-x"] });
  void client.call("VendorPing", {});
  void client.send("VendorEvent", {});
}

export function mixed() {
  const server = new OCPPServer({ protocols: ["ocpp1.6", "vendor-x"] });
  server.on("client", (c) => {
    c.handle("BootNotification", () => ({ status: "Accepted", currentTime: "", interval: 1 }));
    c.handle("vendor-x", "VendorPing", () => ({}));
    void c.call("vendor-x", "VendorPing", {});
    // The vendor protocol's own action of the same name is its own.
    void c.call("vendor-x", "BootNotification", { anything: 1 });
    // @ts-expect-error a 1.6 action keeps exact params
    void c.call("BootNotification", { bogus: 1 });
    // @ts-expect-error ocpp1.6 is typed: a vendor name there needs unchecked()
    void c.call("ocpp1.6", "VendorPing", {});
    // @ts-expect-error without a version the name is ambiguous: name the version
    void c.call("VendorPing", {});
  });
  void server.sendToClient("CP1", "vendor-x", "VendorPing", {});
}

export function typedOnly() {
  const client = new OCPPClient({ identity: "CP1", endpoint: "ws://x", protocols: ["ocpp1.6"] });
  // @ts-expect-error a vendor action needs unchecked()
  void client.call("VendorPing", {});
  void client.call<{ ok: boolean }>(unchecked("VendorPing"), {});
  // @ts-expect-error a vendor action needs unchecked() here too
  client.removeHandler("VendorPing");
  client.removeHandler(unchecked("VendorPing"));
}
