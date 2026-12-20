import Ajv, {
  type Ajv as AjvInstance,
  type ErrorObject,
  type ValidateFunction,
} from "ajv";
import addFormats from "ajv-formats";
import type { JsonObject } from "../../types/json.js";
import type { AnyOCPPProtocol } from "../../types/protocol.js";
import type { ValidationIssue } from "../../types/validation.js";
import { createRPCError } from "../util.js";

// ─── Validation Error Mapping ───────────────────────────────────

/**
 * Maps AJV validation keywords to OCPP-J RPC error codes.
 *
 * Rather than listing each keyword individually, this is organized
 * by the OCPP error category that best describes the validation failure.
 * The mapping is derived from the OCPP-J specification sections on error codes.
 */

/** Keywords indicating the data type itself is wrong */
const TYPE_VIOLATIONS = new Set(["type"]);

/** Keywords indicating a value falls outside allowed bounds or format */
const FORMAT_VIOLATIONS = new Set([
  "maximum",
  "minimum",
  "maxLength",
  "minLength",
  "pattern",
  "format",
  "anyOf",
  "oneOf",
  "not",
  "if",
]);

/** Keywords indicating cardinality / presence constraints are broken */
const OCCURRENCE_VIOLATIONS = new Set([
  "required",
  "maxItems",
  "minItems",
  "maxProperties",
  "minProperties",
  "additionalProperties",
  "additionalItems",
  "exclusiveMaximum",
  "exclusiveMinimum",
  "multipleOf",
]);

/** Keywords indicating a property value is not in the allowed set */
const PROPERTY_VIOLATIONS = new Set(["enum", "const"]);

/**
 * Resolve an AJV keyword to the appropriate OCPP RPC error code.
 */
function keywordToOCPPError(keyword: string): string {
  if (TYPE_VIOLATIONS.has(keyword)) return "TypeConstraintViolation";
  if (OCCURRENCE_VIOLATIONS.has(keyword))
    return "OccurrenceConstraintViolation";
  if (PROPERTY_VIOLATIONS.has(keyword)) return "PropertyConstraintViolation";
  if (FORMAT_VIOLATIONS.has(keyword)) return "FormatViolation";
  // Fallback for any unknown keywords
  return "FormatViolation";
}

// ─── date-time ──────────────────────────────────────────────────

/**
 * `date-time` is by far the most common format in the OCPP schemas — 142 of
 * the 144 format constraints across 1.6, 2.0.1 and 2.1 — and ajv-formats'
 * default implementation dominates validation cost, measured at 85% of the
 * total on a MeterValues carrying twenty timestamps.
 *
 * This replacement is a bounded regex followed by a real calendar check, and
 * accepts exactly what ajv-formats' "full" mode accepts: leap years included
 * (2024-02-29 valid, 2026-02-29 and 1900-02-29 not), leap seconds permitted as
 * RFC 3339 allows, and offsets bounded. ajv-formats' "fast" mode is not used —
 * it admits month 13 and hour 25, which would put unusable timestamps into
 * transaction records.
 */
const DATE_TIME =
  /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:[Zz]|([+-])(\d{2}):(\d{2}))$/;

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function isISODateTime(value: string): boolean {
  const m = DATE_TIME.exec(value);
  if (!m) return false;

  // Groups 1 to 6 are not optional in DATE_TIME, so a match has them.
  const year = +m[1]!;
  const month = +m[2]!;
  const day = +m[3]!;
  if (month < 1 || month > 12) return false;

  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const maxDay = month === 2 && leap ? 29 : DAYS_IN_MONTH[month - 1]!;
  if (day < 1 || day > maxDay) return false;

  if (+m[4]! > 23 || +m[5]! > 59 || +m[6]! > 60) return false;
  // m[8]/m[9] are the numeric offset, present only when the suffix is not Z.
  if (m[8] !== undefined && (+m[8] > 23 || +m[9]! > 59)) return false;

  return true;
}

/** How many schema problems a CALLERROR lists in its details (SM-4, SM-9). */
const MAX_REPORTED_ISSUES = 10;
/**
 * The longest field path a CALLERROR names. A field the schema does not allow
 * is named by the peer, so its name can be as long as the payload.
 */
const MAX_REPORTED_PATH_LENGTH = 120;
/** The longest CALLERROR description a schema failure gets. */
const MAX_DESCRIPTION_LENGTH = 1024;

