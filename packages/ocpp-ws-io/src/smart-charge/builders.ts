/**
 * Version-specific ChargingProfile builder helpers.
 *
 * The engine produces library-agnostic `SessionProfile` objects (raw kW/W/A numbers).
 * Use these builders in your dispatcher to convert them into the correct
 * OCPP version-specific `SetChargingProfile` payload.
 *
 * OCPP Charging Profile differences by version:
 *   - 1.6:   `chargingProfileId`, `ChargePointMaxProfile`, single `chargingSchedule` object
 *   - 2.0.1: `id`, `ChargingStationMaxProfile`, `chargingSchedule` is an ARRAY,
 *             transactionId is a string, new `salesTariff` field
 *   - 2.1:   extends 2.0.1 with ISO 15118-20 V2G discharge profiles (`dischargeLimit`)
 *             and `powerTolerance` on the schedule
 */

import { floorToPlaces } from "./rounding.js";
import type { SessionProfile } from "./types.js";

/** 1.6 has `multipleOf: 0.1` on these, and 2.0.1 "accepts at most one digit fraction". */
const SCHEMA_DECIMALS = 1;

/**
 * Round a 1.6 or 2.0.1 limit or minChargingRate down to one decimal (report
 * M11). Down for the limit keeps the sessions under the grid cap. Down for
 * minChargingRate too: a session the engine gave exactly its minimum keeps
 * limit >= minChargingRate, which a charger may otherwise treat as a rate
 * too low to charge at.
 */
function floorToTenth(value: number): number {
  return floorToPlaces(value, SCHEMA_DECIMALS);
}

function floorToTenthOrUndefined(
  value: number | undefined,
): number | undefined {
  return value === undefined ? undefined : floorToTenth(value);
}

// ─────────────────────────────────────────────────────────────────────────────
// Shared helper types
// ─────────────────────────────────────────────────────────────────────────────

/** A manually-defined schedule period (for multi-period profiles). */
export interface ManualSchedulePeriod {
  /** Offset in seconds from schedule start. First entry must be 0. */
  startPeriod: number;
  /** Power limit in the chosen `rateUnit` (W or A). */
  limit: number;
  numberPhases?: 1 | 2 | 3;
}

// ─────────────────────────────────────────────────────────────────────────────
// OCPP 1.6 ChargingProfile
// ─────────────────────────────────────────────────────────────────────────────

export interface Ocpp16ChargingProfile {
  chargingProfileId: number;
  transactionId?: number;
  stackLevel: number;
  chargingProfilePurpose:
    | "ChargePointMaxProfile"
    | "TxDefaultProfile"
    | "TxProfile";
  chargingProfileKind: "Absolute" | "Recurring" | "Relative";
  recurrencyKind?: "Daily" | "Weekly";
  validFrom?: string;
  validTo?: string;
  chargingSchedule: Ocpp16ChargingSchedule;
}

export interface Ocpp16ChargingSchedule {
  duration?: number;
  startSchedule?: string;
  chargingRateUnit: "W" | "A";
  chargingSchedulePeriod: Ocpp16ChargingSchedulePeriod[];
  minChargingRate?: number;
}

export interface Ocpp16ChargingSchedulePeriod {
  startPeriod: number;
  limit: number;
  numberPhases?: 1 | 2 | 3;
}

/** Options for the OCPP 1.6 profile builder */
export interface Ocpp16ProfileOptions {
  profileId?: number | undefined;
  stackLevel?: number | undefined;
  purpose?: Ocpp16ChargingProfile["chargingProfilePurpose"] | undefined;
  /** Rate unit — defaults to 'W' */
  rateUnit?: "W" | "A" | undefined;
  numberPhases?: 1 | 2 | 3 | undefined;
  /**
   * Override with custom multi-period schedule.
   * If not provided, a single period is built from the sessionProfile's limit.
   * Limits in the periods array are used AS-IS (not converted by rateUnit).
   *
   * @example
   * // 22kW for 1h, then 7kW until full
   * periods: [
   *   { startPeriod: 0,    limit: 22000, numberPhases: 3 },
   *   { startPeriod: 3600, limit: 7000,  numberPhases: 3 },
   * ]
   */
  periods?: ManualSchedulePeriod[] | undefined;
}

