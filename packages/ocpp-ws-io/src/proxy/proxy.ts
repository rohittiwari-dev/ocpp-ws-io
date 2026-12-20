import { EventEmitter } from "node:events";
import { OCPPClient } from "../client/client.js";
import { RPCGenericError, RPCInternalError } from "../core/errors.js";
import { withoutUndefined } from "../core/options.js";
import { unchecked } from "../core/unchecked.js";
import { getStandardValidator } from "../core/validation/standard-validators.js";
import type { TypedEventEmitter } from "../types/events.js";
import type { OCPPProtocol } from "../types/protocol.js";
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
  type ProxyEvents,
  type ProxyMiddleware,
  type ProxyUpstreamCharger,
  type ProxyUpstreamOptions,
  type TranslationContext,
  type TranslationMap,
} from "./core/types.js";

type CallMessage = Extract<OCPPMessage, { type: MessageType.CALL }>;
type ResultMessage = Extract<OCPPMessage, { type: MessageType.CALLRESULT }>;
type ErrorMessage = Extract<OCPPMessage, { type: MessageType.CALLERROR }>;

/** The default `sessionTtlMs`: a week. */
const DEFAULT_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** The longest delay a Node.js timer keeps; a longer one fires at once. */
const MAX_TIMER_MS = 2 ** 31 - 1;
/** The close code for a charger whose CSMS connection was lost: Try Again Later. */
const CSMS_LOST_CODE = 1013;

export interface OCPPProtocolProxyOptions {
  upstreamEndpoint: string;
  /** The version the proxy speaks to the CSMS, such as `"ocpp2.1"`. */
  upstreamProtocol: OCPPProtocol;
  sessionStore?: ISessionStore | undefined;
  /**
   * How long a charger's session (its open transactions and their ids) is
   * kept after it disconnects. A charger that reconnects within this time
   * carries on with its transactions. `0` clears it at once. `Infinity` never
   * clears it: with a store that several proxies share, expire keys in the
   * store instead. (default: 604800000, a week)
   */
  sessionTtlMs?: number | undefined;
  middlewares?: ProxyMiddleware[] | undefined;
  /**
   * Check each translated message against the schema of the version it is
   * sent in: a call to the CSMS against `upstreamProtocol`, a call or an
   * answer to the charger against its version. A message that does not match
   * emits `invalidTranslation`. `"warn"` sends it anyway. `"refuse"` does
   * not send it, and answers its sender `InternalError`. Off by default.
   */
  validateTranslations?: "warn" | "refuse" | undefined;
  /**
   * Options for the connection to the CSMS that the proxy opens for each
   * charger: `password`, `securityProfile`, `tls`, `headers` and
   * `logging`. A function gets the charger's identity, version and own Basic
   * Auth password, so each charger connects with its own credentials. If it
   * throws, or the CSMS refuses the connection, the proxy emits
   * `upstreamError` and closes the charger with 1013.
   */
  upstream?:
    | ProxyUpstreamOptions
    | ((charger: ProxyUpstreamCharger) => ProxyUpstreamOptions)
    | undefined;
}

/** A thrown value as an Error, for listeners that read `message`. */
const asError = (err: unknown): Error =>
  err instanceof Error ? err : new Error(String(err));

export class OCPPProtocolProxy extends (EventEmitter as new () => TypedEventEmitter<ProxyEvents>) {
  private translator: OCPPTranslator;
  private clients: Map<string, OCPPClient> = new Map();
  private sessionStore: ISessionStore;
  private adapters: ITransportAdapter[] = [];
  private readonly sessionTtlMs: number;
  /** Per identity, the timer that clears a departed charger's session. */
  private sessionTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private closing = false;