/** `text` cut to `max` characters, ending in "…" when it was cut. */
function shorten(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** A JSON Pointer segment: `~` and `/` escaped as RFC 6901 says. */
function pointerSegment(key: string): string {
  return key.replaceAll("~", "~0").replaceAll("/", "~1");
}

/**
 * The ajv param naming the field, for the keywords ajv reports at the object
 * that holds the field rather than at the field itself.
 */
const FIELD_PARAM: Record<string, string> = {
  required: "missingProperty",
  additionalProperties: "additionalProperty",
};

/** Where an ajv error is, as a JSON Pointer to the field it is about. */
function issuePath(error: ErrorObject): string {
  const param = FIELD_PARAM[error.keyword];
  const field = param === undefined ? undefined : error.params[param];
  return typeof field === "string"
    ? `${error.instancePath}/${pointerSegment(field)}`
    : error.instancePath;
}

/** How many allowed values an enum issue names before "and N more". */
const MAX_LISTED_VALUES = 6;

/** ajv says "must be equal to one of the allowed values"; this names them. */
function issueMessage(error: ErrorObject): string {
  const allowed = error.params.allowedValues;
  if (error.keyword !== "enum" || !Array.isArray(allowed))
    return error.message ?? `fails "${error.keyword}"`;
  const listed = allowed
    .slice(0, MAX_LISTED_VALUES)
    .map((value) => JSON.stringify(value))
    .join(", ");
  const more = allowed.length - MAX_LISTED_VALUES;
  return more > 0
    ? `must be one of ${listed} and ${more} more`
    : `must be one of ${listed}`;
}

// ─── Validator Class ────────────────────────────────────────────

/**
 * A schema id the client looks a message up by: `urn:` and an action name,
 * ending in `.req` / `.conf` (OCPP 1.6, 2.0.1), `Request` / `Response`
 * (2.1), or nothing (a SEND message).
 */
const ACTION_SCHEMA_ID = /^urn:[A-Za-z0-9_.-]+$/;

/**
 * Throws for an `$id` that mentions `urn:` but names no action, such as
 * `'"urn:Heartbeat.req"'` (quotes inside the string). ajv refuses some of
 * these with "URI scheme is malformed.", naming neither the schema nor the
 * fix; it registers others under an id no lookup uses, so strict mode would
 * let invalid payloads through. An `$id` without `urn:` is left alone: it
 * serves direct `validate()` calls and `$ref`s.
 */
function assertActionSchemaId(subprotocol: string, id: string): void {
  if (!/urn:/i.test(id) || ACTION_SCHEMA_ID.test(id)) return;
  throw new TypeError(
    `schema $id ${JSON.stringify(id)} for "${subprotocol}" does not name an action: ` +
      'use "urn:<Action>.req" and "urn:<Action>.conf", "urn:<Action>Request" and ' +
      '"urn:<Action>Response", or "urn:<Message>" for a SEND message, with no ' +
      "quotes or spaces inside",
  );
}

export interface ValidatorSchema {
  $schema?: string;
  $id?: string;
  [key: string]: unknown;
}

/**
 * Schema validator using AJV for OCPP message validation.
 * Each validator is bound to a specific subprotocol version.
 *
 * E2: Schemas are registered at construction time but compiled lazily
 * on first use, reducing startup time from ~400ms to ~5ms.
 */
export class Validator<S extends string = string> {
  /** The subprotocol this validator checks, such as "ocpp1.6". */
  readonly subprotocol: S;
  /**
   * @internal Typed by the named export: under nodenext, an ES module's
   * default import of ajv is its CommonJS module object, not the class.
   */
  _ajv: AjvInstance;

  constructor(subprotocol: S, schemas: ValidatorSchema[]) {
    this.subprotocol = subprotocol;
    this._ajv = new Ajv({
      allErrors: true,
      strict: false,
      multipleOfPrecision: 4,
    });
    // ajv-formats stays registered so every other format keeps working for
    // user-supplied schemas; only date-time is swapped for the faster
    // equivalent above.
    addFormats(this._ajv);
    this._ajv.addFormat("date-time", isISODateTime);

    // Register schemas without compiling them.
    // AJV's addSchema() stores schemas as-is; compilation (the expensive part)
    // happens lazily when getSchema() is first called for a given $id.
    for (const schema of schemas) {
      if (typeof schema.$id === "string") {
        assertActionSchemaId(subprotocol, schema.$id);
      }
      const normalized = { ...schema };
      if (typeof normalized.$id === "string") {
        // OCPP 2.1 schemas use `urn:<Method>Request` / `urn:<Method>Response`
        // ids while lookups are `urn:<Method>.req` / `urn:<Method>.conf`
        // (the 1.6 / 2.0.1 convention). Normalize so all versions resolve.
        const m = normalized.$id.match(/^urn:(.+?)(Request|Response)$/);
        if (m) {
          normalized.$id = `urn:${m[1]}.${m[2] === "Request" ? "req" : "conf"}`;
        }
        if (normalized.$id.startsWith("urn:")) {
          normalized.$id = normalized.$id.replace("urn:", "urn/");
        }
      }
      this._ajv.addSchema(normalized);
    }
  }

  /**
   * The OCPP error code for a failed schema keyword, as this validator's
   * version spells it.
   */
  private _errorCode(keyword: string): string {
    const code = keywordToOCPPError(keyword);
    // Two of these codes were renamed between 1.6 and 2.0.1, and a charge
    // point's error enum is the version it speaks. Sending the wrong spelling
    // means sending a code the peer does not have.
    if (!this.subprotocol.startsWith("ocpp1.6")) return code;
    // 1.6J names this "FormationViolation"; 2.0.1+ renamed it to
    // "FormatViolation" (report M7).
    if (code === "FormatViolation") return "FormationViolation";
    // 1.6 Part 4 spells this "OccurenceConstraintViolation", with one `r`.
    // The typo is the specification's own and is what 1.6 implementations
    // accept. This fires on every missing required field, which is the most
    // common validation failure there is.
    if (code === "OccurrenceConstraintViolation")
      return "OccurenceConstraintViolation";
    return code;
  }

  /**
   * Normalize a schema ID from OCPP URN format to internal path format.
   */
  private _normalizeSchemaId(schemaId: string): string {
    return schemaId.startsWith("urn:")
      ? schemaId.replace("urn:", "urn/")
      : schemaId;
  }

  /**
   * Validate a payload against a schema identified by its $id.
   * Throws a typed RPCError if validation fails.
   *
   * E2: Schema is compiled on first call to this method (lazy).
   */
  validate(schemaId: string, params: unknown): void {
    const resolvedId = this._normalizeSchemaId(schemaId);
    const validateFn: ValidateFunction | undefined =
      this._ajv.getSchema(resolvedId);

    if (!validateFn) {
      // Schema not found — skip validation (not all actions have schemas)
      return;
    }

    const isValid = validateFn(params);
    if (!isValid && validateFn.errors && validateFn.errors.length > 0) {
      const primaryError = validateFn.errors[0]!;
      // ajv reports every error (allErrors), and the peer chose how many: a
      // 30 KB payload can have thousands. The CALLERROR names the first few
      // and counts the rest, so it stays smaller than the call it answers.
      const listed = validateFn.errors.slice(0, MAX_REPORTED_ISSUES);
      const more = validateFn.errors.length - listed.length;
      const text = this._ajv.errorsText(listed);
      const details: JsonObject = {
        errors: listed.map((error) => ({
          path: shorten(issuePath(error), MAX_REPORTED_PATH_LENGTH),
          keyword: error.keyword,
          message: issueMessage(error),
        })),
      };
      if (more > 0) details.more = more;
      throw createRPCError(
        this._errorCode(primaryError.keyword),
        shorten(
          more > 0 ? `${text}, and ${more} more` : text,
          MAX_DESCRIPTION_LENGTH,
        ),
        details,
      );
    }
  }

  /**
   * Every problem `params` has against the schema `schemaId`, each with the
   * field it is at. Never throws: an empty array means the payload is valid,
   * or no schema has that id (`hasSchema()` tells the two apart).
   *
   * The id names an action as strict mode does: `urn:<Action>.req` for a
   * CALL's params and `urn:<Action>.conf` for its answer, in every version.
   *
   * @example
   * getStandardValidator("ocpp1.6")?.check("urn:Reset.req", { type: "Now" });
   * // [{ path: "/type", keyword: "enum", message: 'must be one of "Hard", "Soft"', errorCode: "PropertyConstraintViolation" }]
   */
  check(schemaId: string, params: unknown): ValidationIssue[] {
    const validateFn = this._ajv.getSchema(this._normalizeSchemaId(schemaId));
    if (!validateFn || validateFn(params)) return [];
    return (validateFn.errors ?? []).map((error) => ({
      path: issuePath(error),
      keyword: error.keyword,
      message: issueMessage(error),
      errorCode: this._errorCode(error.keyword),
    }));
  }

  /**
   * A copy of the schema registered as `schemaId` (named as `check()` names
   * it), or `undefined`. Its `$ref`s point inside it, at `#/definitions/…`.
   */
  schemaFor(schemaId: string): JsonObject | undefined {
    const schema = this._ajv.getSchema(
      this._normalizeSchemaId(schemaId),
    )?.schema;
    if (typeof schema !== "object" || schema === null) return undefined;
    // A JSON copy: the caller cannot change the schema ajv compiled, and
    // anything that is not JSON is left out.
    const copy: JsonObject = JSON.parse(JSON.stringify(schema));
    if (typeof copy.$id === "string" && copy.$id.startsWith("urn/"))
      copy.$id = copy.$id.replace("urn/", "urn:");
    return copy;
  }

  /**
   * Check if a schema exists for the given $id.
   */
  hasSchema(schemaId: string): boolean {
    return !!this._ajv.getSchema(this._normalizeSchemaId(schemaId));
  }
}

/**
 * Create a validator for a specific subprotocol version.
 *
 * The validator keeps the protocol's name in its type (`Validator<"vendor-proto">`),
 * so `strictModeValidators` accept it only where that protocol is configured.
 *
 * Always returns a fresh instance so custom schema sets are never shadowed
 * by previously created validators for the same subprotocol (report M8).
 * Standard validators are cached separately by getStandardValidators().
 */
export function createValidator<S extends AnyOCPPProtocol>(
  subprotocol: S,
  schemas: ValidatorSchema[],
): Validator<S> {
  return new Validator(subprotocol, schemas);
}
