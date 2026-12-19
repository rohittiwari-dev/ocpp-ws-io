import type { IncomingMessage } from "node:http";
import type { OCPPServer } from "../../server/server.js";
import type { AnyOCPPProtocol } from "../../types/protocol.js";
import type { BaseOcppContext } from "../base/context.js";

/** `request.ocpp`, for a server of protocols P (FW1). */
export interface OcppFastifyContext<P extends AnyOCPPProtocol = AnyOCPPProtocol>
  extends BaseOcppContext<P> {}

export interface OcppFastifyPluginOptions {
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

declare module "fastify" {
  interface FastifyRequest {
    ocpp: OcppFastifyContext;
  }
}
