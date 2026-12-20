import { expectTypeOf } from "vitest";
import { OCPPClient } from "../../src/client/client.js";
import { unchecked } from "../../src/index.js";
import { OCPPServer } from "../../src/server/server.js";
import type { JsonObject } from "../../src/types/json.js";
import type { RequestOf } from "../../src/types/protocol.js";

/**
 * OP2: with `protocols: []` or only protocols without types, any action name
 * and any object are accepted, as before, and the OCPP names and request
 * fields are offered as hints. Compiled by `typecheck`; never run. A line
 * under @ts-expect-error must not compile.
 */

const empty = new OCPPClient({ identity: "CP1", endpoint: "ws://x", protocols: [] });
const vendor = new OCPPClient({ identity: "CP1", endpoint: "ws://x", protocols: ["vendor-x"] });
const typed = new OCPPClient({ identity: "CP1", endpoint: "ws://x", protocols: ["ocpp1.6"] });
const emptyServer = new OCPPServer({ protocols: [] });

// Any name and any object, as before.
void empty.call("VendorPing", { anything: 1 });
void vendor.call("BootNotification", { notTheSchema: true });
void emptyServer.broadcast("VendorPing", { a: 1 });
void emptyServer.sendToClient("CP1", "VendorPing", {});
interface VendorPayload {
  reading: number;
}
declare const payload: VendorPayload;
void empty.call("VendorPing", payload);

// The answer is a JSON object unless a type is given.
expectTypeOf(empty.call("VendorPing", {})).resolves.toEqualTypeOf<JsonObject>();
expectTypeOf(
  empty.call<{ ok: true }>("VendorPing", {}),
).resolves.toEqualTypeOf<{ ok: true }>();

// A handler for an OCPP action reads the request's fields or any JSON field.
empty.handle("BootNotification", (ctx) => {
  expectTypeOf<RequestOf<"ocpp1.6", "BootNotification">>().toExtend<
    typeof ctx.params
  >();
  expectTypeOf<JsonObject>().toExtend<typeof ctx.params>();
  return {};
});
emptyServer.route("/e/:id").handle("VendorPing", (ctx) => {
  expectTypeOf(ctx.params).toEqualTypeOf<JsonObject>();
  return {};
});
vendor.handle("VendorPing", (ctx) => {
  expectTypeOf(ctx.params).toEqualTypeOf<JsonObject>();
  return {};
});

// A typed client is unchanged: an action it does not know needs unchecked().
// @ts-expect-error VendorPing is not a 1.6 action.
void typed.call("VendorPing", {});
typed.handle(unchecked("VendorPing"), (ctx) => {
  expectTypeOf(ctx.params).toEqualTypeOf<JsonObject>();
  return {};
});
