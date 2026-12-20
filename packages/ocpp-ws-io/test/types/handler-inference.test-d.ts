import { expectTypeOf } from "vitest";
import { BrowserOCPPClient } from "../../src/browser/client.js";
import { OCPPClient } from "../../src/client/client.js";
import type { HandlerOf, OCPP16, OCPP21, OCPP201 } from "../../src/index.js";
import { OCPPServer } from "../../src/server/server.js";

/**
 * E1-E3: what a 3.1 codebase wrote by hand around handle() is typed by the
 * library. Compiled by `typecheck` (tsconfig.test.json); never run.
 */

/** A legacy enum of action names, as many codebases have. */
enum Action {
  Heartbeat = "Heartbeat",
  Reset = "Reset",
}

type Csms = "ocpp1.6" | "ocpp2.0.1" | "ocpp2.1";
const server = new OCPPServer({
  protocols: ["ocpp1.6", "ocpp2.0.1", "ocpp2.1"],
});
const route = server.route("/ocpp/:identity");
const cp16 = new OCPPClient({
  identity: "CP",
  endpoint: "ws://localhost",
  protocols: ["ocpp1.6"],
});
const multi = new OCPPClient({
  identity: "CP",
  endpoint: "ws://localhost",
  protocols: ["ocpp1.6", "ocpp2.0.1"],
});
const browser = new BrowserOCPPClient({
  identity: "CP",
  endpoint: "ws://localhost",
  protocols: ["ocpp1.6", "ocpp2.0.1"],
});

// ── E1: an enum member names the action as its string does ─────────────────

const notATimestamp = Date.now();
route.handle(Action.Heartbeat, () => ({ currentTime: new Date().toISOString() }));
route.handle("ocpp1.6", Action.Heartbeat, () => ({ currentTime: "" }));
// @ts-expect-error The answer is still checked: currentTime is a string.
route.handle(Action.Heartbeat, () => ({ currentTime: notATimestamp }));

cp16.handle(Action.Reset, ({ params }) => {
  expectTypeOf(params).toEqualTypeOf<OCPP16.ResetRequest>();
  return { status: "Accepted" };
});
// @ts-expect-error "Maybe" is no reset status.
cp16.handle(Action.Reset, () => ({ status: "Maybe" }));
browser.handle("ocpp2.0.1", Action.Reset, () => ({ status: "Scheduled" }));

// ── E2: in a handler for every version, `protocol` narrows `params` ────────

route.handle("StatusNotification", (ctx) => {
  expectTypeOf(ctx.method).toEqualTypeOf<"StatusNotification">();
  expectTypeOf(ctx.client.identity).toEqualTypeOf<string>();
  if (ctx.protocol === "ocpp1.6") {
    // The version's request, plus other versions' fields as optional never (UX1).
    expectTypeOf(ctx.params).toExtend<OCPP16.StatusNotificationRequest>();
    expectTypeOf<OCPP16.StatusNotificationRequest>().toExtend<typeof ctx.params>();
  } else {
    expectTypeOf(ctx.params).toExtend<OCPP201.StatusNotificationRequest | OCPP21.StatusNotificationRequest>();
    expectTypeOf<OCPP201.StatusNotificationRequest | OCPP21.StatusNotificationRequest>().toExtend<typeof ctx.params>();
  }
  return {};
});

multi.handle("Reset", (ctx) => {
  if (ctx.protocol === "ocpp2.0.1") {
    expectTypeOf(ctx.params).toExtend<OCPP201.ResetRequest>();
    expectTypeOf<OCPP201.ResetRequest>().toExtend<typeof ctx.params>();
  } else {
    expectTypeOf(ctx.params).toExtend<OCPP16.ResetRequest>();
    expectTypeOf<OCPP16.ResetRequest>().toExtend<typeof ctx.params>();
  }
  return { status: "Accepted" };
});

browser.handle("Reset", (ctx) => {
  if (ctx.protocol === "ocpp1.6") {
    expectTypeOf(ctx.params).toExtend<OCPP16.ResetRequest>();
    expectTypeOf<OCPP16.ResetRequest>().toExtend<typeof ctx.params>();
  }
  return { status: "Accepted" };
});

// A protocol list known only at runtime keeps `protocol: string | undefined`.
const runtimeProtocols: string[] = ["ocpp1.6"];
const untyped = new OCPPClient({
  identity: "CP",
  endpoint: "ws://localhost",
  protocols: runtimeProtocols,
});
untyped.handle("Heartbeat", (ctx) => {
  expectTypeOf(ctx.protocol).toEqualTypeOf<string | undefined>();
  return { currentTime: "" };
});

// ── E3: a shared handler typed by the library registers without a version ──

const onStatus: HandlerOf<Csms, "StatusNotification"> = (ctx) => {
  if (ctx.protocol === "ocpp1.6") return {};
  expectTypeOf(ctx.params.evseId).toEqualTypeOf<number>();
  return {};
};
route.handle("StatusNotification", onStatus);

const onReset: HandlerOf<"ocpp1.6" | "ocpp2.0.1", "Reset"> = () => ({
  status: "Accepted",
});
multi.handle("Reset", onReset);
browser.handle("Reset", onReset);

// A protocol without types still reaches the handler, with every request.
const custom = new OCPPClient({
  identity: "CP",
  endpoint: "ws://localhost",
  protocols: ["ocpp1.6", "vendor-x"],
});
custom.handle("Heartbeat", (ctx) => {
  expectTypeOf(ctx.protocol).toEqualTypeOf<"ocpp1.6" | "vendor-x">();
  if (ctx.protocol === "ocpp1.6") {
    expectTypeOf(ctx.params).toEqualTypeOf<OCPP16.HeartbeatRequest>();
  }
  return { currentTime: "" };
});

// ── E4: the 1.6 enums have the names OCPP 1.6 §7 gives them ────────────────

expectTypeOf<
  OCPP16.BootNotificationResponse["status"]
>().toEqualTypeOf<OCPP16.RegistrationStatus>();
expectTypeOf<
  OCPP16.StatusNotificationRequest["errorCode"]
>().toEqualTypeOf<OCPP16.ChargePointErrorCode>();
expectTypeOf<OCPP16.IdTagInfo["status"]>().toEqualTypeOf<
  OCPP16.AuthorizationStatus
>();
expectTypeOf<OCPP16.SampledValue["unit"]>().toEqualTypeOf<
  OCPP16.UnitOfMeasure | undefined
>();
