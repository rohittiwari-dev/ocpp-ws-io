/**
 * WebSocket utility functions for OCPP handshake handling.
 *
 * Subprotocol parsing follows RFC 6455 Section 4.1 and
 * HTTP token rules from RFC 7230 Section 3.2.6.
 * Close code validation per RFC 6455 Section 7.4.
 */

import { timingSafeEqual } from "node:crypto";
import http from "node:http";
import { isIP } from "node:net";
import type { Duplex } from "node:stream";
import type { TrustProxy } from "../types/server.js";
import { isIPAllowed } from "./cidr.js";

// ─── Subprotocol Parsing ────────────────────────────────────────

/**
 * Determine if a character code is a valid HTTP token character.
 * RFC 7230 Section 3.2.6: tchar = "!" / "#" / "$" / "%" / "&" / "'" /
 * "*" / "+" / "-" / "." / "^" / "_" / "`" / "|" / "~" / DIGIT / ALPHA
 */
function isTChar(c: number): boolean {
  // ALPHA (A-Z, a-z)
  if ((c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a)) return true;
  // DIGIT (0-9)
  if (c >= 0x30 && c <= 0x39) return true;
  // Special tchar symbols
  switch (c) {
    case 0x21: // !
    case 0x23: // #
    case 0x24: // $
    case 0x25: // %
    case 0x26: // &
    case 0x27: // '
    case 0x2a: // *
    case 0x2b: // +
    case 0x2d: // -
    case 0x2e: // .
    case 0x5e: // ^
    case 0x5f: // _
    case 0x60: // `
    case 0x7c: // |
    case 0x7e: // ~
      return true;
  }
  return false;
}

/**
 * Parse the `Sec-WebSocket-Protocol` header into a Set of protocol names.
 *
 * Implements RFC 6455 Section 4.2.1 grammar for the header value:
 *   protocol-list = 1#token
 *   (see RFC 7230 Section 7 for the #rule list extension)
 *
 * Whitespace (SP/HTAB) is allowed around commas as per HTTP list rules.
 * Duplicate protocol names and invalid token characters cause a SyntaxError.
 */
export function parseSubprotocols(header: string): Set<string> {
  if (header.length === 0) {
    throw new SyntaxError("Unexpected end of input");
  }

  const protocols = new Set<string>();
  let cursor = 0;

  while (cursor < header.length) {
    // Skip leading whitespace before token
    while (
      cursor < header.length &&
      (header.charCodeAt(cursor) === 0x20 || header.charCodeAt(cursor) === 0x09)
    ) {
      cursor++;
    }

    // Expect at least one token character
    const tokenStart = cursor;
    while (cursor < header.length && isTChar(header.charCodeAt(cursor))) {
      cursor++;
    }

    if (cursor === tokenStart) {
      throw new SyntaxError(`Unexpected character at index ${cursor}`);
    }

    const token = header.substring(tokenStart, cursor);

    if (protocols.has(token)) {
      throw new SyntaxError(`The "${token}" subprotocol is duplicated`);
    }
    protocols.add(token);

    // Skip trailing whitespace after token
    while (
      cursor < header.length &&
      (header.charCodeAt(cursor) === 0x20 || header.charCodeAt(cursor) === 0x09)
    ) {
      cursor++;
    }

    // Expect end of string or comma separator
    if (cursor >= header.length) break;

    if (header.charCodeAt(cursor) !== 0x2c /* , */) {
      throw new SyntaxError(`Unexpected character at index ${cursor}`);
    }
    cursor++; // consume comma

    // After a comma, there must be another token — trailing comma is invalid
    // (We'll check at the start of the next iteration)
    // Peek ahead: if only whitespace remains, it's a trailing comma
    let peek = cursor;
    while (
      peek < header.length &&
      (header.charCodeAt(peek) === 0x20 || header.charCodeAt(peek) === 0x09)
    ) {
      peek++;
    }
    if (peek >= header.length || !isTChar(header.charCodeAt(peek))) {
      throw new SyntaxError("Unexpected end of input");
    }
  }

  // Ensure we actually got at least one protocol
  if (protocols.size === 0) {
    throw new SyntaxError("Unexpected end of input");
  }

  return protocols;
}