/**
 * Build an OCPP **1.6** `CsChargingProfiles` object from a `SessionProfile`.
 *
 * Pass the result as `csChargingProfiles` inside `SetChargingProfile`. The
 * `limit` and `minChargingRate` it computes are rounded down to one decimal,
 * as the 1.6 schema requires (`multipleOf: 0.1`); `periods` are sent as given.
 *
 * @example
 * ```typescript
 * dispatcher: async ({ clientId, connectorId, sessionProfile }) => {
 *   const profile = buildOcpp16Profile(sessionProfile);
 *   await server.safeSendToClient(clientId, 'ocpp1.6', 'SetChargingProfile', {
 *     connectorId,
 *     csChargingProfiles: profile,
 *   });
 * }
 * ```
 */
// Default profile-id counters are seeded from the clock so a CSMS restart
// does not reuse ids 1, 2, 3… and silently replace profiles still persisted
// on chargers (OCPP replaces profiles on id match). Pass `options.profileId`
// for full control over id assignment.
const idSeed = () => Date.now() % 2_000_000_000;
let ocpp16IdCounter = idSeed();

export function buildOcpp16Profile(
  sessionProfile: SessionProfile,
  options: Ocpp16ProfileOptions = {},
): Ocpp16ChargingProfile {
  const rateUnit = options.rateUnit ?? "W";
  // Phase count follows the session the engine computed amps for, unless
  // explicitly overridden — `allocatedAmpsPerPhase` was derived from
  // `sessionProfile.phases`, so the period must declare the same count.
  const numberPhases = options.numberPhases ?? sessionProfile.phases;
  const limit = floorToTenth(
    rateUnit === "W"
      ? sessionProfile.allocatedW
      : sessionProfile.allocatedAmpsPerPhase,
  );

  const minChargingRate = floorToTenthOrUndefined(
    sessionProfile.minChargeRateKw > 0
      ? rateUnit === "W"
        ? sessionProfile.minChargeRateKw * 1000
        : (sessionProfile.minChargeRateKw * 1000) /
          (numberPhases * (sessionProfile.voltageV || 230))
      : undefined,
  );

  const periods: Ocpp16ChargingSchedulePeriod[] = options.periods
    ? options.periods.map((p) => ({ ...p }))
    : [{ startPeriod: 0, limit, numberPhases }];

  return {
    chargingProfileId: options.profileId ?? ocpp16IdCounter++,
    ...(typeof sessionProfile.transactionId === "number"
      ? { transactionId: sessionProfile.transactionId }
      : {}),
    stackLevel: options.stackLevel ?? 0,
    chargingProfilePurpose: options.purpose ?? "TxProfile",
    chargingProfileKind: "Absolute",
    chargingSchedule: {
      chargingRateUnit: rateUnit,
      chargingSchedulePeriod: periods,
      ...(minChargingRate !== undefined ? { minChargingRate } : {}),
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// OCPP 2.0.1 ChargingProfile
// ─────────────────────────────────────────────────────────────────────────────

export interface Ocpp201ChargingProfile {
  /** In 2.0.1 this is `id` (not `chargingProfileId`) */
  id: number;
  transactionId?: string; // string in 2.0.1 (not integer like 1.6)
  stackLevel: number;
  chargingProfilePurpose:
    | "ChargingStationExternalConstraints"
    | "ChargingStationMaxProfile"
    | "TxDefaultProfile"
    | "TxProfile";
  chargingProfileKind: "Absolute" | "Recurring" | "Relative";
  recurrencyKind?: "Daily" | "Weekly";
  validFrom?: string;
  validTo?: string;
  /** In 2.0.1+, chargingSchedule is an ARRAY (supports multiple tariff tiers) */
  chargingSchedule: Ocpp201ChargingSchedule[];
}

export interface Ocpp201ChargingSchedule {
  id: number;
  startSchedule?: string;
  duration?: number;
  chargingRateUnit: "W" | "A";
  chargingSchedulePeriod: Ocpp201ChargingSchedulePeriod[];
  minChargingRate?: number;
}

export interface Ocpp201ChargingSchedulePeriod {
  startPeriod: number;
  limit: number;
  /** Phase count. Defaults to 3. */
  numberPhases?: 1 | 2 | 3;
  /** Which phase to use for single-phase charging. L1=1, L2=2, L3=3 */
  phaseToUse?: 1 | 2 | 3;
}

/** Options for the OCPP 2.0.1 profile builder */
export interface Ocpp201ProfileOptions {
  profileId?: number | undefined;
  stackLevel?: number | undefined;
  purpose?: Ocpp201ChargingProfile["chargingProfilePurpose"] | undefined;
  rateUnit?: "W" | "A" | undefined;
  numberPhases?: 1 | 2 | 3 | undefined;
  /**
   * Override with custom multi-period schedule.
   * @example
   * // Charge at 22kW for 2h, then 11kW for 4h
   * periods: [
   *   { startPeriod: 0,    limit: 22000, numberPhases: 3 },
   *   { startPeriod: 7200, limit: 11000, numberPhases: 3 },
   * ]
   */
  periods?: ManualSchedulePeriod[] | undefined;
}

/**
 * Build an OCPP **2.0.1** `ChargingProfile` object from a `SessionProfile`.
 *
 * Pass the result as `chargingProfile` inside `SetChargingProfile`. The
 * `limit` and `minChargingRate` it computes are rounded down to one decimal,
 * as 2.0.1 accepts at most one digit fraction; `periods` are sent as given.
 * The `evseId` in OCPP 2.0.1 replaces `connectorId` from 1.6.
 *
 * @example
 * ```typescript
 * dispatcher: async ({ clientId, connectorId, sessionProfile }) => {
 *   const profile = buildOcpp201Profile(sessionProfile);
 *   await server.safeSendToClient(clientId, 'ocpp2.0.1', 'SetChargingProfile', {
 *     evseId: connectorId,   // connectorId becomes evseId in 2.0.1
 *     chargingProfile: profile,
 *   });
 * }
 * ```
 */
let ocpp201IdCounter = idSeed();

export function buildOcpp201Profile(
  sessionProfile: SessionProfile,
  options: Ocpp201ProfileOptions = {},
): Ocpp201ChargingProfile {
  const rateUnit = options.rateUnit ?? "W";
  const numberPhases = options.numberPhases ?? sessionProfile.phases;
  const limit = floorToTenth(
    rateUnit === "W"
      ? sessionProfile.allocatedW
      : sessionProfile.allocatedAmpsPerPhase,
  );

  const minChargingRate = floorToTenthOrUndefined(
    sessionProfile.minChargeRateKw > 0
      ? rateUnit === "W"
        ? sessionProfile.minChargeRateKw * 1000
        : (sessionProfile.minChargeRateKw * 1000) /
          (numberPhases * (sessionProfile.voltageV || 230))
      : undefined,
  );

  const periods: Ocpp201ChargingSchedulePeriod[] = options.periods
    ? options.periods.map((p) => ({ ...p }))
    : [{ startPeriod: 0, limit, numberPhases }];

  return {
    id: options.profileId ?? ocpp201IdCounter++,
    transactionId: String(sessionProfile.transactionId),
    stackLevel: options.stackLevel ?? 0,
    chargingProfilePurpose: options.purpose ?? "TxProfile",
    chargingProfileKind: "Absolute",
    chargingSchedule: [
      {
        id: 1,
        chargingRateUnit: rateUnit,
        chargingSchedulePeriod: periods,
        ...(minChargingRate !== undefined ? { minChargingRate } : {}),
      },
    ],
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// OCPP 2.1 ChargingProfile (extends 2.0.1 with V2G discharge)
// ─────────────────────────────────────────────────────────────────────────────

export interface Ocpp21ChargingSchedulePeriod
  extends Ocpp201ChargingSchedulePeriod {
  /**
   * Maximum discharge power (V2G). Negative limit = discharge to grid.
   * Only supported on bidirectional chargers (ISO 15118-20).
   * @example -7400  // discharge at 7.4kW
   */
  dischargeLimit?: number;
  /** EV setpoint (precise target, not just a limit). 2.1 only. */
  setpoint?: number;
  setpointReactive?: number;
}

export interface Ocpp21ChargingSchedule
  extends Omit<Ocpp201ChargingSchedule, "chargingSchedulePeriod"> {
  chargingSchedulePeriod: Ocpp21ChargingSchedulePeriod[];
  /** Optional: power tolerance ±% around the limit. 2.1 only. */
  powerTolerance?: number;
}

export interface Ocpp21ChargingProfile
  extends Omit<Ocpp201ChargingProfile, "chargingSchedule"> {
  chargingSchedule: Ocpp21ChargingSchedule[];
}

/** Options for the OCPP 2.1 profile builder */
export interface Ocpp21ProfileOptions extends Ocpp201ProfileOptions {
  /**
   * V2G discharge limit in Watts (positive number, engine will negate).
   * Only relevant for bidirectional / V2G-capable chargers.
   * @example 7400  // 7.4kW V2G discharge
   */
  dischargeLimitW?: number | undefined;
  /**
   * Manual periods; on 2.1 each may set its own `dischargeLimit`, which
   * `dischargeLimitW` then leaves as it is.
   */
  periods?: (ManualSchedulePeriod & { dischargeLimit?: number })[] | undefined;
}

/**
 * Build an OCPP **2.1** `ChargingProfile` object from a `SessionProfile`.
 *
 * Extends the 2.0.1 profile with optional V2G `dischargeLimit` field
 * for bidirectional charging (ISO 15118-20).
 *
 * @example
 * ```typescript
 * dispatcher: async ({ clientId, connectorId, sessionProfile }) => {
 *   const profile = buildOcpp21Profile(sessionProfile, { dischargeLimitW: 7400 });
 *   await server.safeSendToClient(clientId, 'ocpp2.1', 'SetChargingProfile', {
 *     evseId: connectorId,
 *     chargingProfile: profile,
 *   });
 * }
 * ```
 */
let ocpp21IdCounter = idSeed();

export function buildOcpp21Profile(
  sessionProfile: SessionProfile,
  options: Ocpp21ProfileOptions = {},
): Ocpp21ChargingProfile {
  const rateUnit = options.rateUnit ?? "W";
  const numberPhases = options.numberPhases ?? sessionProfile.phases;
  const limit =
    rateUnit === "W"
      ? sessionProfile.allocatedW
      : sessionProfile.allocatedAmpsPerPhase;

  const minChargingRate =
    sessionProfile.minChargeRateKw > 0
      ? rateUnit === "W"
        ? sessionProfile.minChargeRateKw * 1000
        : (sessionProfile.minChargeRateKw * 1000) /
          (numberPhases * (sessionProfile.voltageV || 230))
      : undefined;

  const dischargeLimit =
    options.dischargeLimitW !== undefined
      ? -Math.abs(options.dischargeLimitW)
      : undefined;

  // dischargeLimitW also applies to user-supplied periods (unless a period
  // already sets its own dischargeLimit) — previously it was silently dropped.
  const periods: Ocpp21ChargingSchedulePeriod[] = options.periods
    ? options.periods.map((p) => ({
        ...p,
        ...(dischargeLimit !== undefined &&
        (p as Ocpp21ChargingSchedulePeriod).dischargeLimit === undefined
          ? { dischargeLimit }
          : {}),
      }))
    : [
        {
          startPeriod: 0,
          limit,
          numberPhases,
          ...(dischargeLimit !== undefined ? { dischargeLimit } : {}),
        },
      ];

  return {
    id: options.profileId ?? ocpp21IdCounter++,
    transactionId: String(sessionProfile.transactionId),
    stackLevel: options.stackLevel ?? 0,
    chargingProfilePurpose: options.purpose ?? "TxProfile",
    chargingProfileKind: "Absolute",
    chargingSchedule: [
      {
        id: 1,
        chargingRateUnit: rateUnit,
        chargingSchedulePeriod: periods,
        ...(minChargingRate !== undefined ? { minChargingRate } : {}),
      },
    ],
  };
}
