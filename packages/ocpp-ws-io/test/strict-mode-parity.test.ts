import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { OCPPClient } from "../src/client/client.js";
import { unchecked } from "../src/core/unchecked.js";
import { createValidator } from "../src/core/validation/validator.js";
import { OCPPServer } from "../src/server/server.js";
import type { StrictValidationFailure } from "../src/types/events.js";
import type { JsonObject } from "../src/types/json.js";

// Regressions from artifacts/strict-mode/REPORT.md: strict mode as ocpp-rpc
// 2.2.1 has it, with the options only ocpp-ws-io has.

// The error text for strict mode without protocols. Matches "strictMode requires
// protocols to be specified (e.g. …)"; rejects "Missing strictMode validator".
const NO_PROTOCOLS = /strictMode requires protocols to be specified/;
const endpoint = "ws://127.0.0.1:1";
/** Any valid option, to show a later reconfigure() is not refused. */
const CALL_TIMEOUT_MS = 5000;

describe("S1: a client in strict mode needs protocols", () => {
  it("throws when strictMode is true and no protocols are set", () => {
    expect(
      () => new OCPPClient({ identity: "CP1", endpoint, strictMode: true }),
    ).toThrow(NO_PROTOCOLS);
  });

  it("throws for an empty protocols list too", () => {
    expect(
      () =>
        new OCPPClient({
          identity: "CP1",
          endpoint,
          protocols: [],
          strictMode: true,
        }),
    ).toThrow(NO_PROTOCOLS);
  });

  it("still takes strict mode with protocols, and no strict mode without", () => {
    expect(
      () =>
        new OCPPClient({
          identity: "CP1",
          endpoint,
          protocols: ["ocpp1.6"],
          strictMode: true,
        }),
    ).not.toThrow();
    expect(() => new OCPPClient({ identity: "CP1", endpoint })).not.toThrow();
  });
});

describe("SM-1: reconfigure() refuses strict mode without protocols", () => {
  it("on the server, and applies nothing", () => {
    const server = new OCPPServer({ logging: false });
    expect(() => server.reconfigure({ strictMode: true })).toThrow(
      NO_PROTOCOLS,
    );
    // Not applied: a later reconfigure would otherwise fail the same check.
    expect(() => server.reconfigure({ callTimeoutMs: CALL_TIMEOUT_MS })).not.toThrow();
  });

  it("on the client, and applies nothing", () => {
    const client = new OCPPClient({ identity: "CP1", endpoint });
    expect(() => client.reconfigure({ strictMode: true })).toThrow(
      NO_PROTOCOLS,
    );
    expect(() => client.reconfigure({ callTimeoutMs: CALL_TIMEOUT_MS })).not.toThrow();
  });

  it("takes strict mode when protocols are set in the same call", () => {
    const client = new OCPPClient({ identity: "CP1", endpoint });
    expect(() =>
      client.reconfigure({ protocols: ["ocpp1.6"], strictMode: true }),
    ).not.toThrow();
  });
});

const servers: OCPPServer[] = [];
const clients: OCPPClient[] = [];
const sockets: WebSocket[] = [];

afterEach(async () => {
  for (const ws of sockets.splice(0)) ws.terminate();
  for (const c of clients.splice(0)) await c.close({ force: true }).catch(() => {});
  for (const s of servers.splice(0)) await s.close({ force: true }).catch(() => {});
});

type Protocol = "ocpp1.6" | "ocpp2.1";