// ─── Close Code Validation ──────────────────────────────────────

/**
 * Reserved close codes that MUST NOT be set in a Close frame.
 * Per RFC 6455 Section 7.4.1.
 */
const RESERVED_CLOSE_CODES = new Set([1004, 1005, 1006]);

/**
 * Check if a WebSocket close status code is valid for use in a Close frame.
 *
 * Per RFC 6455 Section 7.4:
 * - 1000–1014 are valid (except 1004, 1005, 1006 which are reserved)
 * - 3000–4999 are available for application/library/framework use
 */
export function isValidStatusCode(code: number): boolean {
  if (code >= 1000 && code <= 1014 && !RESERVED_CLOSE_CODES.has(code)) {
    return true;
  }
  if (code >= 3000 && code <= 4999) {
    return true;
  }
  return false;
}

/** RFC 6455 close codes for a frame refused by `ws`. */
const CLOSE_NO_CLOSE_FRAME = 1006;
const CLOSE_PROTOCOL_ERROR = 1002;
const CLOSE_INVALID_PAYLOAD = 1007;
const CLOSE_POLICY_VIOLATION = 1008;
const CLOSE_MESSAGE_TOO_BIG = 1009;

/** The close code `ws` sends when it refuses a frame, by its error code. */
const REFUSED_FRAME_CLOSE_CODES: Readonly<Record<string, number>> = {
  WS_ERR_EXPECTED_FIN: CLOSE_PROTOCOL_ERROR,
  WS_ERR_EXPECTED_MASK: CLOSE_PROTOCOL_ERROR,
  WS_ERR_INVALID_CLOSE_CODE: CLOSE_PROTOCOL_ERROR,
  WS_ERR_INVALID_CONTROL_PAYLOAD_LENGTH: CLOSE_PROTOCOL_ERROR,
  WS_ERR_INVALID_OPCODE: CLOSE_PROTOCOL_ERROR,
  WS_ERR_UNEXPECTED_MASK: CLOSE_PROTOCOL_ERROR,
  WS_ERR_UNEXPECTED_RSV_1: CLOSE_PROTOCOL_ERROR,
  WS_ERR_UNEXPECTED_RSV_2_3: CLOSE_PROTOCOL_ERROR,
  WS_ERR_INVALID_UTF8: CLOSE_INVALID_PAYLOAD,
  WS_ERR_TOO_MANY_BUFFERED_PARTS: CLOSE_POLICY_VIOLATION,
  WS_ERR_UNSUPPORTED_DATA_PAYLOAD_LENGTH: CLOSE_MESSAGE_TOO_BIG,
  WS_ERR_UNSUPPORTED_MESSAGE_LENGTH: CLOSE_MESSAGE_TOO_BIG,
};

/** The close code `ws` sent for a frame it refused, read from its error. */
export function refusedFrameCloseCode(
  err: Error & { code?: string | undefined },
): number | undefined {
  return err.code === undefined
    ? undefined
    : REFUSED_FRAME_CLOSE_CODES[err.code];
}

/**
 * The close code to report for a socket. After refusing a frame, `ws` sends
 * its close code and stops reading, so it never sees the peer's reply and
 * reports 1006: a frame refused as too big read as an abnormal drop
 * (testing-3-2 N4). The code it sent is the one to report.
 */
export function reportedCloseCode(
  code: number,
  refused: number | undefined,
): number {
  return code === CLOSE_NO_CLOSE_FRAME && refused !== undefined
    ? refused
    : code;
}

// ─── Basic Auth Parsing ─────────────────────────────────────────

/**
 * Strict base64 pattern for the Authorization header value.
 * Matches: `Basic <base64-encoded-credentials>`
 * Case-insensitive match on "Basic" per RFC 7617.
 */
const BASIC_AUTH_RE = /^ *[Bb][Aa][Ss][Ii][Cc] +([A-Za-z0-9._~+/-]+=*) *$/;

