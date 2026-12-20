import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import fp from "fastify-plugin";
import type { OCPPServer } from "../../server/server.js";
import type { AnyOCPPProtocol } from "../../types/protocol.js";
import { BaseOcppContext } from "../base/context.js";
import { shouldHandleUpgrade } from "../base/utils.js";
import type { OcppFastifyContext, OcppFastifyPluginOptions } from "./types.js";

class DefaultOcppFastifyContext<P extends AnyOCPPProtocol>
  extends BaseOcppContext<P>
  implements OcppFastifyContext<P> {}

export function createOcppFastifyContext<
  P extends AnyOCPPProtocol = AnyOCPPProtocol,
>(server: OCPPServer<P>): OcppFastifyContext<P> {
  return new DefaultOcppFastifyContext(server);
}

const ocppPlugin: FastifyPluginAsync<OcppFastifyPluginOptions> = async (
  fastify,
  options,
) => {
  const { ocppServer } = options;

  if (!ocppServer) {
    throw new Error("ocppServer is required in OcppFastifyPluginOptions");
  }

  const context = createOcppFastifyContext(ocppServer);

  // Decorate the request: null until the hook below sets it (Fastify's
  // overload for a decoration declared without a value).
  fastify.decorateRequest("ocpp", null, []);

  // Inject context on every request
  fastify.addHook("onRequest", async (request: FastifyRequest) => {
    request.ocpp = context;
  });

  // Attach to the upgrade event directly on the http.Server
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
        fastify.server.listenerCount("upgrade") <= 1 &&
        typeof socket?.destroy === "function" &&
        !socket.destroyed
      ) {
        socket.destroy();
      }
      return;
    }
    ocppServer.handleUpgrade(req, socket, head);
  };

  fastify.server.on("upgrade", upgradeHandler);

  // preClose, not onClose: Fastify closes its HTTP server between the two and
  // waits for every open socket, so chargers still connected at that point
  // kept fastify.close() pending forever (report H6).
  fastify.addHook("preClose", async () => {
    fastify.server.removeListener("upgrade", upgradeHandler);
    await context.close();
  });
};

export const ocppFastifyPlugin = fp(ocppPlugin, {
  fastify: "5.x",
  name: "ocpp-fastify",
});
