import type { IncomingMessage } from "node:http";
import { TLSSocket } from "node:tls";
import { isIPAllowed } from "../core/cidr.js";
import { forwardedEntry, getClientIp, proxyHops } from "../core/ws-util.js";
import type { CORSOptions } from "../types/index.js";

/**
 * Validates an incoming WebSocket upgrade request against CORS rules.
 * Runs before routing and authentication.
 */
export function checkCORS(
  request: IncomingMessage,
  options: CORSOptions,
): { allowed: boolean; reason?: string } {
  // 1. IP Check: the forwarded client IP when a proxy is trusted (report M8).
  if (options.allowedIPs && options.allowedIPs.length > 0) {
    const remoteIP = getClientIp(request, options.trustProxy);
    if (!isIPAllowed(remoteIP, options.allowedIPs)) {
      return { allowed: false, reason: "IP address not allowed" };
    }
  }

  // 2. Scheme Check
  if (options.allowedSchemes && options.allowedSchemes.length > 0) {
    let scheme = request.socket instanceof TLSSocket ? "wss" : "ws";

    // Only honor proxy headers when explicitly trusted — X-Forwarded-Proto
    // is client-controlled on direct connections (report H5). Read like
    // X-Forwarded-For, and without case (report L4).
    const fwdProto = forwardedEntry(
      request.headers["x-forwarded-proto"],
      proxyHops(options.trustProxy, request),
    )?.toLowerCase();
    if (fwdProto !== undefined) {
      scheme = fwdProto === "https" || fwdProto === "wss" ? "wss" : "ws";
    }

    if (!options.allowedSchemes.includes(scheme as "ws" | "wss")) {
      return { allowed: false, reason: "Protocol scheme not allowed" };
    }
  }

  // 3. Origin Check
  // Note: if the Origin header is absent, we pass through.
  // Physical charging stations do not send an Origin header, whereas browsers always do.
  if (options.allowedOrigins && options.allowedOrigins.length > 0) {
    const origin = request.headers.origin;
    if (
      typeof origin === "string" &&
      !options.allowedOrigins.includes(origin)
    ) {
      return { allowed: false, reason: "Origin not allowed" };
    }
  }

  return { allowed: true };
}