/**
 * Parse a Basic Authorization header, extracting the password as a raw Buffer.
 *
 * This is a **non-standard** parser designed for OCPP:
 * - Supports colons in the username (which RFC 7617 normally disallows).
 *   OCPP guarantees the username equals the Charge Point identity, so we
 *   use `identity` as a prefix to locate the `:` separator.
 * - Returns the password as a `Buffer` to support binary keys, as
 *   recommended by the OCPP security whitepaper.
 *
 * @param authHeader - The raw `Authorization` header value (e.g. `"Basic dXNlcjpwYXNz"`)
 * @param identity   - The expected username (Charge Point identity from the URL path)
 * @returns The password as a `Buffer`, or `undefined` if parsing fails or identity doesn't match
 */
export function parseBasicAuth(
  authHeader: string,
  identity: string,
): Buffer | undefined {
  if (!authHeader) return undefined;

  const match = BASIC_AUTH_RE.exec(authHeader);
  if (!match?.[1]) return undefined;

  try {
    const decoded = Buffer.from(match[1], "base64");
    const prefix = Buffer.from(`${identity}:`);

    // Identity-prefix matching: the decoded buffer must start with `identity:`
    // (constant-time to avoid a timing oracle on the identity).
    if (
      decoded.length > prefix.length &&
      timingSafeEqual(decoded.subarray(0, prefix.length), prefix)
    ) {
      return decoded.subarray(prefix.length);
    }

    // Fallback: standard first-colon split (for non-OCPP or mismatched identity)
    const colonIdx = decoded.indexOf(0x3a); // ':'
    if (colonIdx !== -1) {
      const user = decoded.subarray(0, colonIdx);
      const expected = Buffer.from(identity);
      if (user.length === expected.length && timingSafeEqual(user, expected)) {
        return decoded.subarray(colonIdx + 1);
      }
    }
  } catch {
    // Malformed base64 — treat as no password
  }

  return undefined;
}

// ─── Handshake Abort ────────────────────────────────────────────

/**
 * Reject a WebSocket upgrade by sending an HTTP error response
 * to the raw socket and closing the connection.
 */
export function abortHandshake(
  socket: Duplex,
  statusCode: number,
  reason?: string,
  extraHeaders?: Record<string, string>,
): void {
  if (!socket.writable) return;

  const statusText = http.STATUS_CODES[statusCode] ?? "Unknown";
  const body = reason ?? statusText;
  const bodyBytes = Buffer.byteLength(body, "utf8");

  const allHeaders: Record<string, string | number> = {
    Connection: "close",
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Length": bodyBytes,
    ...extraHeaders,
  };

  const headerBlock = Object.entries(allHeaders)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\r\n");

  // Destroy once the response has flushed. `socket.end()` alone only sends FIN
  // and waits for the peer to close its side — a peer that ignores it, or a
  // half-open connection through a dead middlebox, pins the fd forever. At
  // rejection volume that is a file-descriptor leak. The timer covers a write
  // that never drains because the peer's receive window is full.
  const forceDestroy = setTimeout(() => {
    if (!socket.destroyed) socket.destroy();
  }, 5000);
  forceDestroy.unref?.();

  const finish = () => {
    clearTimeout(forceDestroy);
    if (!socket.destroyed) socket.destroy();
  };
  socket.once("finish", finish);
  // A rejected socket may already be gone; without a listener the resulting
  // 'error' event is an uncaught exception.
  socket.on("error", finish);

  socket.end(
    `HTTP/1.1 ${statusCode} ${statusText}\r\n${headerBlock}\r\n\r\n${body}`,
  );
}

/** The fields of a request that the proxy settings read. */
interface ForwardedRequest {
  headers: Record<string, string | string[] | undefined>;
  socket: { remoteAddress?: string | undefined };
}

/**
 * How many proxies in front of the server to trust for this request: `true`
 * is one, a number is that many, `false` or unset is none. With a list of
 * proxy addresses, the hops from the socket's peer back through
 * `X-Forwarded-For` while each address is in the list, so the next one is
 * the client (as Express reads it).
 */