/** A server and a client on one protocol, each strict or not, with failures recorded. */
async function pair(
  protocol: Protocol,
  strict: { server: boolean; client: boolean },
  answer: () => JsonObject,
) {
  const server = new OCPPServer({
    protocols: [protocol],
    strictMode: strict.server,
    logging: false,
  });
  servers.push(server);
  const serverFailures: StrictValidationFailure[] = [];
  server.on("client", (c) => {
    c.on("strictValidationFailure", (f) => serverFailures.push(f));
    c.on("error", () => {});
    // unchecked: some answers break the schema on purpose.
    c.handle(unchecked("Heartbeat"), answer);
  });
  const { port } = (await server.listen(0)).address() as AddressInfo;
  const client = new OCPPClient({
    identity: "CP1",
    endpoint: `ws://127.0.0.1:${port}`,
    protocols: [protocol],
    strictMode: strict.client,
    reconnect: false,
    logging: false,
  });
  clients.push(client);
  const clientFailures: StrictValidationFailure[] = [];
  client.on("strictValidationFailure", (f) => clientFailures.push(f));
  client.on("error", () => {});
  await client.connect();
  return { client, serverFailures, clientFailures };
}

const NOW = () => ({ currentTime: new Date().toISOString() });

describe("S4: strictValidationFailure carries ocpp-rpc's fields", () => {
  it("for a call this side sends", async () => {
    const { client, clientFailures } = await pair(
      "ocpp1.6",
      { server: false, client: true },
      NOW,
    );
    await expect(client.call(unchecked("Heartbeat"), { bogus: 1 })).rejects.toThrow();
    expect(clientFailures).toHaveLength(1);
    expect(clientFailures[0]).toMatchObject({
      method: "Heartbeat",
      params: { bogus: 1 },
      result: null,
      outbound: true,
      isCall: true,
      message: { bogus: 1 },
    });
    expect(clientFailures[0]?.messageId).toEqual(expect.any(String));
    expect(clientFailures[0]?.error).toBeInstanceOf(Error);
  });

  it("for a call this side receives", async () => {
    const { client, serverFailures } = await pair(
      "ocpp1.6",
      { server: true, client: false },
      NOW,
    );
    await expect(client.call(unchecked("Heartbeat"), { bogus: 1 })).rejects.toThrow();
    expect(serverFailures).toHaveLength(1);
    expect(serverFailures[0]).toMatchObject({
      method: "Heartbeat",
      params: { bogus: 1 },
      result: null,
      outbound: false,
      isCall: true,
    });
  });

  it("for this side's own answer, with the call's params", async () => {
    const { client, serverFailures } = await pair(
      "ocpp1.6",
      { server: true, client: false },
      () => ({}),
    );
    await expect(client.call("Heartbeat", {})).rejects.toThrow();
    expect(serverFailures).toHaveLength(1);
    expect(serverFailures[0]).toMatchObject({
      method: "Heartbeat",
      params: {},
      result: {},
      outbound: true,
      isCall: false,
      message: {},
    });
  });

  it("for an answer this side receives, with the params it sent", async () => {
    const { client, clientFailures } = await pair(
      "ocpp1.6",
      { server: false, client: true },
      () => ({ bogus: 1 }),
    );
    await expect(client.call("Heartbeat", {})).rejects.toThrow();
    expect(clientFailures).toHaveLength(1);
    expect(clientFailures[0]).toMatchObject({
      method: "Heartbeat",
      params: {},
      result: { bogus: 1 },
      outbound: false,
      isCall: false,
    });
  });

  it("for a SEND this side receives (2.1)", async () => {
    const server = new OCPPServer({
      protocols: ["ocpp2.1"],
      strictMode: true,
      logging: false,
    });
    servers.push(server);
    const failures: StrictValidationFailure[] = [];
    const received = new Promise<void>((resolve) =>
      server.on("client", (c) => {
        c.on("strictValidationFailure", (f) => {
          failures.push(f);
          resolve();
        });
        c.handle("NotifyPeriodicEventStream", () => {});
      }),
    );
    const { port } = (await server.listen(0)).address() as AddressInfo;
    const ws = new WebSocket(`ws://127.0.0.1:${port}/CP1`, ["ocpp2.1"]);
    sockets.push(ws);
    await new Promise((resolve) => ws.once("open", resolve));
    ws.send(JSON.stringify([6, "s1", "NotifyPeriodicEventStream", { id: "x" }]));
    await received;
    expect(failures[0]).toMatchObject({
      messageId: "s1",
      method: "NotifyPeriodicEventStream",
      params: { id: "x" },
      result: null,
      outbound: false,
      isCall: true,
    });
  });
});

