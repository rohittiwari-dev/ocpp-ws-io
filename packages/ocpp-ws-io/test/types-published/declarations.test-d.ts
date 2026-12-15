import type { OCPPClient, OCPPRouter, RouteHandlerOf } from "ocpp-ws-io";

// A consumer that emits declarations (a library, a composite project) must be
// able to export what the package infers. This tsconfig sets `declaration`,
// so a type the package cannot name here fails with TS4023 or TS2883.

declare const v16: OCPPClient<"ocpp1.6">;
declare const v201: OCPPClient<"ocpp2.0.1">;
declare const v21: OCPPClient<"ocpp2.1">;

// BX6: every version's payload types.
export const reset16 = () => v16.call("Reset", { type: "Soft" });
export const reset201 = () => v201.call("Reset", { type: "OnIdle" });
export const reset21 = () => v21.call("Reset", { type: "OnIdle" });
export const boot16 = () =>
  v16.call("BootNotification", { chargePointVendor: "A", chargePointModel: "B" });

// BX1: a route handler that needs the connection, typed by name and exported.
export const start16: RouteHandlerOf<
  "ocpp1.6",
  "StartTransaction",
  "ocpp1.6" | "ocpp2.0.1"
> = ({ client }) => ({
  transactionId: 1,
  idTagInfo: { status: client.identity ? "Accepted" : "Invalid" },
});
declare const route: OCPPRouter<"ocpp1.6" | "ocpp2.0.1">;
route.handle("ocpp1.6", "StartTransaction", start16);
