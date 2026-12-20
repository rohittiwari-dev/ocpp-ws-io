import type { JsonObject, JsonValue } from "./types.js";

/** Deeper than any OCPP schema nests; stops a schema whose `$ref`s loop. */
const MAX_DEPTH = 12;
const REF_PREFIX = "#/";

/** A value each string format in the OCA schemas accepts. example.com is reserved for examples (RFC 2606). */
const FORMAT_PLACEHOLDERS: Record<string, () => string> = {
  "date-time": () => new Date().toISOString(),
  uri: () => "https://example.com/",
};

function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Follows a local `$ref` such as `#/definitions/IdTokenType`; anything else is returned as is. */
function resolve(root: JsonObject, node: JsonObject): JsonObject {
  const ref = node.$ref;
  if (typeof ref !== "string" || !ref.startsWith(REF_PREFIX)) return node;
  const target = ref
    .slice(REF_PREFIX.length)
    .split("/")
    .map((segment) => segment.replaceAll("~1", "/").replaceAll("~0", "~"))
    .reduce<JsonValue | undefined>(
      (current, segment) => (isObject(current) ? current[segment] : undefined),
      root,
    );
  return isObject(target) ? target : node;
}

function placeholder(
  root: JsonObject,
  raw: JsonValue | undefined,
  depth: number,
): JsonValue {
  if (!isObject(raw) || depth > MAX_DEPTH) return null;
  const node = resolve(root, raw);
  if (Array.isArray(node.enum) && node.enum.length > 0)
    return node.enum[0] ?? null;
  if (node.const !== undefined) return node.const;
  const types = Array.isArray(node.type) ? node.type : [node.type];
  const type = types.find((item) => item !== "null");
  if (type === "string")
    return typeof node.format === "string"
      ? (FORMAT_PLACEHOLDERS[node.format]?.() ?? "")
      : "";
  if (type === "integer" || type === "number")
    return typeof node.minimum === "number" ? node.minimum : 0;
  if (type === "boolean") return false;
  // One item, so the template shows its shape. Some 1.6 schemas leave out
  // the minItems the specification gives (chargingSchedulePeriod is 1..*).
  if (type === "array")
    return isObject(node.items)
      ? [placeholder(root, node.items, depth + 1)]
      : [];
  if (type === "object" || isObject(node.properties))
    return required(root, node, depth + 1);
  return null;
}

function required(root: JsonObject, node: JsonObject, depth: number) {
  const properties = isObject(node.properties) ? node.properties : {};
  const names = Array.isArray(node.required) ? node.required : [];
  return Object.fromEntries(
    names
      .filter((name): name is string => typeof name === "string")
      .map((name) => [name, placeholder(root, properties[name], depth)]),
  );
}

/**
 * The payload a schema requires, with a placeholder for each value: the first
 * enum value, the minimum or 0, an empty string, the current time for a
 * `date-time`, `https://example.com/` for a `uri`, one item for an array, and nested required objects filled the
 * same way.
 */
export function requiredTemplate(schema: JsonObject): JsonObject {
  return required(schema, schema, 0);
}
