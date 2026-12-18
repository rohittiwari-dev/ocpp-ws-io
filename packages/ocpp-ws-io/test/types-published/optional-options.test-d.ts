import { OCPPClient, OCPPServer } from "ocpp-ws-io";

// K3: with exactOptionalPropertyTypes (set in this tsconfig), an option given
// as `undefined` compiles and keeps its default, as it does at run time.

declare const env: Record<string, string | undefined>;
const fromEnv = (name: string) => {
  const value = env[name];
  return value ? Number(value) : undefined;
};

export const server = new OCPPServer({
  protocols: ["ocpp1.6"],
  pingIntervalMs: fromEnv("PING_MS"),
  maxPayloadBytes: fromEnv("MAX_PAYLOAD"),
  logging: undefined,
});
server.reconfigure({ callTimeoutMs: fromEnv("CALL_TIMEOUT_MS") });

export const client = new OCPPClient({
  identity: "CP1",
  endpoint: "ws://localhost:9220",
  protocols: ["ocpp1.6"],
  callTimeoutMs: fromEnv("CALL_TIMEOUT_MS"),
  maxReconnects: fromEnv("MAX_RECONNECTS"),
});

export const reset = () =>
  client.call("Reset", { type: "Soft" }, { timeoutMs: fromEnv("RESET_TIMEOUT_MS") });
export const stop = () =>
  client.close({ timeoutMs: fromEnv("CLOSE_TIMEOUT_MS"), reason: undefined });
