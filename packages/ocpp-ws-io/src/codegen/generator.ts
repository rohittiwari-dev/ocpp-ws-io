// The type generator: OCPP JSON schemas in, TypeScript types out. The
// library's own types (src/generated, through `npm run generate`) and
// `ocpp generate` both come from it.

/** One protocol to write: its schema file, map names and protocol name. */
export interface VersionConfig {
  /** The types file's name, without extension. */
  key: string;
  /** The schema file, named in the types file's header. */
  file: string;
  /** The interface of the CALL actions, the `OCPPMethodMap` entry. */
  mapName: string;
  /** The interface of the SEND messages, the `OCPPSendMethodMap` entry. */
  sendMapName: string;
  /** The subprotocol, such as "vendor-proto". */
  protocol: string;
  /**
   * Names for objects and string enums the schemas define inline, by the
   * property that holds them, such as `{ idTagInfo: "IdTagInfo" }`, or by
   * the type and property, such as `{ "IdTagInfo.status": "AuthorizationStatus" }`.
   * Each becomes a shared type of that name; an array property names its items.
   */
  inlineNames?: Readonly<Record<string, string>>;
  /**
   * Declares the types inside `export declare namespace <name>`, with the two
   * maps also exported by their own names. A bundled `.d.ts` keeps a real
   * namespace, so a consumer that emits declarations can name its types; a
   * module re-exported as a namespace (`export * as`) becomes aliases it cannot.
   */
  namespace?: string;
  /**
   * Declares object types as `type X = { ... }` aliases, not interfaces.
   * TypeScript assigns an alias to an index signature such as JsonValue's,
   * never an interface, so a payload goes where JSON is expected. An open
   * object whose fields are all required then takes `[key: string]:
   * JsonValue`, without `undefined`, so it fits too.
   */
  typeAliases?: boolean;
}

/** A value a schema can list in `enum`. */
type JsonPrimitive = string | number | boolean | null;

export interface SchemaEntry {
  $id?: string;
  type?: string | string[];
  enum?: JsonPrimitive[];
  properties?: Record<string, SchemaEntry>;
  required?: string[];
  definitions?: Record<string, SchemaEntry>;
  /** Draft 2019 and later name the shared definitions `$defs`. */
  $defs?: Record<string, SchemaEntry>;
  /** One schema for every item, or (draft-07) one per position: a tuple. */
  items?: SchemaEntry | SchemaEntry[] | boolean;
  /** Draft 2020: one schema per position. `items` then covers the rest. */
  prefixItems?: SchemaEntry[];
  /** Draft-07: the items past a tuple's positions. `false` allows none. */
  additionalItems?: SchemaEntry | boolean;
  minItems?: number;
  $ref?: string;
  allOf?: SchemaEntry[];
  anyOf?: SchemaEntry[];
  oneOf?: SchemaEntry[];
  additionalProperties?: SchemaEntry | boolean;
  description?: string;
}

/** A CALL action's request and response schemas. */
export interface MethodSchemas {
  request?: SchemaEntry;
  response?: SchemaEntry;
}

/** Options for {@link generateVersionFile}. */
export interface GenerateOptions {
  /**
   * The module the types file imports `JsonValue` from. The default is the
   * library's module that declares it, for its src/generated: not the types
   * index, which re-exports src/generated and would make the two a cycle. A
   * project outside the library names "ocpp-ws-io".
   */
  typesModule?: string;
}

// ── Extract Methods ────────────────────────────────────────────

/**
 * CALL actions by name, from `urn:<Name>.req` / `urn:<Name>.conf` (OCPP 1.6,
 * 2.0.1) or `urn:<Name>Request` / `urn:<Name>Response` (OCPP 2.1).
 */
