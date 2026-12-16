import type { JsonDiffEntry, JsonObject, JsonValue } from "@/types";

/**
 * A key that reads as `a.key`. Matches "limit", "_id", "$ref"; rejects "a-b",
 * "1st", "two words".
 * https://regex101.com/?regex=%5E%5BA-Za-z_%24%5D%5B%5Cw%24%5D*%24&testString=limit%0A_id%0A%24ref%0Aa-b%0A1st%0Atwo%20words&flags=gm&flavor=javascript
 */
const PLAIN_KEY = /^[A-Za-z_$][\w$]*$/;

function isObject(value: JsonValue): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function child(path: string, key: string): string {
  if (PLAIN_KEY.test(key)) return path ? `${path}.${key}` : key;
  return `${path}[${JSON.stringify(key)}]`;
}

function pair(
  before: JsonValue | undefined,
  after: JsonValue | undefined,
  path: string,
): JsonDiffEntry[] {
  if (before === undefined)
    return after === undefined ? [] : [{ kind: "added", path, after }];
  if (after === undefined) return [{ kind: "removed", path, before }];
  return walk(before, after, path);
}

function walk(
  before: JsonValue,
  after: JsonValue,
  path: string,
): JsonDiffEntry[] {
  if (before === after) return [];
  if (isObject(before) && isObject(after))
    return [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .sort()
      .flatMap((key) => pair(before[key], after[key], child(path, key)));
  if (Array.isArray(before) && Array.isArray(after))
    return Array.from(
      { length: Math.max(before.length, after.length) },
      (_, index) => pair(before[index], after[index], `${path}[${index}]`),
    ).flat();
  return [{ kind: "changed", path, before, after }];
}

/**
 * Every difference between two JSON values, object keys in sorted order and
 * array items by position. An object or array that differs only inside is
 * reported by its innermost differences, not as a whole.
 */
export function diffJson(
  before: JsonValue | undefined,
  after: JsonValue | undefined,
): JsonDiffEntry[] {
  return pair(before, after, "");
}

/**
 * A JSON Pointer such as `/chargingSchedule/0/limit`, written as the diff
 * writes paths: `chargingSchedule[0].limit`. `""` stays `""`.
 */
export function pointerToPath(pointer: string): string {
  return pointer
    .split("/")
    .slice(1)
    .map((segment) => segment.replaceAll("~1", "/").replaceAll("~0", "~"))
    .reduce(
      (path, segment) =>
        String(Number(segment)) === segment
          ? `${path}[${segment}]`
          : child(path, segment),
      "",
    );
}
