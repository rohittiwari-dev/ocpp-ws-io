/** Decimals the engine keeps in kW, W and amps. */
const ALLOCATION_DECIMALS = 2;

/**
 * Significant digits kept before flooring. Float error, as in
 * 2.3 * 100 = 229.99999999999997, sits past the 12th digit, so it is dropped
 * and a value already on the decimal grid keeps its value.
 */
const SIGNIFICANT_DIGITS = 12;

const DECIMAL_BASE = 10;

/** Round `value` down to `places` decimals, ignoring float error. */
export function floorToPlaces(value: number, places: number): number {
  const scale = DECIMAL_BASE ** places;
  const scaled = Number((value * scale).toPrecision(SIGNIFICANT_DIGITS));
  return Math.floor(scaled) / scale;
}

/**
 * An engine allocation in kW, W or amps: not negative, rounded down to two
 * decimals so rounding never takes the site over its grid limit.
 */
export function floorAllocation(value: number): number {
  return floorToPlaces(Math.max(0, value), ALLOCATION_DECIMALS);
}
