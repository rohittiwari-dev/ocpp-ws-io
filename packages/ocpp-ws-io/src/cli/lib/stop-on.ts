/** Milliseconds in a second, for durations given in seconds. */
const MS_PER_SECOND = 1000;

/**
 * Ends a long-running command once: on Ctrl+C, on SIGTERM (what `timeout`
 * and process managers send), or after `durationSec` when it is set. Every
 * way runs the same `finish`, so each writes the report and prints the final
 * counts. Returns a function that ends the run now.
 */
export function stopOn(
  finish: () => Promise<void> | void,
  durationSec?: number,
): () => void {
  let done = false;
  let timer: NodeJS.Timeout | undefined;
  const end = (): void => {
    if (done) return;
    done = true;
    process.removeListener("SIGINT", end);
    process.removeListener("SIGTERM", end);
    if (timer) clearTimeout(timer);
    void finish();
  };
  process.on("SIGINT", end);
  process.on("SIGTERM", end);
  if (durationSec !== undefined) {
    timer = setTimeout(end, durationSec * MS_PER_SECOND);
  }
  return end;
}

/**
 * The `--duration` value in seconds: undefined when not given, an error
 * message when it is not a positive number.
 */
export function parseDuration(
  value: number | string | undefined,
): { seconds: number | undefined } | { error: string } {
  if (value === undefined || value === "") return { seconds: undefined };
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return {
      error: `--duration must be a positive number of seconds, got ${String(value)}`,
    };
  }
  return { seconds };
}
