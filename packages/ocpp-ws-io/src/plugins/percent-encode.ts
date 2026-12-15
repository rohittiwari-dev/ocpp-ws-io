const HEX_RADIX = 16;
const HEX_DIGITS = 2;

/**
 * Percent-encode `%` and each character of `special` in `value`. The result
 * holds none of them, and `decodeURIComponent` gives `value` back.
 */
export function percentEncode(value: string, special: string): string {
  return Array.from(value, (char) =>
    char === "%" || special.includes(char)
      ? `%${char
          .charCodeAt(0)
          .toString(HEX_RADIX)
          .toUpperCase()
          .padStart(HEX_DIGITS, "0")}`
      : char,
  ).join("");
}
