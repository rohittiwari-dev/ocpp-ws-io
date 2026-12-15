import { timingSafeEqual } from "node:crypto";
import { defineAuth } from "ocpp-ws-io";
import { config } from "../config.js";

const expected = Buffer.from(config.chargerPassword);

/** Constant time, also when the lengths differ: the secret is compared with itself. */
function samePassword(sent: Buffer): boolean {
  const sameLength = sent.length === expected.length;
  return timingSafeEqual(sameLength ? sent : expected, expected) && sameLength;
}

/**
 * Security profile 1: the Basic Auth user name is the identity, and the
 * password is checked here. The session it accepts is typed by OCPPSession.
 * @see https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/security
 * @see https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/middleware#authentication-helpers
 */
export const chargerAuth = defineAuth((ctx) => {
  const { password } = ctx.handshake;
  if (!password || !samePassword(password)) {
    return ctx.reject(401, "Unauthorized");
  }
  ctx.accept({
    session: { role: "charger", connectedAt: new Date().toISOString() },
  });
});
