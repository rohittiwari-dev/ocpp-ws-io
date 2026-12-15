import {
  createLoggingMiddleware,
  defineMiddleware,
  defineRpcMiddleware,
  type LoggerLike,
} from "ocpp-ws-io";

/**
 * Connection middleware: runs on the HTTP upgrade, before auth. What it
 * passes to next() lands in the session.
 * @see https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/middleware#connection-middleware-server-setup
 */
export const tenantFromQuery = defineMiddleware(async (ctx) => {
  const tenantId = ctx.handshake.query.get("tenant") ?? "default";
  await ctx.next({ tenantId });
});

/**
 * RPC middleware: runs around every call on a connection, both ways.
 * @see https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/middleware#creating-custom-middleware
 */
export const slowCallWarning = defineRpcMiddleware(async (ctx, next) => {
  const started = Date.now();
  const result = await next();
  const ms = Date.now() - started;
  if (ms > 2_000)
    console.warn(`[slow] ${ctx.type} ${ctx.method} took ${ms} ms`);
  return result;
});

/** The library's logging middleware, for a connection's own log lines. */
export function exchangeLog(logger: LoggerLike, identity: string) {
  return createLoggingMiddleware(logger, identity, { exchangeLog: true });
}