export function proxyHops(
  trustProxy: TrustProxy | undefined,
  req: ForwardedRequest,
): number {
  if (trustProxy === true) return 1;
  if (typeof trustProxy === "number") return trustProxy;
  if (trustProxy === false || trustProxy === undefined) return 0;
  const entries = forwardedEntries(req.headers["x-forwarded-for"]);
  let hops = 0;
  let address = req.socket.remoteAddress;
  while (
    hops < entries.length &&
    address !== undefined &&
    isIPAllowed(address, trustProxy)
  ) {
    hops++;
    address = entries[entries.length - hops];
  }
  return hops;
}

/** Whether `trustProxy` trusts any proxy at all. */
export function trustsAnyProxy(trustProxy: TrustProxy | undefined): boolean {
  if (typeof trustProxy === "object") return trustProxy.length > 0;
  if (typeof trustProxy === "number") return trustProxy > 0;
  return trustProxy === true;
}

/** An IP address, or one with a prefix length that fits it: a CIDR range. */
function isAddressOrRange(entry: string): boolean {
  const [address = "", prefix, extra] = entry.split("/");
  const version = isIP(address);
  if (version === 0 || extra !== undefined) return false;
  if (prefix === undefined) return true;
  return (
    /^\d{1,3}$/.test(prefix) && Number(prefix) <= (version === 4 ? 32 : 128)
  );
}

/**
 * Refuse a `trustProxy` that is not `true`, `false`, a whole number of
 * hops, or a list of IP addresses and CIDR ranges.
 */
export function assertTrustProxy(
  name: string,
  trustProxy: TrustProxy | undefined,
): void {
  if (typeof trustProxy === "object") {
    const bad = trustProxy.find((entry) => !isAddressOrRange(entry));
    if (bad !== undefined) {
      throw new Error(
        `${name} lists "${bad}", which is not an IP address or a CIDR range`,
      );
    }
    return;
  }
  if (
    typeof trustProxy === "number" &&
    !(Number.isInteger(trustProxy) && trustProxy >= 0)
  ) {
    throw new Error(
      `${name} must be true, false, a whole number of proxies or a list of their addresses, got ${trustProxy}`,
    );
  }
}

/**
 * The value of a forwarding header that the trusted proxies wrote.
 *
 * Each proxy appends what it saw, so the entries a client wrote are on the
 * left and the trusted ones on the right: with `hops` proxies, the entry
 * `hops` in from the right is the one the outermost proxy added. A shorter
 * list gives its left-most entry. `undefined` when no proxy is trusted or the
 * header has no entries.
 */
export function forwardedEntry(
  header: string | string[] | undefined,
  hops: number,
): string | undefined {
  if (hops === 0 || header === undefined) return undefined;
  const entries = forwardedEntries(header);
  return entries[Math.max(0, entries.length - hops)];
}

/** A forwarding header's entries, left to right. */
function forwardedEntries(header: string | string[] | undefined): string[] {
  if (header === undefined) return [];
  return (Array.isArray(header) ? header.join(",") : header)
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

/**
 * The client's IP for rate limiting, allowlists and security events.
 *
 * `req.socket.remoteAddress` is the *proxy's* address behind a load balancer,
 * so per-IP connection limits collapse into a single bucket for the whole fleet
 * and IP allowlists match the proxy rather than the charger. `X-Forwarded-For`
 * carries the real client, but a client can write any entries into it, so it
 * is read only when a proxy is trusted, and from the right (report X1).
 */
export function getClientIp(
  req: ForwardedRequest,
  trustProxy: TrustProxy | undefined,
): string {
  const direct = req.socket.remoteAddress ?? "unknown";
  return (
    forwardedEntry(
      req.headers["x-forwarded-for"],
      proxyHops(trustProxy, req),
    ) ?? direct
  );
}

/** True for a WebSocket message with no content, in any shape `ws` delivers. */
export function isEmptyFrame(
  data: Buffer | ArrayBuffer | Buffer[] | string,
): boolean {
  if (typeof data === "string") return data.length === 0;
  if (Array.isArray(data)) return data.every((chunk) => chunk.length === 0);
  return data.byteLength === 0;
}
