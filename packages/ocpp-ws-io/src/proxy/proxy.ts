import { EventEmitter } from "node:events";
import type { OCPPClient } from "../client/client.js";
import { RPCGenericError } from "../core/errors.js";
import { unchecked } from "../core/unchecked.js";
import { callErrorMessage, ProxiedCallError } from "./core/errors.js";
import type { ISessionStore } from "./core/session.js";
import { InMemorySessionStore } from "./core/session.js";
import { OCPPTranslator } from "./core/translator.js";
import {
  type IConnection,
  type ITransportAdapter,
  MessageType,
  type MiddlewareDirection,
  type MiddlewarePhase,
  type OCPPMessage,
  type ProxyMiddleware,
  type ProxyPayload,
  type TranslationContext,
  type TranslationMap,
} from "./core/types.js";

type CallMessage = Extract<OCPPMessage, { type: MessageType.CALL }>;
type ResultMessage = Extract<OCPPMessage, { type: MessageType.CALLRESULT }>;
type ErrorMessage = Extract<OCPPMessage, { type: MessageType.CALLERROR }>;

export interface OCPPProtocolProxyOptions {
  upstreamEndpoint: string;
  upstreamProtocol: string;
  sessionStore?: ISessionStore;
  middlewares?: ProxyMiddleware[];
}

export class OCPPProtocolProxy extends EventEmitter {
  private translator: OCPPTranslator;
  private clients: Map<string, OCPPClient> = new Map();
  private sessionStore: ISessionStore;
  private adapters: ITransportAdapter[] = [];

  constructor(private options: OCPPProtocolProxyOptions) {
    super();
    this.translator = new OCPPTranslator({ upstream: {}, downstream: {} });
    this.sessionStore = options.sessionStore || new InMemorySessionStore();
  }

  /** Register translation maps (can be called multiple times to layer presets). */
  public translate(map: Partial<TranslationMap>) {
    this.translator.updateMap(map);
  }

  /** Start listening on a transport adapter (WS, HTTP, etc.). */
  public async listenOnAdapter(adapter: ITransportAdapter): Promise<void> {
    this.adapters.push(adapter);
    await adapter.listen((connection) => this.handleNewConnection(connection));
  }

  /**
   * Execute all registered middlewares sequentially.
   * If a middleware returns a message, it replaces the current message.
   */
  private async executeMiddlewares(
    message: OCPPMessage,
    context: TranslationContext,
    direction: MiddlewareDirection,
    phase: MiddlewarePhase,
  ): Promise<OCPPMessage> {
    let currentMsg = message;
    for (const mw of this.options.middlewares || []) {
      try {
        const result = await mw(currentMsg, context, direction, phase);
        if (result) {
          currentMsg = result;
        }
      } catch (err) {
        this.emit("middlewareError", err, currentMsg, context);
      }
    }
    return currentMsg;
  }

