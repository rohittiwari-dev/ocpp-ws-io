import { SecurityProfile } from "ocpp-ws-io";
import { config, ocppEndpoint } from "../config.js";

/**
 * What every simulated charger shares: profile 1 Basic Auth, a tenant in the
 * query, calls queued while offline, schema checks both ways.
 * @see https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/api-reference#clientoptions
 */
export function stationOptions(identity: string) {
  return {
    identity,
    endpoint: ocppEndpoint,
    securityProfile: SecurityProfile.BASIC_AUTH,
    password: config.chargerPassword,
    query: { tenant: "demo" },
    offlineQueue: true,
    strictMode: true,
    logging: false,
  } as const;
}

/** Meter values every 15 s while a transaction runs. */
export const METER_INTERVAL_MS = 15_000;