export function extractMethods(
  schema: SchemaEntry[],
): Map<string, MethodSchemas> {
  const methods = new Map<string, MethodSchemas>();
  const methodNamed = (name: string): MethodSchemas => {
    let method = methods.get(name);
    if (!method) {
      method = {};
      methods.set(name, method);
    }
    return method;
  };

  for (const entry of schema) {
    const id = entry.$id;
    if (!id) continue;

    // OCPP 1.6 / 2.0.1 format: urn:MethodName.req / urn:MethodName.conf
    let match = id.match(/^urn:(.+)\.(req|conf)$/);
    if (match) {
      const [, name, suffix] = match;
      methodNamed(name!)[suffix === "req" ? "request" : "response"] = entry;
      continue;
    }

    // OCPP 2.1 format: urn:MethodNameRequest / urn:MethodNameResponse
    match = id.match(/^urn:(.+)(Request|Response)$/);
    if (match) {
      const [, name, suffix] = match;
      methodNamed(name!)[suffix === "Request" ? "request" : "response"] = entry;
    }
  }

  return methods;
}

/**
 * Unconfirmed (SEND) messages by name, as in OCPP 2.1: a single schema whose
 * id has no request or response suffix, such as `urn:NotifyPeriodicEventStream`.
 */
export function extractSendMethods(
  schema: SchemaEntry[],
): Map<string, SchemaEntry> {
  const sendMethods = new Map<string, SchemaEntry>();
  for (const entry of schema) {
    const id = entry.$id;
    if (!id) continue;
    // Any name the CALL ids allow, as long as it has no suffix of theirs.
    const match = id.match(/^urn:([^.:\s]+)$/);
    if (!match || /(Request|Response)$/.test(match[1]!)) continue;
    sendMethods.set(match[1]!, entry);
  }
  return sendMethods;
}

// ── Open objects ───────────────────────────────────────────────

// JSON Schema allows keys an object does not list unless
// `additionalProperties` is false. Typed methods reject keys the generated
// types do not define, so an open object gets an index signature.
// `undefined` keeps optional properties compatible with the signature.
const OPEN_VALUE = "JsonValue | undefined";

function isOpen(schema: SchemaEntry): boolean {
  return schema.additionalProperties !== false;
}

const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/** A property or map key: as written if it is an identifier, else quoted. */
function propertyKey(name: string): string {
  return IDENTIFIER.test(name) ? name : JSON.stringify(name);
}

/** An enum value as a literal type, with quotes and backslashes escaped. */
function literalType(value: JsonPrimitive): string {
  return typeof value === "string" ? JSON.stringify(value) : String(value);
}

/**
 * A schema, action or protocol name as a type name: each character an
 * identifier cannot hold becomes `_`, and a leading digit gets one before it.
 * `my-action` gives `my_action`; OCA names are identifiers and stay as they are.
 */
export function typeIdentifier(name: string): string {
  const safe = name.replace(/[^A-Za-z0-9_$]/g, "_");
  return /^[0-9]/.test(safe) ? `_${safe}` : safe;
}

