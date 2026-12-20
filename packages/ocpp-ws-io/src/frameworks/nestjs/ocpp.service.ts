import type { Server as HttpServer, IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import {
  Inject,
  Injectable,
  type OnModuleDestroy,
  type OnModuleInit,
  Optional,
} from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";
import type { OCPPServer } from "../../server/server.js";
import type { OCPPServerClient } from "../../server/server-client.js";
import type { CloseOptions } from "../../types/calls.js";
import type { AnyOCPPProtocol } from "../../types/protocol.js";
import type { OCPPServerStats } from "../../types/server.js";
import { matchesPrefix } from "../base/utils.js";
import { OCPP_SERVER_INSTANCE, OCPP_SERVER_OPTIONS } from "./constants.js";
import type { OcppModuleOptions } from "./interfaces.js";

@Injectable()
/**
 * The OCPP server, injected. Type it with your server's protocols, such as
 * `OcppService<"ocpp1.6">`, and `sendToClient` takes those protocols'
 * actions only (FW1). Dependency injection cannot check that the module's
 * server has them; the default is every protocol.
 */
export class OcppService<P extends AnyOCPPProtocol = AnyOCPPProtocol>
  implements OnModuleInit, OnModuleDestroy
{
  private attachedHttpServer?: HttpServer | undefined;
  private readonly gatewayPatterns = new Set<string | RegExp>();
  private acceptAllUpgrades = false;
  private readonly upgradeHandler = (
    req: IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ) => this.handleUpgrade(req, socket, head);

  constructor(
    @Inject(OCPP_SERVER_INSTANCE) private readonly ocppServer: OCPPServer<P>,
    @Optional()
    @Inject(OCPP_SERVER_OPTIONS)
    private readonly options: OcppModuleOptions = {},
    @Optional()
    @Inject(HttpAdapterHost)
    private readonly httpAdapterHost?: HttpAdapterHost,
  ) {
    this.sendToClient = ocppServer.sendToClient.bind(ocppServer);
    this.safeSendToClient = ocppServer.safeSendToClient.bind(ocppServer);
  }

  /** As the server's `sendToClient()`, typed for its protocols. */
  readonly sendToClient: OCPPServer<P>["sendToClient"];
  /** As the server's `safeSendToClient()`, typed for its protocols. */
  readonly safeSendToClient: OCPPServer<P>["safeSendToClient"];

  onModuleInit() {
    if (this.options.autoAttach === false) return;

    const httpServer = this.httpAdapterHost?.httpAdapter?.getHttpServer();
    if (!httpServer || this.attachedHttpServer === httpServer) return;

    httpServer.on("upgrade", this.upgradeHandler);
    this.attachedHttpServer = httpServer;
  }

  async onModuleDestroy() {
    if (this.attachedHttpServer) {
      this.attachedHttpServer.removeListener("upgrade", this.upgradeHandler);
      this.attachedHttpServer = undefined;
    }

    await this.ocppServer.close();
  }

  get server(): OCPPServer<P> {
    return this.ocppServer;
  }

  get clients(): ReadonlySet<OCPPServerClient<P>> {
    return this.ocppServer.clients;
  }

  stats(): OCPPServerStats {
    return this.ocppServer.stats();
  }

  getClient(identity: string): OCPPServerClient<P> | undefined {
    return this.ocppServer.getLocalClient(identity);
  }

  getLocalClient(identity: string): OCPPServerClient<P> | undefined {
    return this.ocppServer.getLocalClient(identity);
  }

  hasLocalClient(identity: string): boolean {
    return this.ocppServer.hasLocalClient(identity);
  }

  hasClient(identity: string): Promise<boolean> {
    return this.ocppServer.isClientConnected(identity);
  }

  close(options?: CloseOptions): Promise<void> {
    return this.ocppServer.close(options);
  }

  registerUpgradePath(pattern?: string | RegExp): void {
    if (!pattern) {
      this.acceptAllUpgrades = true;
      return;
    }

    this.gatewayPatterns.add(pattern);
  }

  private handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    if (!this.shouldHandleUpgrade(req)) {
      // Node only closes an unhandled upgrade when NO 'upgrade' listener
      // exists — once one is registered it assumes a listener took ownership.
      // Returning here therefore left the socket open forever whenever this
      // was the only listener, leaking one fd per filtered-out upgrade. When
      // other listeners are attached (a Nest @WebSocketGateway, say), one of
      // them may still want the socket, so it is left alone.
      //
      // Express, Fastify and Hono took this fix; Nest was missed, and it is
      // the adapter most likely to be filtering, since a gateway pattern or
      // upgradePathPrefix is the normal way to mount it.
      const httpServer = this.attachedHttpServer;
      if (
        httpServer &&
        httpServer.listenerCount("upgrade") <= 1 &&
        typeof socket?.destroy === "function" &&
        !socket.destroyed
      ) {
        socket.destroy();
      }
      return;
    }
    this.ocppServer.handleUpgrade(req, socket, head);
  }

  private shouldHandleUpgrade(req: IncomingMessage): boolean {
    if (req.headers.upgrade?.toLowerCase() !== "websocket") return false;

    const pathname = this.getPathname(req);
    if (!pathname) return false;

    if (this.options.upgradeFilter) {
      return this.options.upgradeFilter(pathname, req);
    }

    const prefixes = this.normalizePrefixes(this.options.upgradePathPrefix);
    if (prefixes.length > 0) {
      // Boundary-safe prefix match (shared with the other framework adapters)
      // so "/ocpp" does NOT match a sibling path like "/ocpp-admin".
      return prefixes.some((prefix) => matchesPrefix(prefix, pathname));
    }

    if (this.acceptAllUpgrades) return true;
    if (this.gatewayPatterns.size === 0) return true;

    for (const pattern of this.gatewayPatterns) {
      if (this.matchesPattern(pattern, pathname)) return true;
    }

    return false;
  }

  private getPathname(req: IncomingMessage): string | undefined {
    try {
      return new URL(
        req.url ?? "/",
        `http://${req.headers.host ?? "localhost"}`,
      ).pathname;
    } catch {
      return undefined;
    }
  }

  private normalizePrefixes(prefix?: string | string[]): string[] {
    if (!prefix) return [];
    return (Array.isArray(prefix) ? prefix : [prefix]).filter(Boolean);
  }

  private matchesPattern(pattern: string | RegExp, pathname: string): boolean {
    if (pattern instanceof RegExp) return pattern.test(pathname);

    const patternParts = pattern.split("/").filter(Boolean);
    const pathParts = pathname.split("/").filter(Boolean);

    for (let i = 0; i < patternParts.length; i += 1) {
      const expected = patternParts[i]!;
      const actual = pathParts[i];

      if (expected === "*") return true;
      if (actual === undefined) return false;
      if (expected.startsWith(":")) continue;
      if (expected !== actual) return false;
    }

    return patternParts.length === pathParts.length;
  }
}
