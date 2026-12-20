import type { OCPPServer } from "../../server/server.js";
import type { AnyOCPPProtocol } from "../../types/protocol.js";
import { BaseOcppContext } from "../base/context.js";
import type { OcppExpressContext } from "./types.js";

class DefaultOcppExpressContext<P extends AnyOCPPProtocol>
  extends BaseOcppContext<P>
  implements OcppExpressContext<P> {}

export function createOcppExpressContext<
  P extends AnyOCPPProtocol = AnyOCPPProtocol,
>(server: OCPPServer<P>): OcppExpressContext<P> {
  return new DefaultOcppExpressContext(server);
}
