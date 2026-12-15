import type {
  BroadcastBatchResult,
  BroadcastResult,
  JsonValue,
  OCPP16,
  OCPP21,
  OCPP201,
} from "../../src/index.js";
import type { MetricsSnapshot } from "../../src/plugins/metrics.js";

/**
 * BX3: OCPP payloads and the plain result types are JSON values, so they go
 * where a JsonValue is expected (a session, a log line, a REST reply) with
 * no cast. Compiled by `typecheck` (tsconfig.test.json); never run.
 */

declare function store(value: JsonValue): void;

declare const boot16: OCPP16.BootNotificationRequest;
declare const heartbeat16: OCPP16.HeartbeatRequest;
declare const meter16: OCPP16.MeterValuesRequest;
declare const boot201: OCPP201.BootNotificationRequest;
declare const tx201: OCPP201.TransactionEventRequest;
declare const custom201: OCPP201.CustomDataType;
declare const profile21: OCPP21.ChargingProfileType;
declare const stream21: OCPP21.NotifyPeriodicEventStream;

store(boot16);
store(heartbeat16);
store(meter16);
store(boot201);
store(tx201);
store(custom201);
store(profile21);
store(stream21);

declare const broadcast: BroadcastResult;
declare const batch: BroadcastBatchResult;
declare const metrics: MetricsSnapshot;
store(broadcast);
store(batch);
store(metrics);

// A payload is still checked: a field that is not JSON is refused.
// @ts-expect-error a Date is not a JSON value
store({ ...boot201, at: new Date() });
