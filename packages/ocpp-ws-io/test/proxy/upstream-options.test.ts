import { createHash, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { OCPPClient } from "../../src/client/client.js";
import { SecurityProfile, type TLSOptions } from "../../src/index.js";
import { OcppWsIoAdapter } from "../../src/proxy/adapters/ocpp-ws-io.adapter.js";
import { presets } from "../../src/proxy/presets/index.js";
import {
  OCPPProtocolProxy,
  type OCPPProtocolProxyOptions,
} from "../../src/proxy/proxy.js";
import { OCPPServer } from "../../src/server/server.js";

const IDENTITY = "CP-1";
const PASSWORD = "the-password-the-csms-gave-CP-1";
const HEARTBEAT_INTERVAL_S = 300;
const UNAUTHORIZED = 401;
const TRY_AGAIN_LATER = 1013;
/** How the proxy closes a charger it cannot connect upstream. */
const CSMS_LOST = { code: TRY_AGAIN_LATER, reason: "CSMS connection lost" };
const WAIT_MS = 3000;
/** Time for a cancelled connect to settle, before checking nothing was reported. */
const SETTLE_MS = 100;

const sha256 = (value: Buffer) => createHash("sha256").update(value).digest();

/** Self-signed certificates for localhost, used only by tests. */
const fixture = (name: string) =>
  readFileSync(join(__dirname, "..", "fixtures", "tls", name));
const CSMS_CERT = { cert: fixture("ecdsa.crt"), key: fixture("ecdsa.key") };
const PROXY_CERT = { cert: fixture("rsa.crt"), key: fixture("rsa.key") };

interface CsmsOptions {
  /** The CSMS's handshakes wait for it. */
  gate?: Promise<void>;
  /** Profile 1 by default. */
  securityProfile?: SecurityProfile;
  /** The CSMS serves `wss://` with these. */
  tls?: TLSOptions;
}

/**
 * N5: the proxy connected to the CSMS with no credentials, so a CSMS under
 * security profile 1, 2 or 3 could not be reached through it. Under profiles
 * 1 and 2 the CSMS checks Basic Auth, with the charger's identity as the
 * username and the password it set for that charger.
 */
describe("N5: the proxy's connection to the CSMS takes credentials", () => {
  const closers: Array<() => Promise<unknown>> = [];

  afterEach(async () => {
    await Promise.allSettled(closers.splice(0).reverse().map((close) => close()));
  });

  /** A 2.1 CSMS that knows CP-1's password. */
  async function startCsms({
    gate,
    securityProfile = SecurityProfile.BASIC_AUTH,
    tls,
  }: CsmsOptions): Promise<string> {
    const csms = new OCPPServer({
      protocols: ["ocpp2.1"],
      securityProfile,
      logging: false,
      ...(tls ? { tls } : {}),
    });
    closers.push(() => csms.close({ force: true }));
    csms.auth(async (ctx) => {
      await gate;
      // Under profile 3, TLS has already checked the client certificate.
      if (securityProfile === SecurityProfile.TLS_CLIENT_CERT) {
        return ctx.accept();
      }
      const given = ctx.handshake.password;
      if (
        ctx.handshake.identity !== IDENTITY ||
        !given ||
        !timingSafeEqual(sha256(given), sha256(Buffer.from(PASSWORD)))
      ) {
        return ctx.reject(UNAUTHORIZED, "Invalid credentials");
      }
      ctx.accept();
    });
    csms.on("client", (client) => {
      client.handle("BootNotification", () => ({
        currentTime: new Date().toISOString(),
        interval: HEARTBEAT_INTERVAL_S,
        status: "Accepted",
      }));
    });
    const port = ((await csms.listen(0)).address() as AddressInfo).port;
    return `${tls ? "wss" : "ws"}://localhost:${port}`;
  }

  async function startProxy(
    upstream: OCPPProtocolProxyOptions["upstream"],
    {
      chargers = new OCPPServer({ protocols: ["ocpp1.6"], logging: false }),
      ...csms
    }: CsmsOptions & { chargers?: OCPPServer } = {},
  ) {
    const proxy = new OCPPProtocolProxy({
      upstreamEndpoint: await startCsms(csms),
      upstreamProtocol: "ocpp2.1",
      upstream,
    });
    closers.push(() => proxy.close());
    proxy.translate({ ...presets.ocpp16_to_ocpp21 });
    const adapter = new OcppWsIoAdapter({ port: 0, server: chargers });
    await proxy.listenOnAdapter(adapter);
    const port = (adapter.httpServer?.address() as AddressInfo).port;
    return { proxy, port };
  }

  function charger(port: number, password?: string): OCPPClient<"ocpp1.6"> {
    const client = new OCPPClient({
      identity: IDENTITY,
      endpoint: `ws://localhost:${port}`,
      protocols: ["ocpp1.6"],
      reconnect: false,
      logging: false,
      ...(password
        ? { securityProfile: SecurityProfile.BASIC_AUTH, password }
        : {}),
    });
    client.on("error", () => {});
    closers.push(() => client.close({ force: true }));
    return client;
  }

  const boot = (client: OCPPClient<"ocpp1.6">) =>
    client.call("BootNotification", {
      chargePointVendor: "Vendor",
      chargePointModel: "Model",
    });

  async function closeOf(client: OCPPClient<"ocpp1.6">) {
    return new Promise<{ code: number; reason: string }>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("not closed")), WAIT_MS);
      client.once("close", (info) => {
        clearTimeout(timer);
        resolve(info);
      });
    });
  }

  test("passes the charger's own password on", async () => {
    const chargers = new OCPPServer({
      protocols: ["ocpp1.6"],
      securityProfile: SecurityProfile.BASIC_AUTH,
      logging: false,
    });
    // The CSMS checks the password; the proxy passes it on.
    chargers.auth((ctx) => ctx.accept());
    const { port } = await startProxy(({ password }) => ({
      securityProfile: SecurityProfile.BASIC_AUTH,
      password,
      logging: false,
    }), { chargers });
    const cp = charger(port, PASSWORD);
    await cp.connect();
    expect((await boot(cp)).status).toBe("Accepted");
  });

  test("looks the password up by the charger's identity", async () => {
    const passwords = new Map([[IDENTITY, PASSWORD]]);
    const { port } = await startProxy(({ identity }) => ({
      securityProfile: SecurityProfile.BASIC_AUTH,
      password: passwords.get(identity),
      logging: false,
    }));
    const cp = charger(port);
    await cp.connect();
    expect((await boot(cp)).status).toBe("Accepted");
  });

  test("a refused connection emits upstreamError and closes the charger with 1013", async () => {
    const wrong = "not-the-password";
    const { proxy, port } = await startProxy({
      securityProfile: SecurityProfile.BASIC_AUTH,
      password: wrong,
      logging: false,
    });
    const errors: Array<[Error, string]> = [];
    proxy.on("upstreamError", (err: Error, identity: string) => {
      errors.push([err, identity]);
    });
    const cp = charger(port);
    const closed = closeOf(cp);
    await cp.connect();
    expect(await closed).toEqual(CSMS_LOST);
    expect(errors).toHaveLength(1);
    const [err, identity] = errors[0] ?? [new Error("none"), ""];
    expect(identity).toBe(IDENTITY);
    expect(err.message).toContain(String(UNAUTHORIZED));
    expect(err.message).not.toContain(wrong);
  });

  test("options that throw emit upstreamError, and the charger is closed with 1013", async () => {
    const { proxy, port } = await startProxy(({ identity }) => {
      throw new Error(`No credentials for ${identity}`);
    });
    const errors: Error[] = [];
    const connections: string[] = [];
    proxy.on("upstreamError", (err: Error) => errors.push(err));
    proxy.on("connection", (identity: string) => connections.push(identity));
    const cp = charger(port);
    const closed = closeOf(cp);
    await cp.connect();
    expect(await closed).toEqual(CSMS_LOST);
    expect(errors.map((e) => e.message)).toEqual([
      `No credentials for ${IDENTITY}`,
    ]);
    expect(connections).toEqual([]);
  });

  test("options the client refuses emit upstreamError, and the charger is closed with 1013", async () => {
    // The charger sends no password, so there is none to pass on.
    const { proxy, port } = await startProxy(({ password }) => ({
      securityProfile: SecurityProfile.BASIC_AUTH,
      password,
      logging: false,
    }));
    const errors: Error[] = [];
    proxy.on("upstreamError", (err: Error) => errors.push(err));
    const cp = charger(port);
    const closed = closeOf(cp);
    await cp.connect();
    expect(await closed).toEqual(CSMS_LOST);
    expect(errors.map((e) => e.message)).toEqual([
      "securityProfile 1 requires a password",
    ]);
  });

  test("a charger that leaves while the proxy connects is not an upstreamError", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { proxy, port } = await startProxy(
      {
        securityProfile: SecurityProfile.BASIC_AUTH,
        password: PASSWORD,
        logging: false,
      },
      { gate },
    );
    const errors: Error[] = [];
    proxy.on("upstreamError", (err: Error) => errors.push(err));
    const left = new Promise<void>((resolve) => {
      proxy.once("disconnect", () => resolve());
    });
    const cp = charger(port);
    await cp.connect();
    await cp.close();
    await left;
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    release();
    expect(errors).toEqual([]);
  });

  test("profile 2: connects to a wss:// CSMS it trusts, with the password", async () => {
    const { port } = await startProxy(
      {
        securityProfile: SecurityProfile.TLS_BASIC_AUTH,
        password: PASSWORD,
        tls: { ca: CSMS_CERT.cert },
        logging: false,
      },
      { securityProfile: SecurityProfile.TLS_BASIC_AUTH, tls: CSMS_CERT },
    );
    const cp = charger(port);
    await cp.connect();
    expect((await boot(cp)).status).toBe("Accepted");
  });

  test("profile 2: a CSMS certificate the proxy does not trust is an upstreamError", async () => {
    // No `ca`: the self-signed certificate fails Node's default checks.
    const { proxy, port } = await startProxy(
      {
        securityProfile: SecurityProfile.TLS_BASIC_AUTH,
        password: PASSWORD,
        logging: false,
      },
      { securityProfile: SecurityProfile.TLS_BASIC_AUTH, tls: CSMS_CERT },
    );
    const errors: Error[] = [];
    proxy.on("upstreamError", (err: Error) => errors.push(err));
    const cp = charger(port);
    const closed = closeOf(cp);
    await cp.connect();
    expect(await closed).toEqual(CSMS_LOST);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ code: "DEPTH_ZERO_SELF_SIGNED_CERT" });
    expect(errors[0]?.message).not.toContain(PASSWORD);
  });

  test("profile 3: connects with the client certificate", async () => {
    const { port } = await startProxy(
      {
        securityProfile: SecurityProfile.TLS_CLIENT_CERT,
        tls: { ...PROXY_CERT, ca: CSMS_CERT.cert },
        logging: false,
      },
      {
        securityProfile: SecurityProfile.TLS_CLIENT_CERT,
        tls: { ...CSMS_CERT, ca: PROXY_CERT.cert },
      },
    );
    const cp = charger(port);
    await cp.connect();
    expect((await boot(cp)).status).toBe("Accepted");
  });
});