describe("SM-6: a route's strict mode is checked when it is configured", () => {
  it("refuses strictMode on a route with no protocols, its own or the server's", () => {
    const server = new OCPPServer({ logging: false });
    servers.push(server);
    expect(() =>
      server.route("/strict/:identity").config({ strictMode: true }),
    ).toThrow(NO_PROTOCOLS);
  });

  it("refuses an explicit strictMode on a route with protocols: []", () => {
    const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
    servers.push(server);
    expect(() =>
      server
        .route("/apps/:identity")
        .config({ protocols: [], strictMode: true }),
    ).toThrow(/protocols: \[\] negotiates no protocol/);
  });

  it("refuses a protocols: [] route on a strict server that does not turn strict mode off", () => {
    const server = new OCPPServer({
      protocols: ["ocpp1.6"],
      strictMode: true,
      logging: false,
    });
    servers.push(server);
    expect(() =>
      server.route("/apps/:identity").config({ protocols: [] }),
    ).toThrow(/protocols: \[\] negotiates no protocol.*add strictMode: false/);
  });

  it("lets a strict server's protocols: [] route with strictMode: false take a charger with no subprotocol", async () => {
    const server = new OCPPServer({
      protocols: ["ocpp1.6"],
      strictMode: true,
      logging: false,
    });
    servers.push(server);
    server
      .route("/apps/:identity")
      .config({ protocols: [], strictMode: false });
    const seen = new Promise<string | undefined>((resolve) =>
      server.on("client", (c) => resolve(c.protocol)),
    );
    const { port } = (await server.listen(0)).address() as AddressInfo;
    const ws = new WebSocket(`ws://127.0.0.1:${port}/apps/A1`);
    sockets.push(ws);
    await new Promise((resolve, reject) => {
      ws.once("open", resolve);
      ws.once("error", reject);
    });
    expect(await seen).toBeUndefined();
  });

  it("checks routes again when the server is reconfigured, and applies nothing", () => {
    const vendor = createValidator("vendor-proto", []);
    const server = new OCPPServer({
      protocols: ["vendor-proto"],
      strictModeValidators: [vendor],
      logging: false,
    });
    servers.push(server);
    // Strict only on this route, with the server's validator.
    server.route("/strict/:identity").config({ strictMode: true });
    expect(() => server.reconfigure({ strictModeValidators: [] })).toThrow(
      /Missing strictMode validator for subprotocol "vendor-proto"/,
    );
    // Not applied: a later reconfigure would otherwise fail the same check.
    expect(() =>
      server.reconfigure({ callTimeoutMs: CALL_TIMEOUT_MS }),
    ).not.toThrow();
  });
});

const vendorPing = {
  $schema: "http://json-schema.org/draft-07/schema#",
  $id: "urn:VendorPing.req",
  type: "object",
  properties: { n: { type: "number" } },
  additionalProperties: false,
};
const vendorPong = {
  $schema: "http://json-schema.org/draft-07/schema#",
  $id: "urn:VendorPing.conf",
  type: "object",
  properties: { pong: { type: "boolean" } },
  additionalProperties: false,
};

/** A server with a VendorPing handler, and a client that is not strict. */
async function vendorServer(server: OCPPServer, clientProtocols = ["ocpp1.6"]) {
  servers.push(server);
  const failures: StrictValidationFailure[] = [];
  let handled = 0;
  server.on("client", (c) => {
    c.on("strictValidationFailure", (f) => failures.push(f));
    c.handle(unchecked("VendorPing"), () => {
      handled++;
      return { pong: true };
    });
  });
  const { port } = (await server.listen(0)).address() as AddressInfo;
  const client = new OCPPClient({
    identity: "CP1",
    endpoint: `ws://127.0.0.1:${port}`,
    protocols: clientProtocols,
    reconnect: false,
    logging: false,
  });
  clients.push(client);
  await client.connect();
  return { client, port, failures, handled: () => handled };
}

