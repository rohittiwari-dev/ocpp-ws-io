import {
  type AnsweredCall,
  type CallMapper,
  type ErrorMapper,
  MessageType,
  type OCPPMessage,
  type ProxyPayload,
  type ResponseMapper,
  type TranslationContext,
  type TranslationMap,
  type TranslationReply,
  type TranslationResult,
} from "./types.js";

/**
 * A translation map read by a key built at runtime from a message's protocol
 * and action. Every typed function fits here, taking `never`; the key names
 * the message it is given, so its payload is the one that function expects.
 */
type ByKey<F> = Record<string, F | undefined>;

/** A CALL in the proxy's message model. */
export type CallMessage = Extract<OCPPMessage, { type: MessageType.CALL }>;
/**
 * A translated call: the call to send on, or a CALLRESULT when the mapper
 * replied to it, which answers the sender with nothing sent on.
 */
export type TranslatedCall = Extract<
  OCPPMessage,
  { type: MessageType.CALL | MessageType.CALLRESULT }
>;

/** The message a call mapper's result stands for. */
function toMessage(
  message: CallMessage,
  translated: TranslationResult | TranslationReply,
): TranslatedCall {
  if ("reply" in translated) {
    return {
      type: MessageType.CALLRESULT,
      messageId: message.messageId,
      // A mapper builds a JSON object; the message carries it as one.
      payload: translated.reply as ProxyPayload,
    };
  }
  return {
    type: MessageType.CALL,
    messageId: message.messageId,
    action: translated.action || message.action,
    payload: translated.payload as ProxyPayload,
  };
}

export class OCPPTranslator {
  /** Deprecated response keys already warned about, once each. */
  private warnedResponseKeys = new Set<string>();

  constructor(private translationMap: TranslationMap) {}

  public updateMap(map: Partial<TranslationMap>) {
    this.translationMap.upstream = {
      ...this.translationMap.upstream,
      ...map.upstream,
    };
    this.translationMap.downstream = {
      ...this.translationMap.downstream,
      ...map.downstream,
    };
    if (map.responses) {
      this.translationMap.responses = {
        ...this.translationMap.responses,
        ...map.responses,
      };
    }
    if (map.errors) {
      this.translationMap.errors = {
        ...this.translationMap.errors,
        ...map.errors,
      };
    }
  }

  public async translateUpstreamCall(
    message: CallMessage,
    context: TranslationContext,
  ): Promise<TranslatedCall> {
    const key = `${context.sourceProtocol}:${message.action}`;
    const mappers: ByKey<CallMapper<never>> = this.translationMap.upstream;
    const mapper = mappers[key];

    if (!mapper) {
      // Passthrough if no mapper exists — don't crash on unknown actions
      return message;
    }

    return toMessage(message, await mapper(message.payload as never, context));
  }

  public async translateDownstreamCall(
    message: CallMessage,
    context: TranslationContext,
  ): Promise<TranslatedCall> {
    const key = `${context.targetProtocol}:${message.action}`;
    const mappers: ByKey<CallMapper<never>> = this.translationMap.downstream;
    const mapper = mappers[key];

    if (!mapper) {
      // Passthrough if no mapper exists
      return message;
    }

    return toMessage(message, await mapper(message.payload as never, context));
  }

  /**
   * Translate an answer back to the caller's version.
   *
   * @param originalAction The action of the call as it was sent on.
   * @param call The call this answers, before and after translation. Pass it
   * for every answer: several 1.6 calls become one 2.x action, so without it a
   * `TransactionEventResponse` is answered as a StartTransaction.conf, which
   * is not a valid StopTransaction.conf. `OCPPProtocolProxy` always passes it.
   */
  public async translateCallResult(
    message: Extract<OCPPMessage, { type: MessageType.CALLRESULT }>,
    originalAction: string,
    context: TranslationContext,
    call?: AnsweredCall,
  ): Promise<Extract<OCPPMessage, { type: MessageType.CALLRESULT }>> {
    const responseKey = `${context.targetProtocol}:${originalAction}Response`;
    const responses: ByKey<ResponseMapper<never>> | undefined =
      this.translationMap.responses;
    const responseMapper = responses?.[responseKey];

    if (responseMapper) {
      const translatedPayload = await responseMapper(
        message.payload as never,
        call ? { ...context, call } : context,
      );
      return {
        type: MessageType.CALLRESULT,
        messageId: message.messageId,
        payload: translatedPayload as ProxyPayload,
      };
    }

    // Default passthrough if no mapper
    return message;
  }