  constructor(private options: OCPPProtocolProxyOptions) {
    super();
    const ttl = options.sessionTtlMs ?? DEFAULT_SESSION_TTL_MS;
    if (!(ttl >= 0 && (ttl <= MAX_TIMER_MS || ttl === Infinity))) {
      throw new RangeError(
        `sessionTtlMs must be 0 to ${MAX_TIMER_MS}, or Infinity (got ${ttl})`,
      );
    }
    this.sessionTtlMs = ttl;
    const check = options.validateTranslations;
    if (check !== undefined && check !== "warn" && check !== "refuse") {
      throw new TypeError(
        `validateTranslations must be "warn" or "refuse" (got ${String(check)})`,
      );
    }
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
        this.emit("middlewareError", asError(err), currentMsg, context);
      }
    }
    return currentMsg;
  }

  private handleNewConnection(evseConnection: IConnection) {
    const identity = evseConnection.identity;
    const sourceProtocol = evseConnection.protocol;
    const targetProtocol = this.options.upstreamProtocol;

    // OCPP 2.0.1 Part 4 §6.3: when the CSMS connection is lost, close the
    // charger's, so that it queues its messages as it would without a proxy.
    const closeCharger = () => {
      if (this.closing) return;
      void evseConnection
        .close?.(CSMS_LOST_CODE, "CSMS connection lost")
        ?.catch(() => {});
    };
    const upstreamFailed = (err: unknown) => {
      if (this.closing) return;
      this.emit("upstreamError", asError(err), identity);
      closeCharger();
    };

    // The client refuses options that break its security profile, such as
    // profile 1 without a password, so it is built inside the try too.
    let upstreamClient: OCPPClient;
    try {
      const option = this.options.upstream;
      const upstream: ProxyUpstreamOptions =
        typeof option === "function"
          ? option({
              identity,
              protocol: sourceProtocol,
              password: evseConnection.password,
            })
          : (option ?? {});
      upstreamClient = new OCPPClient({
        ...withoutUndefined(upstream),
        endpoint: this.options.upstreamEndpoint,
        protocols: [targetProtocol],
        identity,
        strictMode: false,
        // The charger reconnects instead, through a new upstream connection.
        reconnect: false,
      });
    } catch (err) {
      upstreamFailed(err);
      return;
    }

    const context: TranslationContext = {
      identity,
      sourceProtocol,
      targetProtocol,
      session: this.sessionStore,
    };

    // The charger is back: its session stays (report X6).
    clearTimeout(this.sessionTimers.get(identity));
    this.sessionTimers.delete(identity);

    this.emit("connection", identity, sourceProtocol);

    this.clients.set(identity, upstreamClient);

    upstreamClient.on("close", closeCharger);
    // A charger that leaves while this connects closes it: not a failure.
    let chargerGone = false;
    const connectionPromise = upstreamClient.connect();
    connectionPromise.catch((err: unknown) => {
      if (!chargerGone) upstreamFailed(err);
    });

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
            const reply = await this.executeMiddlewares(
              translatedCall,
              context,
              "response",
              "post",
            );
            this.checkTranslation(reply, sourceProtocol, msg.action, context);
            return reply;
          }

          // Post-middleware
          const postMsg = await this.executeMiddlewares(
            translatedCall,
            context,
            "upstream",
            "post",
          );

          this.checkTranslation(
            postMsg,
            targetProtocol,
            (postMsg as CallMessage).action,
            context,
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
          const translatedResponse = await this.translator.translateCallResult(
            preResMsg as Extract<OCPPMessage, { type: MessageType.CALLRESULT }>,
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
          const reply = await this.executeMiddlewares(
            translatedResponse,
            context,
            "response",
            "post",
          );
          this.checkTranslation(reply, sourceProtocol, msg.action, context);
          return reply;
        } catch (thrown) {
          const err = asError(thrown);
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
            errorDescription: err.message,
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
      const downstreamCall: Extract<OCPPMessage, { type: MessageType.CALL }> = {
        type: MessageType.CALL,
        messageId: ctx.messageId || `csms-${Date.now()}`,
        action: ctx.method,
        payload: ctx.params,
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
          this.checkTranslation(
            reply,
            targetProtocol,
            downstreamCall.action,
            context,
          );
          return (reply as ResultMessage).payload;
        }

        const postMsg = await this.executeMiddlewares(
          translated,
          context,
          "downstream",
          "post",
        );

        this.checkTranslation(
          postMsg,
          sourceProtocol,
          (postMsg as CallMessage).action,
          context,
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
          this.checkTranslation(
            postResMsg,
            targetProtocol,
            downstreamCall.action,
            context,
          );
          return (postResMsg as ResultMessage).payload;
        }
      } catch (err) {
        this.emit("translationError", asError(err), downstreamCall, context);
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
      chargerGone = true;
      upstreamClient.close();
      // A newer connection from the same charger owns its session.
      if (this.clients.get(identity) === upstreamClient) {
        this.clients.delete(identity);
        this.expireSession(identity);
      }
      this.emit("disconnect", identity);
    });
  }

  /**
   * Clear a departed charger's session once `sessionTtlMs` passes. A charger
   * that reconnects before then keeps it, with its open transactions (X6).
   */
  private expireSession(identity: string): void {
    if (this.closing || this.sessionTtlMs === Infinity) return;
    const timer = setTimeout(() => {
      this.sessionTimers.delete(identity);
      // A store that fails to clear keeps the keys: nothing else depends on it.
      this.sessionStore.clear(identity).catch(() => {});
    }, this.sessionTtlMs);
    timer.unref?.();
    this.sessionTimers.set(identity, timer);
  }

  /**
   * `validateTranslations`: check a call or an answer about to be sent in
   * `protocol` against that version's schema for `action`. A mismatch emits
   * `invalidTranslation`, and in "refuse" mode throws, so the message is
   * answered `InternalError` instead of sent.
   */
  private checkTranslation(
    message: OCPPMessage,
    protocol: string,
    action: string,
    context: TranslationContext,
  ): void {
    const mode = this.options.validateTranslations;
    if (mode === undefined || message.type === MessageType.CALLERROR) return;
    const validator = getStandardValidator(protocol);
    if (!validator) return;
    const kind = message.type === MessageType.CALL ? "req" : "conf";
    try {
      validator.validate(`urn:${action}.${kind}`, message.payload);
    } catch (err) {
      const error = new RPCInternalError(
        `Translated ${action} ${kind === "req" ? "call" : "answer"} does not match the ${protocol} schema: ${asError(err).message}`,
      );
      this.emit("invalidTranslation", error, message, context);
      if (mode === "refuse") throw error;
    }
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
    this.closing = true;
    for (const timer of this.sessionTimers.values()) clearTimeout(timer);
    this.sessionTimers.clear();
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
