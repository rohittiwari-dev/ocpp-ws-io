import type { IncomingMessage } from "node:http";
import { describe, expect, test } from "vitest";
import { assertTrustProxy, getClientIp } from "../src/core/ws-util.js";
import { checkCORS } from "../src/server/cors.js";

function request(
  remote: string,
  xff?: string,
  proto?: string,
): IncomingMessage {
  const headers: Record<string, string> = {};
  if (xff !== undefined) headers["x-forwarded-for"] = xff;
  if (proto !== undefined) headers["x-forwarded-proto"] = proto;
  return { headers, socket: { remoteAddress: remote } } as never;
}

const internal = ["10.0.0.0/8", "fd00::/8"];

describe("trustProxy as a list of proxy addresses (F6)", () => {
  test("the client is the nearest address that is not a trusted proxy", () => {
    // Two internal hops this time: the ingress and a sidecar.
    expect(
      getClientIp(request("10.0.0.5", "1.2.3.4, 203.0.113.7, 10.1.1.1"), internal),
    ).toBe("203.0.113.7");
    // One internal hop: the same setting still finds the client.
    expect(getClientIp(request("10.0.0.5", "203.0.113.7"), internal)).toBe(
      "203.0.113.7",
    );
    // IPv4-mapped and IPv6 peers match their ranges.
    expect(getClientIp(request("::ffff:10.0.0.5", "203.0.113.7"), internal)).toBe(
      "203.0.113.7",
    );
    expect(getClientIp(request("fd00::1", "2001:db8::9"), internal)).toBe(
      "2001:db8::9",
    );
  });

  test("a peer outside the list is the client, whatever its header says", () => {
    expect(getClientIp(request("198.51.100.1", "1.2.3.4"), internal)).toBe(
      "198.51.100.1",
    );
  });

  test("X-Forwarded-Proto is read at the same hop", () => {
    const options = { allowedSchemes: ["wss" as const], trustProxy: internal };
    expect(
      checkCORS(request("10.0.0.5", "203.0.113.7", "https"), options).allowed,
    ).toBe(true);
    // The client wrote https; the trusted proxy appended http.
    expect(
      checkCORS(request("10.0.0.5", "203.0.113.7", "https, http"), options)
        .allowed,
    ).toBe(false);
    // From outside the list, the header is not read at all.
    expect(
      checkCORS(request("198.51.100.1", undefined, "https"), options).allowed,
    ).toBe(false);
  });

  test("every entry must be an IP address or a CIDR range", () => {
    expect(() =>
      assertTrustProxy("trustProxy", ["10.0.0.0/8", "::1", "2001:db8::/32"]),
    ).not.toThrow();
    expect(() => assertTrustProxy("trustProxy", ["proxy.local"])).toThrow(
      /proxy\.local/,
    );
    expect(() => assertTrustProxy("trustProxy", ["10.0.0.0/33"])).toThrow(
      /10\.0\.0\.0\/33/,
    );
  });
});
