import { expectTypeOf } from "vitest";
import { OCPPClient } from "../../src/client/client.js";
import { OCPPServer } from "../../src/server/server.js";
import type { HandlerContextOf } from "../../src/types/handlers.js";
import type { RequestOf, ResponseOf } from "../../src/types/protocol.js";

/**
 * UX1: where several versions meet, each version's payload also lists the
 * fields only the others have, as optional `never`. Editors then suggest every
 * field, while the types stay as safe as before. Compiled by `typecheck`;
 * never run. A line under @ts-expect-error must not compile.
 */
const endpoint = "ws://localhost:9221";
type Boot16 = RequestOf<"ocpp1.6", "BootNotification">;
type Boot201 = RequestOf<"ocpp2.0.1", "BootNotification">;

export async function acrossVersions() {
  const two = new OCPPClient({ identity: "CP1", endpoint, protocols: ["ocpp1.6", "ocpp2.0.1"] });

  two.handle("BootNotification", (ctx) => {
    // A field of one version reads as undefined in the others.
    expectTypeOf(ctx.params.chargePointVendor).toEqualTypeOf<string | undefined>();
    expectTypeOf(ctx.params.chargingStation).toEqualTypeOf<Boot201["chargingStation"] | undefined>();
    if (ctx.protocol === "ocpp1.6") {
      // Narrowing still gives the version's own fields, required ones required.
      expectTypeOf(ctx.params.chargePointVendor).toEqualTypeOf<string>();
      expectTypeOf(ctx.params.chargingStation).toEqualTypeOf<undefined>();
      // Still usable where the version's own request type is expected.
      expectTypeOf(ctx.params).toMatchTypeOf<Boot16>();
    } else {
      expectTypeOf(ctx.params.reason).toEqualTypeOf<Boot201["reason"]>();
    }
    return { status: "Accepted", currentTime: "", interval: 1 };
  });

  // A handler written for the plain union of contexts is still accepted.
  const onBoot = (ctx: HandlerContextOf<"ocpp1.6" | "ocpp2.0.1", "BootNotification">) => {
    void ctx;
    return { status: "Accepted" as const, currentTime: "", interval: 1 };
  };
  two.handle("BootNotification", onBoot);

  // A call's answer: fields of every version, other versions' as undefined.
  const boot = await two.call("BootNotification", { chargePointVendor: "V", chargePointModel: "M" });
  expectTypeOf(boot.status).toEqualTypeOf<"Accepted" | "Pending" | "Rejected">();
  expectTypeOf(boot.statusInfo).toEqualTypeOf<ResponseOf<"ocpp2.0.1", "BootNotification">["statusInfo"] | undefined>();

  // One version: the payload types are exactly that version's, no extra keys.
  const one = new OCPPClient({ identity: "CP1", endpoint, protocols: ["ocpp1.6"] });
  one.handle("BootNotification", (ctx) => {
    expectTypeOf(ctx.params).toEqualTypeOf<Boot16>();
    // @ts-expect-error no 2.0.1 fields on a 1.6-only client
    void ctx.params.chargingStation;
    return { status: "Accepted", currentTime: "", interval: 1 };
  });
  const answer = await one.call("BootNotification", { chargePointVendor: "V", chargePointModel: "M" });
  expectTypeOf(answer).toEqualTypeOf<ResponseOf<"ocpp1.6", "BootNotification">>();

  // A server's connections and routes for several versions.
  const server = new OCPPServer({ protocols: ["ocpp1.6", "ocpp2.0.1"] });
  server.on("client", (client) => {
    client.handle("BootNotification", (ctx) => {
      expectTypeOf(ctx.params.chargePointVendor).toEqualTypeOf<string | undefined>();
      return { status: "Accepted", currentTime: "", interval: 1 };
    });
  });
  server.route("/ocpp/:identity").handle("BootNotification", (ctx) => {
    expectTypeOf(ctx.params.chargePointVendor).toEqualTypeOf<string | undefined>();
    return { status: "Accepted", currentTime: "", interval: 1 };
  });
  const reset = await server.sendToClient("CP1", "Reset", { type: "Hard" });
  expectTypeOf(reset?.statusInfo).toEqualTypeOf<ResponseOf<"ocpp2.0.1", "Reset">["statusInfo"] | undefined>();
}
