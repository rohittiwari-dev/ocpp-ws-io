import type { IncomingMessage } from "node:http";
import type { OCPPServer } from "../../server/server.js";
import type { AnyOCPPProtocol } from "../../types/protocol.js";
import type { BaseOcppContext } from "../base/context.js";

/** `c.get("ocpp")`, for a server of protocols P (FW1). */
export interface OcppHonoContext<P extends AnyOCPPProtocol = AnyOCPPProtocol>
  extends BaseOcppContext<P> {}

export interface AttachOcppHonoOptions {
  ocppServer: OCPPServer;
  /**
   * Only requests with a URL starting with this prefix will be upgraded.
   * E.g., "/ocpp" or ["/v1/ocpp", "/v2/ocpp"]
   */
  upgradePathPrefix?: string | string[] | undefined;
  /**
   * Advanced filter for upgrade requests. If provided, this overrides `upgradePathPrefix`.
   * Return true to allow the upgrade.
   */
  upgradeFilter?:
    | ((pathname: string, req: IncomingMessage) => boolean)
    | undefined;
}

declare module "hono" {
  interface ContextVariableMap {
    ocpp: OcppHonoContext;
  }
}