  private handleNewConnection(evseConnection: IConnection) {
    const identity = evseConnection.identity;
    const sourceProtocol = evseConnection.protocol;
    const targetProtocol = this.options.upstreamProtocol;

    const context: TranslationContext = {
      identity,
      sourceProtocol,
      targetProtocol,
      session: this.sessionStore,
    };

    this.emit("connection", identity, sourceProtocol);

    import("../client/client.js").then(({ OCPPClient }) => {
      const upstreamClient = new OCPPClient({
        endpoint: this.options.upstreamEndpoint,
        protocols: [targetProtocol],
        identity,
        strictMode: false,
      });

      this.clients.set(identity, upstreamClient);
      const connectionPromise = upstreamClient.connect();

      // ─── EVSE -> CSMS (Upstream) ───
      evseConnection.onMessage(async (msg) => {
        await connectionPromise;

        if (msg.type === MessageType.CALL) {
          try {
            // Pre-middleware
            const preMsg = await this.executeMiddlewares(
              msg,
              context,
              "upstream",
              "pre",
            );

            // Translate
            const translatedCall = await this.translator.translateUpstreamCall(
              preMsg as Extract<OCPPMessage, { type: MessageType.CALL }>,
              context,
            );
            if (translatedCall.type === MessageType.CALLRESULT) {
              // The mapper answered the call itself: nothing goes to the CSMS.
              return await this.executeMiddlewares(
                translatedCall,
                context,
                "response",
                "post",
              );
            }

            // Post-middleware
            const postMsg = await this.executeMiddlewares(
              translatedCall,
              context,
              "upstream",
              "post",
            );

            // Forward to CSMS
            const answer = await this.forwardToCsms(
              upstreamClient,
              postMsg as CallMessage,
            );

            if (answer.type === MessageType.CALLERROR) {
              // The CSMS refused the call: pass its CALLERROR on in the
              // charger's terms, through the errors map.
              const preErrMsg = await this.executeMiddlewares(
                { ...answer, messageId: msg.messageId },
                context,
                "error",
                "pre",
              );
              const translatedError = await this.translator.translateCallError(
                preErrMsg as ErrorMessage,
                context,
              );
              return await this.executeMiddlewares(
                translatedError,
                context,
                "error",
                "post",
              );
            }

            const responseMsg: Extract<
              OCPPMessage,
              { type: MessageType.CALLRESULT }
            > = {
              type: MessageType.CALLRESULT,
              messageId: msg.messageId,
              payload: answer.payload,
            };

            // Pre-response middleware
            const preResMsg = await this.executeMiddlewares(
              responseMsg,
              context,
              "response",
              "pre",
            );

            // Translate response
            const translatedResponse =
              await this.translator.translateCallResult(
                preResMsg as Extract<
                  OCPPMessage,
                  { type: MessageType.CALLRESULT }
                >,
                translatedCall.action,
                context,
                {
                  original: {
                    action: (preMsg as CallMessage).action,
                    payload: (preMsg as CallMessage).payload,
                  },
                  translated: {
                    action: translatedCall.action,
                    payload: translatedCall.payload,
                  },
                },
              );

            // Post-response middleware
            return await this.executeMiddlewares(
              translatedResponse,
              context,
              "response",
              "post",
            );
          } catch (err) {
            const errMessage: Extract<
              OCPPMessage,
              { type: MessageType.CALLERROR }
            > = {
              type: MessageType.CALLERROR,
              messageId: msg.messageId,
              errorCode:
                err instanceof RPCGenericError
                  ? err.rpcErrorCode
                  : "InternalError",
              errorDescription: (err as Error).message,
              errorDetails: {},
            };

            this.emit("translationError", err, msg, context);
            return await this.executeMiddlewares(
              errMessage,
              context,
              "error",
              "post",
            );
          }
        }
        return undefined;
      });

      // ─── CSMS -> EVSE (Downstream) ───
      upstreamClient.handle(async (ctx) => {
        const downstreamCall: Extract<OCPPMessage, { type: MessageType.CALL }> =
          {
            type: MessageType.CALL,
            messageId: ctx.messageId || `csms-${Date.now()}`,
            action: ctx.method,
            // The library hands every handler a JSON object (OCPP-J §4.2).
            payload: ctx.params as ProxyPayload,
          };

        let chargerError: ErrorMessage | undefined;
        try {
          const preMsg = await this.executeMiddlewares(
            downstreamCall,
            context,
            "downstream",
            "pre",
          );

          const translated = await this.translator.translateDownstreamCall(
            preMsg as Extract<OCPPMessage, { type: MessageType.CALL }>,
            context,
          );
          if (translated.type === MessageType.CALLRESULT) {
            // The mapper answered the call itself: nothing goes to the charger.
            const reply = await this.executeMiddlewares(
              translated,
              context,
              "response",
              "post",
            );
            return (reply as ResultMessage).payload;
          }

          const postMsg = await this.executeMiddlewares(
            translated,
            context,
            "downstream",
            "post",
          );

          const evseResponse = await evseConnection.send(postMsg);

          if (evseResponse?.type === MessageType.CALLERROR) {
            // The charger refused the call: pass its CALLERROR on in the
            // CSMS's terms, through the errors map.
            const preErrMsg = await this.executeMiddlewares(
              evseResponse,
              context,
              "error",
              "pre",
            );
            const translatedError =
              await this.translator.translateDownstreamError(
                preErrMsg as ErrorMessage,
                context,
              );
            chargerError = (await this.executeMiddlewares(
              translatedError,
              context,
              "error",
              "post",
            )) as ErrorMessage;
          } else if (
            evseResponse &&
            evseResponse.type === MessageType.CALLRESULT
          ) {
            const preResMsg = await this.executeMiddlewares(
              evseResponse,
              context,
              "response",
              "pre",
            );

            const mappedResponse =
              await this.translator.translateDownstreamResult(
                preResMsg as Extract<
                  OCPPMessage,
                  { type: MessageType.CALLRESULT }
                >,
                (postMsg as CallMessage).action,
                downstreamCall.action,
                context,
                {
                  original: {
                    action: downstreamCall.action,
                    payload: downstreamCall.payload,
                  },
                  translated: {
                    action: (postMsg as CallMessage).action,
                    payload: (postMsg as CallMessage).payload,
                  },
                },
              );

            const postResMsg = await this.executeMiddlewares(
              mappedResponse,
              context,
              "response",
              "post",
            );
            return (postResMsg as ResultMessage).payload;
          }
        } catch (err) {
          this.emit("translationError", err, downstreamCall, context);
          throw err;
        }
        if (chargerError) {
          // Thrown here, past the catch: a charger's refusal is an answer, not
          // a failure to translate.
          throw new ProxiedCallError(
            chargerError.errorCode,
            chargerError.errorDescription,
            chargerError.errorDetails,
          );
        }
        // No answer from the charger to pass back.
        return undefined;
      });

      // ─── Cleanup on disconnect ───
      evseConnection.onClose(() => {
        upstreamClient.close();
        this.sessionStore.clear(identity);
        this.clients.delete(identity);
        this.emit("disconnect", identity);
      });
    });
  }

  /** The CSMS's answer to a forwarded call: its result, or its CALLERROR. */
  private async forwardToCsms(
    client: OCPPClient,
    call: CallMessage,
  ): Promise<ResultMessage | ErrorMessage> {
    try {
      // Forwarded as translated: the action is not checked by type.
      const payload = await client.call(unchecked(call.action), call.payload);
      return {
        type: MessageType.CALLRESULT,
        messageId: call.messageId,
        payload,
      };
    } catch (err) {
      // A CSMS CALLERROR rejects the call with an RPC error. Anything else (a
      // timeout, a closed connection) is the proxy's own failure.
      if (!(err instanceof RPCGenericError)) throw err;
      return callErrorMessage(err, call.messageId);
    }
  }

  /** Gracefully close all upstream connections and adapters. */
  public async close() {
    for (const client of this.clients.values()) {
      try {
        await client.close();
      } catch {
        // Swallow close errors
      }
    }
    this.clients.clear();

    for (const adapter of this.adapters) {
      await adapter.close();
    }
    this.adapters = [];
  }
}
