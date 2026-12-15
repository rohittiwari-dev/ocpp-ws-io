import type { RawData } from "ws";
import { expectTypeOf } from "vitest";
import { OCPPClient } from "../../src/client/client.js";
import { RPCGenericError } from "../../src/core/errors.js";
import {
  createPlugin,
  defineRpcMiddleware,
  type JsonObject,
  type JsonValue,
  NOREPLY,
  type RateLimitOptions,
} from "../../src/index.js";
import type { ChargingSession } from "../../src/smart-charge/index.js";
import { SmartChargingEngine } from "../../src/smart-charge/index.js";

/**
 * BX8: what arrives off the wire is typed as what it is: a raw frame, parsed
 * JSON, or a JSON object once the frame has been checked. Compiled by
 * `typecheck` (tsconfig.test.json); never run.
 */

declare function store(value: JsonValue): void;

const client = new OCPPClient({
  identity: "CP-1",
  endpoint: "ws://localhost:9000",
  protocols: ["ocpp1.6"],
});

// A wildcard handler gets the payload as a JSON object, and answers with
// one, nothing, or NOREPLY.
client.handle((ctx) => {
  expectTypeOf(ctx.params).toEqualTypeOf<JsonObject>();
  return {};
});
client.handle(() => undefined);
client.handle(async () => NOREPLY);
client.handle(async (ctx) => {
  store(ctx.params);
});
// @ts-expect-error a string is not a CALLRESULT payload
client.handle(() => "Accepted");

client.on("rateLimitExceeded", ({ rawData }) => {
  expectTypeOf(rawData).toEqualTypeOf<JsonValue>();
});
client.on("strictValidationFailure", ({ message }) => {
  expectTypeOf(message).toEqualTypeOf<JsonObject>();
});

createPlugin({
  name: "wire",
  onBeforeReceive(_client, rawData) {
    expectTypeOf(rawData).toEqualTypeOf<RawData>();
    return undefined;
  },
  onValidationFailure(_client, message) {
    expectTypeOf(message).toEqualTypeOf<JsonObject>();
  },
  onRateLimitExceeded(_client, rawData) {
    expectTypeOf(rawData).toEqualTypeOf<JsonValue>();
  },
});

export const limits: RateLimitOptions = {
  limit: 10,
  windowMs: 1000,
  onLimitExceeded: (_client, rawData) => {
    expectTypeOf(rawData).toEqualTypeOf<JsonValue>();
  },
};

export const middleware = defineRpcMiddleware(async (ctx, next) => {
  switch (ctx.type) {
    case "incoming_call":
    case "outgoing_call":
      expectTypeOf(ctx.params).toEqualTypeOf<JsonObject>();
      break;
    case "incoming_result":
    case "outgoing_result":
      expectTypeOf(ctx.payload).toEqualTypeOf<JsonObject>();
      break;
  }
  return next();
});

// An error's details go on the wire as a CALLERROR's last element.
const error = new RPCGenericError("Unknown connector", { connectorId: 3 });
expectTypeOf(error.details).toEqualTypeOf<JsonObject>();
// @ts-expect-error a Date is not JSON: it would arrive as a string
new RPCGenericError("Late", { at: new Date() });

// getSnapshot() is for JSON.stringify and loadSnapshot(): metadata is JSON.
export const tagged: ChargingSession = {
  transactionId: 1,
  clientId: "CP-1",
  metadata: { idTag: "TAG-1", fleet: ["A", "B"] },
};
export const dated: ChargingSession = {
  transactionId: 2,
  clientId: "CP-1",
  // @ts-expect-error a Date would come back from loadSnapshot() as a string
  metadata: { since: new Date() },
};
declare const engine: SmartChargingEngine;
store(engine.getSnapshot());