  /**
   * A charger's answer to a CSMS call. Its mapper is keyed by the charger's
   * protocol and the action it was sent (`ocpp1.6:SetChargingProfileResponse`),
   * so it is typed as the answer it receives. A mapper keyed by the CSMS's
   * protocol and action (`ocpp2.1:SetChargingProfileResponse`), as before
   * 3.1.0, is still used when there is none, with a deprecation warning.
   */
  public async translateDownstreamResult(
    message: Extract<OCPPMessage, { type: MessageType.CALLRESULT }>,
    sentAction: string,
    originalAction: string,
    context: TranslationContext,
    call?: AnsweredCall,
  ): Promise<Extract<OCPPMessage, { type: MessageType.CALLRESULT }>> {
    const responses: ByKey<ResponseMapper<never>> | undefined =
      this.translationMap.responses;
    const key = `${context.sourceProtocol}:${sentAction}Response`;
    let responseMapper = responses?.[key];

    if (!responseMapper) {
      const deprecatedKey = `${context.targetProtocol}:${originalAction}Response`;
      responseMapper = responses?.[deprecatedKey];
      if (responseMapper && !this.warnedResponseKeys.has(deprecatedKey)) {
        this.warnedResponseKeys.add(deprecatedKey);
        process.emitWarning(
          `Proxy response mapper "${deprecatedKey}" maps a charger's answer; key it "${key}", the charger's protocol and the action it was sent.`,
          { type: "DeprecationWarning", code: "OCPP_PROXY_RESPONSE_KEY" },
        );
      }
    }

    if (!responseMapper) {
      return message;
    }
    const translatedPayload = await responseMapper(
      message.payload as never,
      call ? { ...context, call } : context,
    );
    return {
      type: MessageType.CALLRESULT,
      messageId: message.messageId,
      payload: translatedPayload as ProxyPayload,
    };
  }

  /**
   * The CSMS's CALLERROR to a charger's call, mapped by the CSMS's protocol
   * (`ocpp2.1:Error`), the error it receives, into the charger's terms.
   */
  public async translateCallError(
    message: Extract<OCPPMessage, { type: MessageType.CALLERROR }>,
    context: TranslationContext,
  ): Promise<Extract<OCPPMessage, { type: MessageType.CALLERROR }>> {
    return this.mapError(message, `${context.targetProtocol}:Error`, context);
  }

  /**
   * A charger's CALLERROR to a CSMS call, mapped by the charger's protocol
   * (`ocpp1.6:Error`), the error it receives, into the CSMS's terms.
   */
  public async translateDownstreamError(
    message: Extract<OCPPMessage, { type: MessageType.CALLERROR }>,
    context: TranslationContext,
  ): Promise<Extract<OCPPMessage, { type: MessageType.CALLERROR }>> {
    return this.mapError(message, `${context.sourceProtocol}:Error`, context);
  }

  private async mapError(
    message: Extract<OCPPMessage, { type: MessageType.CALLERROR }>,
    errorKey: string,
    context: TranslationContext,
  ): Promise<Extract<OCPPMessage, { type: MessageType.CALLERROR }>> {
    const errors: ByKey<ErrorMapper> | undefined = this.translationMap.errors;
    const errorMapper = errors?.[errorKey];

    if (errorMapper) {
      const translated = await errorMapper(
        message.errorCode,
        message.errorDescription,
        message.errorDetails,
        context,
      );
      return {
        type: MessageType.CALLERROR,
        messageId: message.messageId,
        errorCode: translated.errorCode,
        errorDescription: translated.errorDescription,
        errorDetails: translated.errorDetails,
      };
    }

    // Default passthrough
    return message;
  }
}
