/** JSON values, as payloads and sessions carry them. */

/** A JSON object: OCPP params and responses on the wire. */
export type JsonObject = { [key: string]: JsonValue };
// ─── Event Adapter Interface ─────────────────────────────────────

/** A value that survives a JSON round-trip unchanged. */
export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

declare const emptyObjectKey: unique symbol;

/**
 * The payload of a message whose schema has no fields, such as OCPP 1.6's
 * `HeartbeatRequest`. It takes `{}`, an empty interface and
 * `Record<string, never>`, and rejects a key, a number or a string.
 *
 * A weak type: its one key is a symbol no value can have, so TypeScript
 * checks that a value shares no keys with it rather than none at all.
 */
export type EmptyObject = { [emptyObjectKey]?: never };
