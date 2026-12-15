import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { OCPPClient } from "../src/client/client.js";
import { OCPPServer } from "../src/server/server.js";
import { SecurityProfile } from "../src/types/protocol.js";
import type { ServerOptions } from "../src/types/server.js";

/**
 * A CA, a server certificate for localhost, client certificates and a CRL,
 * made with the openssl CLI when the tests run (no keys are committed).
 */
let dir = "";
const pem = (name: string) => readFileSync(join(dir, name), "utf8");

function openssl(...args: string[]): void {
  execFileSync("openssl", args, { cwd: dir, stdio: "pipe" });
}

/** A key and a certificate signed by the CA, with an optional SAN. */
function issue(name: string, cn: string, san?: string): void {
  openssl(
    "req", "-new", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
    "-nodes", "-keyout", `${name}.key`, "-out", `${name}.csr`, "-subj", `/CN=${cn}`,
  );
  const ext = san ? ["-extfile", `${name}.ext`] : [];
  if (san) writeFileSync(join(dir, `${name}.ext`), `subjectAltName=${san}\n`);
  openssl(
    "x509", "-req", "-in", `${name}.csr`, "-CA", "ca.crt", "-CAkey", "ca.key",
    "-CAcreateserial", "-days", "2", "-out", `${name}.crt`, ...ext,
  );
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "ocpp-mtls-"));
  openssl(
    "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
    "-nodes", "-keyout", "ca.key", "-out", "ca.crt", "-subj", "/CN=Test CA",
    "-days", "2", "-addext", "basicConstraints=critical,CA:TRUE",
    "-addext", "keyUsage=critical,keyCertSign,cRLSign",
  );
  issue("server", "localhost", "DNS:localhost,IP:127.0.0.1");
  issue("cp1", "CP-1");
  issue("cp2san", "Vendor Unit", "DNS:CP-2");
  issue("revoked", "CP-3");
  writeFileSync(join(dir, "index.txt"), "");
  writeFileSync(join(dir, "crlnumber"), "01\n");
  writeFileSync(
    join(dir, "ca.cnf"),
    "[ca]\ndefault_ca=d\n[d]\ndatabase=index.txt\ncrlnumber=crlnumber\ndefault_md=sha256\ndefault_crl_days=2\n",
  );
  openssl("ca", "-config", "ca.cnf", "-keyfile", "ca.key", "-cert", "ca.crt", "-revoke", "revoked.crt");
  openssl("ca", "-config", "ca.cnf", "-keyfile", "ca.key", "-cert", "ca.crt", "-gencrl", "-out", "ca.crl");
}, 30_000);

afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

const servers: OCPPServer[] = [];
const clients: OCPPClient[] = [];

afterEach(async () => {
  await Promise.all(
    clients.splice(0).map((c) => c.close({ force: true }).catch(() => {})),
  );
  await Promise.all(
    servers.splice(0).map((s) => s.close({ force: true }).catch(() => {})),
  );
});

async function profile3(options: Partial<ServerOptions> = {}, crl = false) {
  const server = new OCPPServer({
    protocols: ["ocpp1.6"],
    logging: false,
    securityProfile: SecurityProfile.TLS_CLIENT_CERT,
    ...options,
    tls: {
      cert: pem("server.crt"),
      key: pem("server.key"),
      ca: pem("ca.crt"),
      ...(crl ? { crl: pem("ca.crl") } : {}),
    },
  });
  server.auth((ctx) => ctx.accept());
  const failures: string[] = [];
  server.on("securityEvent", (event) => {
    if (event.type === "AUTH_FAILED") failures.push(String(event.details?.message));
  });
  servers.push(server);
  const port = ((await server.listen(0)).address() as AddressInfo).port;
  return { port, failures };
}

function connect(port: number, identity: string, cert: string) {
  const client = new OCPPClient({
    endpoint: `wss://localhost:${port}`,
    identity,
    protocols: ["ocpp1.6"],
    securityProfile: SecurityProfile.TLS_CLIENT_CERT,
    reconnect: false,
    logging: false,
    tls: { cert: pem(`${cert}.crt`), key: pem(`${cert}.key`), ca: pem("ca.crt") },
  });
  client.on("error", () => {});
  clients.push(client);
  return client.connect();
}

describe("verifyClientCertIdentity (F10)", () => {
  test("a certificate whose CN is the identity is accepted", async () => {
    const { port } = await profile3({ verifyClientCertIdentity: true });
    await connect(port, "CP-1", "cp1");
  });

  test("a certificate for another charger is refused with 401", async () => {
    const { port, failures } = await profile3({ verifyClientCertIdentity: true });
    await expect(connect(port, "CP-2", "cp1")).rejects.toThrow(/401/);
    expect(failures).toEqual(["Certificate does not name this charging station"]);
  });

  test("a DNS subjectAltName naming the identity is accepted", async () => {
    const { port } = await profile3({ verifyClientCertIdentity: true });
    await connect(port, "CP-2", "cp2san");
  });

  test("off by default: the auth callback decides", async () => {
    const { port } = await profile3();
    await connect(port, "CP-2", "cp1");
  });

  test("without a client certificate the connection is refused", async () => {
    const server = new OCPPServer({
      protocols: ["ocpp1.6"],
      logging: false,
      verifyClientCertIdentity: true,
    });
    servers.push(server);
    const port = ((await server.listen(0)).address() as AddressInfo).port;
    const client = new OCPPClient({
      endpoint: `ws://localhost:${port}`,
      identity: "CP-1",
      protocols: ["ocpp1.6"],
      reconnect: false,
      logging: false,
    });
    client.on("error", () => {});
    clients.push(client);
    await expect(client.connect()).rejects.toThrow(/401/);
  });
});

describe("tls.crl (F10)", () => {
  test("a revoked client certificate fails the TLS handshake", async () => {
    const { port } = await profile3({}, true);
    await expect(connect(port, "CP-3", "revoked")).rejects.toThrow();
  });

  test("a certificate the CRL does not list still connects", async () => {
    const { port } = await profile3({}, true);
    await connect(port, "CP-1", "cp1");
  });
});
