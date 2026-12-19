import type { Server as HttpServer, IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import type { MiddlewareHandler } from "hono";
import type { OCPPServer } from "../../server/server.js";
import type { CloseOptions } from "../../types/index.js";
import type { AnyOCPPProtocol } from "../../types/protocol.js";
import { BaseOcppContext } from "../base/context.js";
import { shouldHandleUpgrade } from "../base/utils.js";
import type { AttachOcppHonoOptions, OcppHonoContext } from "./types.js";

class DefaultOcppHonoContext<P extends AnyOCPPProtocol>
  extends BaseOcppContext<P>
  implements OcppHonoContext<P> {}

export function createOcppHonoContext<
  P extends AnyOCPPProtocol = AnyOCPPProtocol,
>(server: OCPPServer<P>): OcppHonoContext<P> {
  return new DefaultOcppHonoContext(server);
}

/**
 * Hono Middleware that injects `c.get('ocpp')` into the context.
 */
export function ocppMiddleware<P extends AnyOCPPProtocol = AnyOCPPProtocol>(
  server: OCPPServer<P>,
): MiddlewareHandler;
// `c.get("ocpp")` is declared for every protocol, so the implementation
// takes the default types; the overload above keeps the caller's protocols.
export function ocppMiddleware(server: OCPPServer): MiddlewareHandler {
  const context = createOcppHonoContext(server);

  return async (c, next) => {
    c.set("ocpp", context);
    await next();
  };
}

export interface OcppHonoNodeBinding<
  P extends AnyOCPPProtocol = AnyOCPPProtocol,
> {
  server: OCPPServer<P>;
  httpServer: HttpServer;
  context: OcppHonoContext<P>;
  dispose: () => void;
  close: (closeOptions?: CloseOptions) => Promise<void>;
}

/**
 * Wrapper for `@hono/node-server` or raw Node.js `http.Server` to automatically handle upgrade events.
 */
export function attachOcppHonoNode<P extends AnyOCPPProtocol = AnyOCPPProtocol>(
  httpServer: HttpServer,
  server: OCPPServer<P>,
  options: Omit<AttachOcppHonoOptions, "ocppServer"> = {},
): OcppHonoNodeBinding<P> {
  const context = createOcppHonoContext(server);
  let disposed = false;

  const upgradeHandler = (
    req: IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ) => {
    if (!shouldHandleUpgrade(req, options)) {
      // Node only closes an unhandled upgrade when NO 'upgrade' listener
      // exists — once one is registered it assumes a listener took ownership.
      // Returning here therefore left the socket open forever whenever this
      // was the only listener, leaking one fd per filtered-out upgrade. When
      // other listeners are attached, one of them may still want the socket,
      // so it is left alone.
      if (
        httpServer.listenerCount("upgrade") <= 1 &&
        typeof socket?.destroy === "function" &&
        !socket.destroyed
      ) {
        socket.destroy();
      }
      return;
    }
    server.handleUpgrade(req, socket, head);
  };

  httpServer.on("upgrade", upgradeHandler);

  const dispose = () => {
    if (disposed) return;
    httpServer.removeListener("upgrade", upgradeHandler);
    disposed = true;
  };

  return {
    server,
    httpServer,
    context,
    dispose,
    async close(closeOptions) {
      dispose();
      await server.close(closeOptions);
    },
  };
}
