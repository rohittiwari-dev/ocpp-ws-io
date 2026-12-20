import type {
  AllMethodNames,
  OCPPProtocolKey,
  OCPPRequestType,
  OCPPResponseType,
} from "../../generated/index.js";
import type { ClientOptions } from "../../types/client.js";
import type { ISessionStore } from "./session.js";

export enum MessageType {
  CALL = 2,
  CALLRESULT = 3,
  CALLERROR = 4,
}

/**
 * A value a payload carries: JSON, or `undefined` for a field a mapper leaves
 * out, which JSON drops when the message is sent.
 */
export type ProxyValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | ProxyValue[]
  | { [key: string]: ProxyValue };

/** An OCPP payload as the proxy carries it: always a JSON object (OCPP-J §4.2). */
export type ProxyPayload = { [key: string]: ProxyValue };

export type OCPPMessage =
  | {
      type: MessageType.CALL;
      messageId: string;
      action: string;
      payload: ProxyPayload;
    }
  | { type: MessageType.CALLRESULT; messageId: string; payload: ProxyPayload }
  | {
      type: MessageType.CALLERROR;
      messageId: string;
      errorCode: string;
      errorDescription: string;
      errorDetails: ProxyPayload;
    };

export interface TranslationContext {
  identity: string;
  sourceProtocol: string;
  targetProtocol: string;
  session: ISessionStore;
  /**
   * Set for answer mappers: the call the answer replies to. Several 1.6 calls
   * become one 2.x action (StartTransaction, StopTransaction and MeterValues
   * all become TransactionEvent), so an answer's key alone cannot tell which
   * call it answers.
   */
  call?: AnsweredCall | undefined;
}

/**
 * The events `OCPPProtocolProxy` emits, with the arguments each listener
 * gets. A value thrown by a mapper or middleware that is not an `Error`
 * arrives wrapped in one.
 */
export interface ProxyEvents {
  /** A charger connected. Its upstream connection is opening. */
  connection: [identity: string, sourceProtocol: string];
  /** A charger's connection closed; its upstream connection is closed too. */
  disconnect: [identity: string];
  /** The upstream connection for a charger could not be created or opened. The charger is disconnected. */
  upstreamError: [error: Error, identity: string];
  /** A mapper threw. The call it belonged to is answered with a CALLERROR. */
  translationError: [
    error: Error,
    message: OCPPMessage,
    context: TranslationContext,
  ];
  /** A middleware threw. The message goes on as it was. */
  middlewareError: [
    error: Error,
    message: OCPPMessage,
    context: TranslationContext,
  ];
  /** A translated message failed the target version's schema (`validateTranslations`). */
  invalidTranslation: [
    error: Error,
    message: OCPPMessage,
    context: TranslationContext,
  ];
}

/** The call an answer replies to, before and after translation. */
export interface AnsweredCall {
  /** The call as its sender sent it: `StartTransaction` from a 1.6 charger. */
  original: { action: string; payload: ProxyPayload };
  /** The call as it was sent on: `TransactionEvent` to a 2.1 CSMS. */
  translated: { action: string; payload: ProxyPayload };
}

/**
 * What a call mapper returns. Its payload may be any object (a generated OCPP
 * type passed on, or an object built field by field): it is sent as JSON.
 */
export type TranslationResult = { action?: string; payload: object };

/**
 * What a call mapper returns to answer the call itself: nothing is sent on, and
 * the sender gets `reply` as the answer. For a call the other side cannot
 * take, such as a 2.1 Reset of one EVSE, which 1.6 has no way to do.
 */
export interface TranslationReply<R extends object = object> {
  /** The answer, in the protocol of the call's sender. */
  reply: R;
}

export type MiddlewarePhase = "pre" | "post";
export type MiddlewareDirection =
  "upstream" | "downstream" | "response" | "error";

/**
 * Middleware function signature.
 * Return the (possibly mutated) message to pass it along,
 * or return undefined to pass the original message unchanged.
 */
export type ProxyMiddleware = (
  message: OCPPMessage,
  context: TranslationContext,
  direction: MiddlewareDirection,
  phase: MiddlewarePhase,
) => Promise<OCPPMessage | undefined>;

/**
 * Receives a translation step's latency, from its `pre` middleware to its
 * `post`: the action of a call (`undefined` for an answer or an error), the
 * milliseconds, the connection's context and the step's direction.
 */
export type LatencyListener = (
  action: string | undefined,
  ms: number,
  context: TranslationContext,
  direction: MiddlewareDirection,
) => void;

/** Options of `createTelemetryMiddleware()`. */
export interface TelemetryOptions {
  /** Called with each translation step's latency. */
  onLatency?: LatencyListener | undefined;
}

/** `"ocpp1.6:BootNotification"`: a protocol and one of its actions. */
export type ActionKey = {
  [V in OCPPProtocolKey]: `${V}:${AllMethodNames<V>}`;
}[OCPPProtocolKey];

