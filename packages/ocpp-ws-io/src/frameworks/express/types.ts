import type { Server as HttpServer, IncomingMessage } from "node:http";
import type { OCPPServer } from "../../server/server.js";
import type { OCPPServerClient } from "../../server/server-client.js";
import type { CloseOptions } from "../../types/calls.js";
import type { AnyOCPPProtocol } from "../../types/protocol.js";
import type { OCPPServerStats } from "../../types/server.js";

/** `req.ocpp`, for a server of protocols P (FW1). */
export interface OcppExpressContext<
  P extends AnyOCPPProtocol = AnyOCPPProtocol,
> {
  readonly server: OCPPServer<P>;
  readonly clients: ReadonlySet<OCPPServerClient<P>>;

  stats(): OCPPServerStats;

  getClient(identity: string): OCPPServerClient<P> | undefined;
  getLocalClient(identity: string): OCPPServerClient<P> | undefined;
  hasLocalClient(identity: string): boolean;
  hasClient(identity: string): Promise<boolean>;

  /**
   * As the server's `sendToClient()`: known actions of its protocols with
   * exact params, or `unchecked()`.
   */
  sendToClient: OCPPServer<P>["sendToClient"];
  /** As the server's `safeSendToClient()`. */
  safeSendToClient: OCPPServer<P>["safeSendToClient"];

  close(options?: CloseOptions): Promise<void>;
}

export interface OcppExpressRequest<
  P extends AnyOCPPProtocol = AnyOCPPProtocol,
> {
  ocpp?: OcppExpressContext<P>;
}

export type OcppExpressNextFunction = (error?: unknown) => void;

export type OcppExpressMiddleware = (
  req: OcppExpressRequest,
  res: unknown,
  next: OcppExpressNextFunction,
) => void;

export interface AttachOcppExpressOptions {
  /**
   * Only pass matching upgrade requests to OCPP.
   * Example: "/ocpp" handles "/ocpp/CP-001"; "/ocpp/*" does the same.
   */
  upgradePathPrefix?: string | string[] | undefined;
  /**
   * Advanced upgrade filter. Return true to let OCPP handle the request.
   */
  upgradeFilter?:
    | ((pathname: string, req: IncomingMessage) => boolean)
    | undefined;
  /**
   * Also close the owning HTTP server when binding.close() is called.
   * Defaults to false because Express usually owns the HTTP server lifecycle.
   */
  closeHttpServer?: boolean | undefined;
}

export interface OcppExpressBinding<
  P extends AnyOCPPProtocol = AnyOCPPProtocol,
> {
  readonly server: OCPPServer<P>;
  readonly httpServer: HttpServer;
  readonly context: OcppExpressContext<P>;

  dispose(): void;
  close(options?: CloseOptions): Promise<void>;
}

declare global {
  namespace Express {
    interface Request {
      ocpp: OcppExpressContext;
    }
  }
}
