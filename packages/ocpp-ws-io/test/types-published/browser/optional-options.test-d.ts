import { BrowserOCPPClient } from "ocpp-ws-io/browser";

// K3: see ../optional-options.test-d.ts.

declare const settings: { timeoutMs?: number | undefined; retries?: number | undefined };

export const client = new BrowserOCPPClient({
  identity: "CP1",
  endpoint: "ws://localhost:9220",
  protocols: ["ocpp2.0.1"],
  callTimeoutMs: settings.timeoutMs,
  maxReconnects: undefined,
});

export const reset = () =>
  client.call("Reset", { type: "OnIdle" }, { timeoutMs: settings.timeoutMs, retries: settings.retries });
export const stop = () => client.close({ code: undefined, timeoutMs: settings.timeoutMs });
