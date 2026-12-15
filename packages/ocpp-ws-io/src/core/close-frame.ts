/**
 * What a socket's close() accepts. Both `ws` and a browser WebSocket throw on
 * anything else, and close() then never finishes (reports M12 and X8).
 */

/**
 * RFC 6455 §5.5: a control frame carries at most 125 bytes, 2 of them the
 * close code.
 */
export const MAX_CLOSE_REASON_BYTES = 123;

/** The reason cut to 123 UTF-8 bytes, at a character boundary. */
export function fitCloseReason(reason: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(reason).length <= MAX_CLOSE_REASON_BYTES) return reason;
  const chars = Array.from(reason);
  let bytes = 0;
  const firstOver = chars.findIndex((char) => {
    bytes += encoder.encode(char).length;
    return bytes > MAX_CLOSE_REASON_BYTES;
  });
  return chars.slice(0, firstOver).join("");
}

const NORMAL_CLOSURE = 1000;
const FIRST_APPLICATION_CODE = 3000;
const LAST_APPLICATION_CODE = 4999;

/**
 * A code a browser WebSocket accepts in close(): 1000 or 3000-4999 (WHATWG
 * WebSockets, close()). Any other code, 1001 and 1002 included, becomes 1000.
 */
export function browserCloseCode(code: number): number {
  const accepted =
    code === NORMAL_CLOSURE ||
    (code >= FIRST_APPLICATION_CODE && code <= LAST_APPLICATION_CODE);
  return accepted ? code : NORMAL_CLOSURE;
}
