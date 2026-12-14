/** `T` as {@link withoutUndefined} returns it: no member holds undefined. */
export type WithoutUndefined<T> = { [K in keyof T]: Exclude<T[K], undefined> };

/**
 * The options without the ones given as `undefined`, so `undefined` means not
 * set: spread over the defaults it keeps the default, and applied by
 * reconfigure() it leaves the current value. Spreading the options as given
 * let `{ callTimeoutMs: undefined }` replace the default with undefined.
 */
export function withoutUndefined<T extends object>(
  options: T,
): WithoutUndefined<T> {
  const given = { ...options };
  for (const key of Object.keys(given) as Array<keyof T>) {
    if (given[key] === undefined) Reflect.deleteProperty(given, key);
  }
  return given as WithoutUndefined<T>;
}

/**
 * How long a connection must stay up to end the reconnect incident. OCPP-J
 * 2.0.1 §5.3 / 2.1 §5.4 back off "until it has successfully reconnected"; a
 * socket the CSMS closes straight after accepting it (an eviction, a policy
 * close) is not that, or the charger would reconnect at the minimum delay
 * forever and maxReconnects would never be reached.
 */
export const STABLE_CONNECTION_MS = 10_000;

/** The most frames OCPPClient holds while it is not connected, by default. */
export const OUTBOUND_BUFFER_MAX = 1000;

/**
 * Throws a RangeError unless `value` is undefined or a whole number of at
 * least `min`.
 */
export function assertWholeNumber(
  name: string,
  value: number | undefined,
  min: number,
): void {
  if (value === undefined) return;
  if (!Number.isInteger(value) || value < min) {
    throw new RangeError(`${name} must be a whole number of at least ${min}`);
  }
}