/** `"ocpp2.1:BootNotificationResponse"`: the answer to an action. */
export type ResponseKey = {
  [V in OCPPProtocolKey]: `${V}:${AllMethodNames<V>}Response`;
}[OCPPProtocolKey];

/** `"ocpp2.1:Error"`: the errors of a protocol. */
export type ErrorKey = `${OCPPProtocolKey}:Error`;

/** The request of the action an ActionKey names. */
export type RequestAt<K> =
  K extends `${infer V extends OCPPProtocolKey}:${infer M}`
    ? OCPPRequestType<V, M>
    : never;

/** The response of the action an ActionKey names: what a mapper may reply. */
export type AnswerAt<K> =
  K extends `${infer V extends OCPPProtocolKey}:${infer M}`
    ? OCPPResponseType<V, M>
    : never;

/** The response of the action a ResponseKey names. */
export type ResponseAt<K> =
  K extends `${infer V extends OCPPProtocolKey}:${infer M}Response`
    ? OCPPResponseType<V, M>
    : never;

/**
 * Translates a call; its params are the request of the action it is keyed by.
 * It returns the call to send on, or a reply (the response of that action) to
 * answer the call without sending it.
 */
export type CallMapper<P, R extends object = object> = (
  params: P,
  context: TranslationContext,
) =>
  | TranslationResult
  | TranslationReply<R>
  | Promise<TranslationResult | TranslationReply<R>>;

/** Translates an answer; its params are the response it is keyed by. */
export type ResponseMapper<P> = (
  params: P,
  context: TranslationContext,
) => object | Promise<object>;

/** A CALLERROR as an error mapper returns it. */
export interface TranslatedError {
  errorCode: string;
  errorDescription: string;
  errorDetails: ProxyPayload;
}

export type ErrorMapper = (
  errorCode: string,
  errorDescription: string,
  errorDetails: ProxyPayload,
  context: TranslationContext,
) => TranslatedError | Promise<TranslatedError>;

/**
 * Translation functions by key. A key names a protocol and an action the types
 * know (a custom protocol is known once declared on `OCPPMethodMap`), so a
 * misspelt key is an error and each function's params are that action's
 * request or response.
 */
export type TranslationMap = {
  /** EVSE -> CSMS call mappers, keyed by `sourceProtocol:Action` */
  upstream: { [K in ActionKey]?: CallMapper<RequestAt<K>, AnswerAt<K>> };

  /** CSMS -> EVSE call mappers, keyed by `targetProtocol:Action` */
  downstream: { [K in ActionKey]?: CallMapper<RequestAt<K>, AnswerAt<K>> };

  /**
   * Answer mappers, keyed by the answer they receive: `targetProtocol:ActionResponse`
   * for the CSMS's answer to an upstream call, `sourceProtocol:ActionResponse`
   * for a charger's answer to a downstream call (the action it was sent).
   */
  responses?: { [K in ResponseKey]?: ResponseMapper<ResponseAt<K>> };

  /**
   * CALLERROR mappers, keyed by the protocol of the error they receive:
   * `targetProtocol:Error` for the CSMS's error to a charger's call,
   * `sourceProtocol:Error` for a charger's error to a CSMS call.
   */
  errors?: { [K in ErrorKey]?: ErrorMapper };
};

export interface IConnection {
  identity: string;
  protocol: string;
  send(message: OCPPMessage): Promise<OCPPMessage | undefined>;
  onMessage(
    handler: (message: OCPPMessage) => Promise<OCPPMessage | undefined>,
  ): void;
  onClose(handler: () => void): void;
  /**
   * Optional. Close the connection with this WebSocket code and reason. The
   * proxy closes the charger's connection when its CSMS connection is lost
   * (OCPP 2.0.1 Part 4 §6.3), so that the charger queues its messages. Without
   * it, the charger stays connected and its calls fail until it reconnects.
   */
  close?(code: number, reason: string): Promise<void>;
  /**
   * Optional. The Basic Auth password the charger connected with. The proxy
   * hands it to an `upstream` function, which may pass it on to the CSMS.
   */
  password?: Buffer | undefined;
}

/** The charger the proxy opens a connection to the CSMS for. */
export interface ProxyUpstreamCharger {
  identity: string;
  /** The version the charger connected with. */
  protocol: string;
  /** The Basic Auth password the charger connected with, if it sent one. */
  password: Buffer | undefined;
}

/**
 * Options for the proxy's connection to the CSMS for one charger, as on
 * `OCPPClient`. The proxy sets the endpoint, the version, and the identity,
 * which is the charger's. Under security profiles 1 and 2 the CSMS checks
 * that identity as the Basic Auth username, with `password`. Profiles 2 and 3
 * need a `wss://` endpoint, and profile 3 a client certificate in `tls`.
 */
export type ProxyUpstreamOptions = {
  [K in "securityProfile" | "password" | "tls" | "headers" | "logging"]?:
    | ClientOptions[K]
    | undefined;
};

export interface ITransportAdapter {
  listen(onConnection: (connection: IConnection) => void): Promise<void>;
  close(): Promise<void>;
}
