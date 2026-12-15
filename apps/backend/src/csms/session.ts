/**
 * The session every connection carries, declared once for the whole app.
 * Middleware, auth and handlers then read and write it typed.
 * @see https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/type-safety#sessions
 */
declare module "ocpp-ws-io" {
  interface OCPPSession {
    tenantId: string;
    role: "charger" | "admin";
    connectedAt: string;
  }
}

export {};
