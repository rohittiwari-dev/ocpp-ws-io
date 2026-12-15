import type { IncomingMessage, ServerResponse } from "node:http";
import type { JsonObject, JsonValue } from "ocpp-ws-io";

const MAX_BODY_BYTES = 64 * 1024;

/** Reads a JSON object body. Anything else, or over 64 KB, is an empty object. */
export async function readJsonBody(req: IncomingMessage): Promise<JsonObject> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    size += buffer.length;
    if (size > MAX_BODY_BYTES) return {};
    chunks.push(buffer);
  }
  if (size === 0) return {};
  try {
    const parsed: JsonValue = JSON.parse(
      Buffer.concat(chunks).toString("utf8"),
    );
    return isJsonObject(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function isJsonObject(value: JsonValue): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A string field, or the fallback. */
export function stringField(
  body: JsonObject,
  key: string,
  fallback: string,
): string {
  const value = body[key];
  return typeof value === "string" ? value : fallback;
}

/** A whole-number field, or the fallback. */
export function intField(
  body: JsonObject,
  key: string,
  fallback: number,
): number {
  const value = body[key];
  return typeof value === "number" && Number.isInteger(value)
    ? value
    : fallback;
}

/** A field that must be one of `allowed`, or the fallback. */
export function oneOf<const T extends string>(
  body: JsonObject,
  key: string,
  allowed: readonly T[],
  fallback: T,
): T {
  const value = body[key];
  return allowed.find((item) => item === value) ?? fallback;
}

// BX3: OCPP payloads and the library's result types are interfaces, which JsonValue
// does not accept, so this takes any value JSON.stringify can write.
export function sendJson<T>(
  res: ServerResponse,
  status: number,
  data: T,
): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data, null, 2));
}
