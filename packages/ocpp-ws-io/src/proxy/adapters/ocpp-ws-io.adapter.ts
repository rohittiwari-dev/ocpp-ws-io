import type { Server } from "node:http";
import type { OCPPClient } from "../../client/client.js";
import { RPCGenericError } from "../../core/errors.js";
import { unchecked } from "../../core/unchecked.js";
import type { OCPPServer } from "../../server/server.js";
import type { OCPPProtocol } from "../../types/protocol.js";
import { callErrorMessage, ProxiedCallError } from "../core/errors.js";
import {
  type IConnection,
  type ITransportAdapter,
  MessageType,
  type OCPPMessage,
} from "../core/types.js";

export class OcppWsIoConnection implements IConnection {
  public identity: string;
  public protocol: string;
  public password?: Buffer | undefined;
  private messageHandler?: (
    message: OCPPMessage,
  ) => Promise<OCPPMessage | undefined>;

  constructor(private client: OCPPClient) {
    this.identity = client.identity;
    this.protocol = client.protocol || "ocpp1.6";
    this.setupCatchAll();
  }

  private setupCatchAll() {
    this.client.handle(async (ctx) => {
      const incomingMessage: OCPPMessage = {
        type: MessageType.CALL,
        messageId: ctx.messageId || `msg-${Date.now()}`,
        action: ctx.method,
        payload: ctx.params,
      };

      if (!this.messageHandler) {
        throw new Error("No message handler attached to connection");
      }

      const result = await this.messageHandler(incomingMessage);
      if (result) {
        if (result.type === MessageType.CALLRESULT) {
          return result.payload;
        }
        if (result.type === MessageType.CALLERROR) {
          throw new ProxiedCallError(
            result.errorCode,
            result.errorDescription ||
              "Unknown error occurred during proxy processing",
            result.errorDetails,
          );
        }
      }
      return {};
    });
  }

  public async send(message: OCPPMessage): Promise<OCPPMessage | undefined> {
    if (message.type === MessageType.CALL) {
      try {
        // Passed through from the other side: the action is not checked by type.
        const rawResult = await this.client.call(
          unchecked(message.action),
          message.payload,
        );
        return {
          type: MessageType.CALLRESULT,
          messageId: message.messageId,
          payload: rawResult,
        };
      } catch (err) {
        // The charger answered with a CALLERROR: hand it back as one. Anything
        // else (a timeout, a closed connection) is a failure to send.
        if (!(err instanceof RPCGenericError)) throw err;
        return callErrorMessage(err, message.messageId);
      }
    }
    return undefined;
  }

  public onMessage(
    handler: (message: OCPPMessage) => Promise<OCPPMessage | undefined>,
  ): void {
    this.messageHandler = handler;
  }

  public onClose(handler: () => void): void {
    this.client.on("close", handler);
  }

  public async close(code: number, reason: string): Promise<void> {
    // Without waiting for answers: a call left unanswered stays queued on the
    // charger, as when its CSMS drops.
    await this.client.close({ code, reason, awaitPending: false });
  }
}

/**
 * The charger-facing port: the versions chargers may connect with, or your
 * own server.
 */
export type WsAdapterOptions =
  | {
      port: number;
      /**
       * The versions chargers may connect with, such as `["ocpp1.6"]`. The
       * adapter's server has no auth, TLS or limits: pass `server` for those.
       */
      protocols: readonly OCPPProtocol[];
      server?: never;
    }
  | {
      port: number;
      /**
       * Your own server for the charger-facing port, configured as any other:
       * auth, security profile, TLS, limits, logging and plugins. Its
       * `protocols` are the versions chargers may connect with. The adapter
       * listens on `port` with it and closes it on `close()`.
       */
      server: OCPPServer;
      protocols?: never;
    };

export class OcppWsIoAdapter implements ITransportAdapter {
  private server?: OCPPServer;
  private readonly options: WsAdapterOptions;
  public httpServer?: Server;

  constructor(options: WsAdapterOptions) {
    this.options = options;
  }

  public async listen(
    onConnection: (connection: IConnection) => void,
  ): Promise<void> {
    const options = this.options;
    let server: OCPPServer;
    if (options.server) {
      server = options.server;
    } else {
      // Loaded on listen, as when this adapter was its own package.
      const { OCPPServer } = await import("../../server/server.js");
      server = new OCPPServer({ protocols: options.protocols });
    }
    this.server = server;

    server.on("client", (client) => {
      const conn = new OcppWsIoConnection(client);
      conn.password = client.handshake.password;
      onConnection(conn);
    });
    this.httpServer = await server.listen(options.port);
  }

  public async close(): Promise<void> {
    if (this.server) {
      await this.server.close();
    }
  }
}
