import type { OCPPServer } from "../../server/server.js";
import type { OCPPServerClient } from "../../server/server-client.js";
import type { CloseOptions } from "../../types/calls.js";
import type { AnyOCPPProtocol } from "../../types/protocol.js";
import type { OCPPServerStats } from "../../types/server.js";

/**
 * What the framework bindings put on a request, for a server of protocols P.
 * `sendToClient` and `safeSendToClient` are the server's own, so a 1.6
 * server's context takes 1.6 actions only (FW1).
 */
export abstract class BaseOcppContext<
  P extends AnyOCPPProtocol = AnyOCPPProtocol,
> {
  /** As the server's `sendToClient()`, typed for its protocols. */
  readonly sendToClient: OCPPServer<P>["sendToClient"];
  /** As the server's `safeSendToClient()`, typed for its protocols. */
  readonly safeSendToClient: OCPPServer<P>["safeSendToClient"];

  constructor(public readonly server: OCPPServer<P>) {
    this.sendToClient = server.sendToClient.bind(server);
    this.safeSendToClient = server.safeSendToClient.bind(server);
  }

  get clients(): ReadonlySet<OCPPServerClient<P>> {
    return this.server.clients;
  }

  stats(): OCPPServerStats {
    return this.server.stats();
  }

  getClient(identity: string): OCPPServerClient<P> | undefined {
    return this.server.getLocalClient(identity);
  }

  getLocalClient(identity: string): OCPPServerClient<P> | undefined {
    return this.server.getLocalClient(identity);
  }

  hasLocalClient(identity: string): boolean {
    return this.server.hasLocalClient(identity);
  }

  hasClient(identity: string): Promise<boolean> {
    return this.server.isClientConnected(identity);
  }

  close(options?: CloseOptions): Promise<void> {
    return this.server.close(options);
  }
}
