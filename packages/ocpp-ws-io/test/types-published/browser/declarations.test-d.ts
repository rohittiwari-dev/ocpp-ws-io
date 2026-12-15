import type { BrowserOCPPClient } from "ocpp-ws-io/browser";

// BX6: the browser entry's payload types, exported from a consumer that emits
// declarations (see ../declarations.test-d.ts).

declare const v201: BrowserOCPPClient<"ocpp2.0.1">;

export const reset201 = () => v201.call("Reset", { type: "OnIdle" });
