import { TimeoutError } from "../core/errors.js";

/**
 * How long `close()` waits for each adapter step: withdrawing this node's
 * presence, the last presence and session writes, and `disconnect()`.
 */
export const ADAPTER_CLOSE_STEP_MS = 2000;

/**
 * Calls an adapter method and always returns a promise. An adapter may be
 * plain JavaScript that breaks its interface: a method that throws instead of
 * rejecting, or returns a value instead of a promise (report M1, M2). Either
 * becomes a promise here, so a `.catch` chained on the call, and a timer set
 * around it, always see how it ended.
 */
export async function adapterCall<T>(run: () => Promise<T>): Promise<T> {
  return run();
}

/**
 * `adapterCall()` with a deadline: rejects with a TimeoutError if the call
 * has not settled in `timeoutMs`. For an adapter whose broker connection hangs
 * with no socket timeout (report M3, M4). The call is abandoned, not
 * cancelled; the race keeps its late rejection handled.
 */
export async function adapterCallWithin<T>(
  run: () => Promise<T>,
  timeoutMs: number,
  what: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new TimeoutError(
            `Adapter ${what} did not settle within ${timeoutMs}ms`,
          ),
        ),
      timeoutMs,
    );
    timer.unref?.();
  });
  try {
    return await Promise.race([adapterCall(run), deadline]);
  } finally {
    clearTimeout(timer);
  }
}