/** The type a local `$ref` names: `#/definitions/X` or `#/$defs/X`. */
function refName(ref: string): string {
  return typeIdentifier(ref.replace(/^#\/(?:definitions|\$defs)\//, ""));
}

/** The one schema every item of an array has, if the schema gives one. */
function itemSchema(schema: SchemaEntry): SchemaEntry | undefined {
  const { items } = schema;
  return typeof items === "object" && !Array.isArray(items) ? items : undefined;
}

/** `A | B`, in parentheses when more than one, for use inside another type. */
function grouped(types: string[], separator: " | " | " & "): string {
  return types.length > 1 ? `(${types.join(separator)})` : types[0]!;
}

/**
 * The value of an object's index signature. An open object takes any JSON
 * value; one whose `additionalProperties` is a schema takes that type. Either
 * way the signature must also cover the named properties (TS2411), and
 * `undefined` when one is optional.
 */
function indexValue(
  schema: SchemaEntry,
  definitions: Map<string, SchemaEntry>,
  allowUndefined: boolean,
): string {
  const extra = schema.additionalProperties;
  if (typeof extra !== "object") {
    return allowUndefined ? OPEN_VALUE : "JsonValue";
  }
  const types = [
    jsonSchemaToTS(extra, definitions),
    ...Object.values(schema.properties ?? {}).map((ps) =>
      jsonSchemaToTS(ps, definitions),
    ),
  ];
  if (allowUndefined) types.push("undefined");
  return [...new Set(types)].join(" | ");
}

/**
 * A tuple from per-position schemas (draft-07 `items: [...]`, draft 2020
 * `prefixItems`). Positions past `minItems` are optional, and a tuple takes
 * more items unless the schema says it does not.
 */
function tupleType(
  positions: SchemaEntry[],
  rest: SchemaEntry | boolean | undefined,
  minItems: number,
  definitions: Map<string, SchemaEntry>,
): string {
  const elements = positions.map(
    (s, i) => `${jsonSchemaToTS(s, definitions)}${i < minItems ? "" : "?"}`,
  );
  if (rest !== false) {
    const restType =
      typeof rest === "object"
        ? jsonSchemaToTS(rest, definitions)
        : "JsonValue";
    const needsParens = restType.includes("|") || restType.includes("{");
    elements.push(`...${needsParens ? `(${restType})` : restType}[]`);
  }
  return `[${elements.join(", ")}]`;
}

// ── JSON Schema → TypeScript Type ──────────────────────────────

export function jsonSchemaToTS(
  schema: SchemaEntry | undefined,
  definitions: Map<string, SchemaEntry>,
): string {
  // No schema, or no type: any JSON value.
  if (!schema) return "JsonValue";

  // $ref
  if (schema.$ref) return refName(schema.$ref);

  // allOf / anyOf / oneOf
  if (schema.allOf) {
    return grouped(
      schema.allOf.map((s) => jsonSchemaToTS(s, definitions)),
      " & ",
    );
  }
  if (schema.anyOf) {
    return grouped(
      schema.anyOf.map((s) => jsonSchemaToTS(s, definitions)),
      " | ",
    );
  }
  if (schema.oneOf) {
    return grouped(
      schema.oneOf.map((s) => jsonSchemaToTS(s, definitions)),
      " | ",
    );
  }

  // enum
  if (schema.enum) return schema.enum.map(literalType).join(" | ");

  const type = schema.type;

  // Array of types (e.g., ["string", "null"])
  if (Array.isArray(type)) {
    return type
      .map((t) => {
        if (t === "null") return "null";
        return jsonSchemaToTS({ ...schema, type: t }, definitions);
      })
      .join(" | ");
  }

  if (type === "string") return "string";
  if (type === "integer" || type === "number") return "number";
  if (type === "boolean") return "boolean";
  if (type === "null") return "null";

  if (type === "array") {
    const minItems = schema.minItems ?? 0;
    if (schema.prefixItems) {
      return tupleType(
        schema.prefixItems,
        schema.items as SchemaEntry | boolean | undefined,
        minItems,
        definitions,
      );
    }
    if (Array.isArray(schema.items)) {
      return tupleType(
        schema.items,
        schema.additionalItems,
        minItems,
        definitions,
      );
    }
    if (schema.items === false) return "[]";
    if (typeof schema.items === "object") {
      const itemType = jsonSchemaToTS(schema.items, definitions);
      const needsParens = itemType.includes("|") || itemType.includes("{");
      return needsParens ? `(${itemType})[]` : `${itemType}[]`;
    }
    return "JsonValue[]";
  }

  if (type === "object") {
    // A closed object with no fields takes only `{}`: an empty object type
    // would take any value but null and undefined, a number included.
    if (!isOpen(schema) && Object.keys(schema.properties || {}).length === 0) {
      return "EmptyObject";
    }
    if (schema.properties) {
      const required = new Set(schema.required || []);
      const props = Object.entries(schema.properties).map(([name, ps]) => {
        const opt = required.has(name) ? "" : "?";
        return `${propertyKey(name)}${opt}: ${jsonSchemaToTS(ps, definitions)}`;
      });
      if (isOpen(schema)) {
        props.push(`[key: string]: ${indexValue(schema, definitions, true)}`);
      }
      return `{ ${props.join("; ")} }`;
    }
    if (
      schema.additionalProperties &&
      typeof schema.additionalProperties === "object"
    ) {
      return `Record<string, ${jsonSchemaToTS(
        schema.additionalProperties,
        definitions,
      )}>`;
    }
    if (schema.additionalProperties === false) return "EmptyObject";
    return `{ [key: string]: ${OPEN_VALUE} }`;
  }

  return "JsonValue";
}

// ── Named inline objects ───────────────────────────────────────

/**
 * Moves each inline object or string enum held by a property in `names`
 * into a shared definition of that name, so schemas that define their types
 * inline, as OCPP 1.6's do, still give them names. `owner` is the name of
 * the type that holds `schema`'s properties. The property's type is
 * unchanged.
 */
function nameInlineObjects(
  schema: SchemaEntry,
  names: Readonly<Record<string, string>>,
  definitions: Map<string, SchemaEntry>,
  owner: string,
): SchemaEntry {
  const items = itemSchema(schema);
  if (schema.type === "array" && items) {
    return {
      ...schema,
      items: nameInlineObjects(items, names, definitions, owner),
    };
  }
  if (!schema.properties) return schema;
  const properties: Record<string, SchemaEntry> = {};
  for (const [prop, propSchema] of Object.entries(schema.properties)) {
    const name = names[`${owner}.${prop}`] ?? names[prop];
    const inner = nameInlineObjects(
      propSchema,
      names,
      definitions,
      name ?? owner,
    );
    properties[prop] =
      name === undefined ? inner : defineNamed(name, inner, definitions);
  }
  return { ...schema, properties };
}

/** The object or enum, or an array's items, as a reference to `name`. */
function defineNamed(
  name: string,
  schema: SchemaEntry,
  definitions: Map<string, SchemaEntry>,
): SchemaEntry {
  const items = itemSchema(schema);
  if (schema.type === "array" && items) {
    return { ...schema, items: defineNamed(name, items, definitions) };
  }
  const isObject = schema.type === "object" && schema.properties;
  if (!isObject && !schema.enum) return schema;
  const existing = definitions.get(name);
  if (!existing) {
    definitions.set(name, schema);
  } else if (
    jsonSchemaToTS(existing, definitions) !==
    jsonSchemaToTS(schema, definitions)
  ) {
    throw new Error(`${name} would name two different types`);
  }
  return { $ref: `#/definitions/${name}` };
}

function nameMethodObjects(
  method: string,
  schemas: MethodSchemas,
  names: Readonly<Record<string, string>>,
  definitions: Map<string, SchemaEntry>,
): MethodSchemas {
  const named: MethodSchemas = {};
  if (schemas.request) {
    named.request = nameInlineObjects(
      schemas.request,
      names,
      definitions,
      `${method}Request`,
    );
  }
  if (schemas.response) {
    named.response = nameInlineObjects(
      schemas.response,
      names,
      definitions,
      `${method}Response`,
    );
  }
  return named;
}

// ── Generate Named Type ────────────────────────────────────────

function generateNamedType(
  name: string,
  schema: SchemaEntry,
  definitions: Map<string, SchemaEntry>,
  asAlias: boolean,
): string[] {
  if (schema.type === "string" && schema.enum) {
    return [
      `export type ${name} = ${schema.enum.map(literalType).join(" | ")};`,
    ];
  }
  if (schema.type === "object") {
    return generateInterface(name, schema, definitions, asAlias);
  }
  return [`export type ${name} = ${jsonSchemaToTS(schema, definitions)};`];
}

// ── Generate Interface ─────────────────────────────────────────

function generateInterface(
  name: string,
  schema: SchemaEntry,
  definitions: Map<string, SchemaEntry>,
  asAlias = false,
): string[] {
  // A schema that is a reference or a combination, with no fields of its
  // own, is the type it describes.
  if (
    !schema.properties &&
    (schema.$ref || schema.allOf || schema.anyOf || schema.oneOf)
  ) {
    return [`export type ${name} = ${jsonSchemaToTS(schema, definitions)};`];
  }
  const lines: string[] = [];
  // As in jsonSchemaToTS: a closed interface with no fields takes only `{}`.
  const emptyClosed =
    !isOpen(schema) && Object.keys(schema.properties || {}).length === 0;
  if (asAlias && emptyClosed) {
    return [`export type ${name} = EmptyObject;`];
  }
  const base = emptyClosed ? " extends EmptyObject" : "";
  lines.push(
    asAlias ? `export type ${name} = {` : `export interface ${name}${base} {`,
  );

  const required = new Set(schema.required || []);
  if (schema.properties) {
    for (const [propName, propSchema] of Object.entries(schema.properties)) {
      const opt = required.has(propName) ? "" : "?";
      const tsType = jsonSchemaToTS(propSchema, definitions);
      lines.push(`  ${propertyKey(propName)}${opt}: ${tsType};`);
    }
  }
  if (isOpen(schema)) {
    // `undefined` is there for optional fields (TS2411); without any, an
    // alias leaves it out so the object is a JsonValue.
    const allRequired = Object.keys(schema.properties || {}).every((key) =>
      required.has(key),
    );
    const value = indexValue(schema, definitions, !(asAlias && allRequired));
    lines.push(`  [key: string]: ${value};`);
  }

  lines.push(asAlias ? "};" : "}");
  return lines;
}

// ── Named Definitions ──────────────────────────────────────────

/**
 * Every named type of one protocol: the definitions its schemas share, then
 * the inline objects and enums `inlineNames` names. Also gives the methods,
 * with those inline types as references to their names.
 */
function namedDefinitions(
  version: VersionConfig,
  schemaMethods: Map<string, MethodSchemas>,
  sendMethods: Map<string, SchemaEntry>,
): {
  definitions: Map<string, SchemaEntry>;
  methods: Map<string, MethodSchemas>;
} {
  const definitions = new Map<string, SchemaEntry>();
  const entryGroups = [
    ...[...schemaMethods.values()].map((s) => [s.request, s.response]),
    ...[...sendMethods.values()].map((entry) => [entry]),
  ];
  for (const entries of entryGroups) {
    for (const entry of entries) {
      const shared = { ...entry?.definitions, ...entry?.$defs };
      for (const [defName, defSchema] of Object.entries(shared)) {
        // Use first occurrence (schemas often duplicate definitions)
        const name = typeIdentifier(defName);
        if (!definitions.has(name)) definitions.set(name, defSchema);
      }
    }
  }

  const { inlineNames } = version;
  const methods = inlineNames
    ? new Map(
        [...schemaMethods].map(([name, schemas]) => [
          name,
          nameMethodObjects(name, schemas, inlineNames, definitions),
        ]),
      )
    : schemaMethods;
  return { definitions, methods };
}

// ── Generate Enum Values ───────────────────────────────────────

/**
 * The values of each named string enum of one protocol, as the frozen object
 * `<namespace>Enums` of frozen lists, in schema order. Each list is typed by
 * its enum through the version's namespace, so code can check input against
 * it before using the input as that enum.
 */
export function generateEnumsFile(
  version: VersionConfig,
  schemaMethods: Map<string, MethodSchemas>,
  sendMethods: Map<string, SchemaEntry> = new Map(),
): string {
  const ns = version.namespace;
  if (!ns) throw new Error(`${version.key}: enum values need a namespace`);
  const { definitions } = namedDefinitions(version, schemaMethods, sendMethods);
  const entries = [...definitions].flatMap(([name, schema]) =>
    schema.type === "string" && schema.enum
      ? [
          `  ${name}: Object.freeze<${ns}.${name}[]>([${schema.enum
            .map((value) => JSON.stringify(value))
            .join(", ")}]),`,
        ]
      : [],
  );
  return [
    `// Auto-generated from ${version.file} — DO NOT EDIT`,
    "/* eslint-disable */",
    "",
    `import type { ${ns} } from "./${version.key}.js";`,
    "",
    "/**",
    ` * The values of each named enum of ${version.protocol}, in schema order.`,
    " * Each list is frozen and typed by its enum.",
    " */",
    `export const ${ns}Enums = Object.freeze({`,
    ...entries,
    "});",
    "",
  ].join("\n");
}

// ── Generate Version File ──────────────────────────────────────

/**
 * The types of one protocol: shared definitions, each CALL action's request
 * and response, the CALL map and the SEND map.
 */
export function generateVersionFile(
  version: VersionConfig,
  schemaMethods: Map<string, MethodSchemas>,
  sendMethods: Map<string, SchemaEntry> = new Map(),
  options: GenerateOptions = {},
): string {
  const lines: string[] = [];
  lines.push(
    `// Auto-generated from ${version.file} — DO NOT EDIT`,
    "/* eslint-disable */",
    "",
  );

  const { definitions: allDefinitions, methods } = namedDefinitions(
    version,
    schemaMethods,
    sendMethods,
  );
  const asAlias = version.typeAliases === true;

  // Shared types
  if (allDefinitions.size > 0) {
    lines.push("// ═══ Shared Types ═══", "");
    for (const [defName, defSchema] of allDefinitions) {
      lines.push(
        ...generateNamedType(defName, defSchema, allDefinitions, asAlias),
        "",
      );
    }
  }

  // Method types
  lines.push("// ═══ Method Types ═══", "");
  for (const [methodName, schemas] of methods) {
    const typeName = typeIdentifier(methodName);
    if (schemas.request) {
      lines.push(
        ...generateInterface(
          `${typeName}Request`,
          schemas.request,
          allDefinitions,
          asAlias,
        ),
        "",
      );
    }
    if (schemas.response) {
      lines.push(
        ...generateInterface(
          `${typeName}Response`,
          schemas.response,
          allDefinitions,
          asAlias,
        ),
        "",
      );
    }
  }

  // The two maps. With a namespace they stay top-level interfaces that reach
  // the types through it, so module augmentation (`interface OCPP16Methods
  // { VendorPing: ... }`) still merges into them.
  const q = version.namespace ? `${version.namespace}.` : "";
  const methodMap = [
    "// ═══ Method Map ═══",
    "",
    `export interface ${version.mapName} {`,
    ...[...methods].map(([methodName, schemas]) => {
      const typeName = typeIdentifier(methodName);
      const req = schemas.request ? `${q}${typeName}Request` : "EmptyObject";
      const res = schemas.response ? `${q}${typeName}Response` : "EmptyObject";
      return `  ${propertyKey(methodName)}: { request: ${req}; response: ${res} };`;
    }),
    "}",
    "",
  ];

  // Unconfirmed (SEND) messages get their own map so call() cannot send them
  // as a CALL and send() cannot send a CALL action.
  const sendHeading = [
    "// ═══ SEND Message Map (unconfirmed, no response) ═══",
    "",
  ];
  const sendTypes = [...sendMethods].flatMap(([name, entry]) => [
    ...generateInterface(typeIdentifier(name), entry, allDefinitions, asAlias),
    "",
  ]);
  const sendMap =
    sendMethods.size === 0
      ? [`export type ${version.sendMapName} = Record<never, never>;`, ""]
      : [
          `export interface ${version.sendMapName} {`,
          ...[...sendMethods.keys()].map(
            (name) =>
              `  ${propertyKey(name)}: { request: ${q}${typeIdentifier(name)} };`,
          ),
          "}",
          "",
        ];

  if (version.namespace) {
    wrapInNamespace(lines, sendTypes, version);
    lines.push(...methodMap, ...sendHeading, ...sendMap);
  } else {
    lines.push(...methodMap, ...sendHeading, ...sendTypes, ...sendMap);
  }

  // Open objects and untyped fields use JsonValue, and fieldless payloads
  // EmptyObject, from the library's types.
  const body = lines.join("\n");
  const used = ["EmptyObject", "JsonValue"].filter((t) =>
    new RegExp(`\\b${t}\\b`).test(body),
  );
  if (used.length === 0) return body;
  const [first, second, ...rest] = lines;
  const typesModule = options.typesModule ?? "../types/json.js";
  return [
    first,
    second,
    `import type { ${used.join(", ")} } from "${typesModule}";`,
    ...rest,
  ].join("\n");
}

/**
 * Moves the types after the file header (the "DO NOT EDIT" note, the lint
 * comment, a blank line) into `export declare namespace`. The namespace
 * also names the two maps, as `export type * as` did, through aliases at
 * the top level: inside it, `OCPP16Methods` would name itself.
 */
function wrapInNamespace(
  lines: string[],
  sendTypes: string[],
  version: VersionConfig,
): void {
  const { namespace: name, mapName, sendMapName } = version;
  const body = [...lines.splice(3), ...sendTypes];
  while (body.at(-1) === "") body.pop();
  lines.push(
    `export declare namespace ${name} {`,
    ...body.map((line) => (line === "" ? line : `  ${line}`)),
    "",
    `  export type ${mapName} = ${mapName}Map;`,
    `  export type ${sendMapName} = ${sendMapName}Map;`,
    "}",
    "",
    `type ${mapName}Map = ${mapName};`,
    `type ${sendMapName}Map = ${sendMapName};`,
    "",
  );
}
