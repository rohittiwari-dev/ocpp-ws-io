import { expectTypeOf } from "vitest";
import type {
  OCPPMessage,
  OCPPProtocolProxy,
  TranslationContext,
} from "../../src/proxy/index.js";

/**
 * PX1: the proxy's events carry typed arguments, as the server's do.
 * Compiled by `typecheck`; never run.
 */
export function proxyEvents(proxy: OCPPProtocolProxy) {
  proxy.on("connection", (identity, protocol) => {
    expectTypeOf(identity).toEqualTypeOf<string>();
    expectTypeOf(protocol).toEqualTypeOf<string>();
  });
  proxy.on("disconnect", (identity) => {
    expectTypeOf(identity).toEqualTypeOf<string>();
  });
  proxy.on("upstreamError", (err, identity) => {
    expectTypeOf(err).toEqualTypeOf<Error>();
    expectTypeOf(identity).toEqualTypeOf<string>();
  });
  proxy.on("translationError", (err, message, context) => {
    expectTypeOf(err).toEqualTypeOf<Error>();
    expectTypeOf(message).toEqualTypeOf<OCPPMessage>();
    expectTypeOf(context).toEqualTypeOf<TranslationContext>();
  });
  proxy.on("middlewareError", (err, message, context) => {
    expectTypeOf(err).toEqualTypeOf<Error>();
    expectTypeOf(message).toEqualTypeOf<OCPPMessage>();
    expectTypeOf(context).toEqualTypeOf<TranslationContext>();
  });
  proxy.once("invalidTranslation", (err, message, context) => {
    expectTypeOf(err).toEqualTypeOf<Error>();
    expectTypeOf(message).toEqualTypeOf<OCPPMessage>();
    expectTypeOf(context).toEqualTypeOf<TranslationContext>();
  });

  // A listener whose arguments do not match the event is a type error.
  // @ts-expect-error connection passes the identity as a string
  proxy.on("connection", (identity: number) => identity);
  // @ts-expect-error upstreamError passes an Error first
  proxy.off("upstreamError", (err: string) => err);

  // Events the proxy does not emit stay open, as on the server and clients.
  proxy.on("custom:event", (...args) => {
    expectTypeOf(args).toEqualTypeOf<unknown[]>();
  });
}
