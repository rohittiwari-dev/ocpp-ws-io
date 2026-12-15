import { expectTypeOf } from "vitest";
import { BrowserOCPPClient } from "../../src/browser/client.js";
import type {
  MiddlewareContext as BrowserMiddlewareContext,
  RpcMiddleware as BrowserRpcMiddleware,
} from "../../src/browser/index.js";
import { OCPPClient } from "../../src/client/client.js";
import {
  defineRpcMiddleware,
  type MiddlewareContext,
  type RpcMiddleware,
} from "../../src/index.js";

/**
 * BX7: a message middleware written in a module of its own is typed by
 * name, from either entry. Compiled by `typecheck` (tsconfig.test.json).
 */

const slowCall: RpcMiddleware = async (ctx, next) => {
  expectTypeOf(ctx).toEqualTypeOf<MiddlewareContext>();
  if (ctx.type === "incoming_call") {
    expectTypeOf(ctx.method).toEqualTypeOf<string>();
  }
  return next();
};
expectTypeOf(defineRpcMiddleware(async (_ctx, next) => next())).toEqualTypeOf<RpcMiddleware>();

const onlyResults = (ctx: MiddlewareContext): boolean =>
  ctx.type === "outgoing_result" || ctx.type === "incoming_result";

new OCPPClient({ identity: "CP", endpoint: "ws://localhost" }).use(slowCall);
new BrowserOCPPClient({ identity: "CP", endpoint: "ws://localhost" }).use(slowCall);

// The browser entry's names are the same types.
expectTypeOf<BrowserRpcMiddleware>().toEqualTypeOf<RpcMiddleware>();
expectTypeOf<BrowserMiddlewareContext>().toEqualTypeOf<MiddlewareContext>();

export { onlyResults };
