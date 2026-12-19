import type { OCPPServer } from "../../server/server.js";
import type { AnyOCPPProtocol } from "../../types/protocol.js";
import { createOcppExpressContext } from "./context.js";
import type {
  OcppExpressContext,
  OcppExpressMiddleware,
  OcppExpressNextFunction,
  OcppExpressRequest,
} from "./types.js";

export function ocppMiddleware<P extends AnyOCPPProtocol = AnyOCPPProtocol>(
  context: OcppExpressContext<P>,
): OcppExpressMiddleware;
export function ocppMiddleware<P extends AnyOCPPProtocol = AnyOCPPProtocol>(
  server: OCPPServer<P>,
): OcppExpressMiddleware;
// `req.ocpp` is declared for every protocol, so the implementation takes
// the default types; each overload above keeps the caller's protocols.
export function ocppMiddleware(
  contextOrServer: OcppExpressContext | OCPPServer,
): OcppExpressMiddleware {
  const context =
    "server" in contextOrServer
      ? contextOrServer
      : createOcppExpressContext(contextOrServer);

  return (
    req: OcppExpressRequest,
    _res: unknown,
    next: OcppExpressNextFunction,
  ): void => {
    req.ocpp = context;
    next();
  };
}