describe("S3: strict mode refuses an action with no schema", () => {
  it("rejects an outbound call before it is sent", async () => {
    const { port, handled } = await vendorServer(new OCPPServer({ protocols: ["ocpp1.6"], logging: false }));
    const strict = new OCPPClient({
      identity: "CP2",
      endpoint: `ws://127.0.0.1:${port}`,
      protocols: ["ocpp1.6"],
      strictMode: true,
      reconnect: false,
      logging: false,
    });
    clients.push(strict);
    const failures: StrictValidationFailure[] = [];
    strict.on("strictValidationFailure", (f) => failures.push(f));
    await strict.connect();
    await expect(strict.call(unchecked("VendorPing"), {})).rejects.toMatchObject({
      rpcErrorCode: "NotImplemented",
      message: expect.stringMatching(/No schema for VendorPing/),
    });
    expect(handled()).toBe(0);
    expect(failures[0]).toMatchObject({ method: "VendorPing", outbound: true });
  });

  it("answers an inbound call with NotImplemented, and does not run the handler", async () => {
    const { client, failures, handled } = await vendorServer(new OCPPServer({
      protocols: ["ocpp1.6"],
      strictMode: true, logging: false }));
    await expect(client.call(unchecked("VendorPing"), {})).rejects.toMatchObject({
      rpcErrorCode: "NotImplemented",
    });
    expect(handled()).toBe(0);
    expect(failures[0]).toMatchObject({
      method: "VendorPing",
      outbound: false,
      isCall: true,
    });
  });

  it("leaves an action off strictModeMethods alone", async () => {
    const { client, handled } = await vendorServer(new OCPPServer({
      protocols: ["ocpp1.6"],
      strictMode: true,
      strictModeMethods: ["Heartbeat"], logging: false }));
    await expect(client.call(unchecked("VendorPing"), {})).resolves.toEqual({
      pong: true,
    });
    expect(handled()).toBe(1);
  });

  it("validates an action whose schema a custom validator has", async () => {
    const { client, handled } = await vendorServer(new OCPPServer({
      protocols: ["ocpp1.6"],
      strictMode: true,
      strictModeValidators: [
        createValidator("ocpp1.6", [vendorPing, vendorPong]),
      ], logging: false }));
    await expect(client.call(unchecked("VendorPing"), { n: 1 })).resolves.toEqual({
      pong: true,
    });
    await expect(
      client.call(unchecked("VendorPing"), { n: "x" }),
    ).rejects.toMatchObject({ rpcErrorCode: "TypeConstraintViolation" });
    expect(handled()).toBe(1);
  });

  it("leaves a protocol off the strictMode list alone", async () => {
    const { client, handled } = await vendorServer(new OCPPServer({
      protocols: ["ocpp1.6", "ocpp2.0.1"],
      strictMode: ["ocpp2.0.1"], logging: false }));
    await expect(client.call(unchecked("VendorPing"), {})).resolves.toEqual({
      pong: true,
    });
    expect(handled()).toBe(1);
  });
});

/** One character over OCPP-J's limit of 36 for a message ID. */
const LONG_ID = "x".repeat(37);
// The refusal text. Matches "Message ID "xxx…" is 37 characters; strict mode
// allows at most 36 (OCPP-J 4.1.4)"; rejects any other error.
const LONG_ID_REFUSED = /is 37 characters; strict mode allows at most 36/;

