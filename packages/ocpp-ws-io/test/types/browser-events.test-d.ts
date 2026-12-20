import { expectTypeOf } from "vitest";
import type { BrowserOCPPClient } from "../../src/browser/client.js";

/**
 * BR1: the browser client takes only the events it emits, so a typo in an
 * event name is a type error. Compiled by `typecheck`; never run.
 */
export function browserEvents(client: BrowserOCPPClient<"ocpp1.6">) {
  client.on("close", ({ code, reason }) => {
    expectTypeOf(code).toEqualTypeOf<number>();
    expectTypeOf(reason).toEqualTypeOf<string>();
  });
  client.once("reconnect", ({ attempt }) => {
    expectTypeOf(attempt).toEqualTypeOf<number>();
  });
  // @ts-expect-error a typo of "connecting"
  client.on("conecting", () => {});
  // @ts-expect-error an event the browser client never emits
  client.off("custom:event", () => {});
}
