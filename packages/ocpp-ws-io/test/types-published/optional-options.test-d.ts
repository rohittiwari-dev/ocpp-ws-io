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

// K5: the same holds for every other options and config type users pass.
import { RedisAdapter } from "ocpp-ws-io/adapters/redis";
import { attachOcppExpress } from "ocpp-ws-io/express";
import {
  circuitBreakerPlugin,
  rateLimitNotifierPlugin,
  sessionLogPlugin,
  webhookPlugin,
} from "ocpp-ws-io/plugins";
import { SmartChargingEngine } from "ocpp-ws-io/smart-charge";
import { buildOcpp16Profile } from "ocpp-ws-io/smart-charge/builders";

declare const pub: ConstructorParameters<typeof RedisAdapter>[0];
export const flags = new OCPPServer({
  protocols: ["ocpp1.6"],
  rateLimit: { limit: 100, windowMs: 1000, cooldownMs: fromEnv("RL_COOLDOWN") },
  connectionRateLimit: { limit: 10, windowMs: 1000, trustProxy: undefined },
  logging: { enabled: undefined, level: env.LOG_LEVEL ? "debug" : undefined },
});
flags.route("/ocpp/:identity").config({ callTimeoutMs: fromEnv("ROUTE_TIMEOUT") });
flags.plugin(
  circuitBreakerPlugin({ failureThreshold: fromEnv("CB_THRESHOLD") }),
  sessionLogPlugin({ logLevel: undefined }),
  webhookPlugin({ url: "https://example.com", retries: fromEnv("HOOK_RETRIES") }),
  rateLimitNotifierPlugin({ sink: "https://example.com/alerts", cooldownMs: fromEnv("RLN_COOLDOWN") }),
);
export const adapter = new RedisAdapter({ ...pub, prefix: env.REDIS_PREFIX });
export const engine = new SmartChargingEngine({
  siteId: "S1",
  maxGridPowerKw: 100,
  dispatcher: async () => {},
  safetyMarginPct: fromEnv("SAFETY_PCT"),
});
declare const session: Parameters<typeof buildOcpp16Profile>[0];
export const profile = buildOcpp16Profile(session, { stackLevel: fromEnv("STACK") });
declare const http: Parameters<typeof attachOcppExpress>[0];
export const attach = () => attachOcppExpress(http, flags, { upgradePathPrefix: env.PREFIX });