describe("SM-5b: strict mode refuses to send a message ID over 36 characters", () => {
  const opened: { server: OCPPServer; client: OCPPClient }[] = [];
  afterEach(async () => {
    await Promise.all(
      opened.splice(0).map(async ({ server, client }) => {
        await client.close({ force: true }).catch(() => {});
        await server.close({ force: true }).catch(() => {});
      }),
    );
  });

  /** A connected 1.6 client, and the message IDs the server received. */
  async function connect(strictMode: boolean) {
    const received: string[] = [];
    const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
    server.on("client", (c) => {
      c.on("message", ({ message, direction }) => {
        if (direction === "IN") received.push(String(message[1]));
      });
      c.handle("Heartbeat", () => ({ currentTime: new Date().toISOString() }));
    });
    const http = await server.listen(0, "127.0.0.1");
    const client = new OCPPClient({
      identity: "CP1",
      endpoint: `ws://127.0.0.1:${(http.address() as AddressInfo).port}`,
      protocols: ["ocpp1.6"],
      strictMode,
      idGenerator: () => LONG_ID,
      logging: false,
    });
    opened.push({ server, client });
    await client.connect();
    return { client, received };
  }

  it("rejects an idGenerator ID before it is sent", async () => {
    const { client, received } = await connect(true);
    await expect(client.call("Heartbeat", {})).rejects.toThrow(LONG_ID_REFUSED);
    expect(received).toEqual([]);
  });

  it("rejects an idempotencyKey of that length too", async () => {
    const { client } = await connect(true);
    await expect(
      client.call("Heartbeat", {}, { idempotencyKey: LONG_ID }),
    ).rejects.toThrow(LONG_ID_REFUSED);
  });

  it("sends it without strict mode, as before", async () => {
    const { client, received } = await connect(false);
    await expect(client.call("Heartbeat", {})).resolves.toHaveProperty("currentTime");
    expect(received).toEqual([LONG_ID]);
  });
});

/** A value the CALLERROR must never echo back. */
const SECRET = "SECRET-VALUE-7731";
/** How many issues a CALLERROR lists before it counts the rest. */
const LISTED_ISSUES = 10;
/** Extra keys in one Heartbeat: under 30 KB of JSON, one issue each. */
const MANY_ISSUES = 3000;

describe("SM-4: a schema failure lists each problem in the CALLERROR details", () => {
  it("names the path, keyword and message, and leaves the payload out", async () => {
    const { client } = await pair("ocpp1.6", { server: true, client: false }, NOW);
    const err = await client
      .call(unchecked("Heartbeat"), { extra: SECRET })
      .then(() => undefined, (e: Error & { details?: JsonObject }) => e);
    expect(err).toMatchObject({
      rpcErrorCode: "OccurenceConstraintViolation",
      details: {
        errors: [
          {
            path: "/extra",
            keyword: "additionalProperties",
            message: "must NOT have additional properties",
          },
        ],
      },
    });
    expect(JSON.stringify(err?.details)).not.toContain(SECRET);
  });
});

describe("SM-9: a CALLERROR for many schema problems stays small", () => {
  it("lists the first problems, counts the rest and shortens long field names", async () => {
    const { client } = await pair("ocpp1.6", { server: true, client: false }, NOW);
    const params: JsonObject = { ["x".repeat(5000)]: 0 };
    Array.from({ length: MANY_ISSUES }, (_, i) => {
      params[`k${i}`] = 0;
    });
    const err = await client
      .call(unchecked("Heartbeat"), params)
      .then(() => undefined, (e: Error & { details?: JsonObject }) => e);
    expect(err).toMatchObject({ rpcErrorCode: "OccurenceConstraintViolation" });
    const errors = err?.details?.errors;
    expect(Array.isArray(errors) && errors.length).toBe(LISTED_ISSUES);
    expect(err?.details?.more).toBe(MANY_ISSUES + 1 - LISTED_ISSUES);
    // The reply is far smaller than the request (about 30 KB).
    expect(JSON.stringify({ m: err?.message, d: err?.details }).length).toBeLessThan(4096);
  });
});
