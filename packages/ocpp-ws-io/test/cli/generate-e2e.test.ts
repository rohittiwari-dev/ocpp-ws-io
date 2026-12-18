import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateProtocolFiles } from "../../src/cli/lib/protocol-files.js";
import type { SchemaEntry } from "../../src/codegen/generator.js";

/**
 * `ocpp generate` end to end: the files it writes for a vendor protocol must
 * compile against the library and type a server and a client using it, and
 * its validator must validate what the types describe.
 */
const libraryDir = fileURLToPath(new URL("../../", import.meta.url));

/** Type-checking the generated files against the library's source is slow. */
const COMPILE_TIMEOUT_MS = 120_000;

const schema: SchemaEntry[] = [
  {
    $id: "urn:VendorPing.req",
    type: "object",
    additionalProperties: false,
    properties: { n: { type: "integer" } },
    required: ["n"],
  },
  {
    $id: "urn:VendorPing.conf",
    type: "object",
    additionalProperties: false,
    properties: { status: { type: "string", enum: ["Accepted", "Rejected"] } },
    required: ["status"],
  },
  // OCPP 2.1 style ids, a shared definition the schema leaves open.
  {
    $id: "urn:VendorConfigRequest",
    type: "object",
    additionalProperties: false,
    definitions: {
      SettingsType: { type: "object", properties: { mode: { type: "string" } } },
    },
    properties: { settings: { $ref: "#/definitions/SettingsType" } },
    required: ["settings"],
  },
  {
    $id: "urn:VendorConfigResponse",
    type: "object",
    additionalProperties: false,
    properties: {},
  },
  // An unconfirmed (SEND) message.
  {
    $id: "urn:VendorNotify",
    type: "object",
    additionalProperties: false,
    properties: { at: { type: "string" } },
    required: ["at"],
  },
];

const usage = `
import { OCPPClient, OCPPServer } from "ocpp-ws-io";
import { vendorProtoValidator } from "./vendorproto.validator.js";

const server = new OCPPServer({
  protocols: ["ocpp2.0.1", "vendor-proto"],
  strictMode: ["vendor-proto"],
  strictModeValidators: [vendorProtoValidator],
  strictModeMethods: ["VendorPing", "VendorNotify", "BootNotification"],
});
server.on("client", (client) => {
  client.handle("vendor-proto", "VendorPing", ({ params }) => ({
    status: params.n > 0 ? "Accepted" : "Rejected",
  }));
  // @ts-expect-error a key the schema does not define
  client.handle("vendor-proto", "VendorPing", () => ({ status: "Accepted", bogus: 1 }));
});

const client = new OCPPClient({
  identity: "CP1",
  endpoint: "ws://localhost:9000",
  protocols: ["vendor-proto"],
  strictMode: true,
  strictModeValidators: [vendorProtoValidator],
});

export async function use(): Promise<void> {
  const res = await client.call("VendorPing", { n: 1 });
  const status: "Accepted" | "Rejected" = res.status;
  void status;
  // @ts-expect-error n is a number
  await client.call("VendorPing", { n: "1" });
  // @ts-expect-error a key the schema does not define
  await client.call("VendorPing", { n: 1, bogus: 1 });
  // The schema leaves SettingsType open: it takes any JSON keys.
  await client.call("VendorConfig", { settings: { mode: "eco", vendorKey: 1 } });
  // A SEND message is sent, never called.
  await client.send("VendorNotify", { at: "2026-10-03T00:00:00Z" });
  // @ts-expect-error a SEND message is not a CALL action
  await client.call("VendorNotify", { at: "" });
}

// @ts-expect-error a validator for a protocol the client does not use
new OCPPClient({ identity: "CP2", endpoint: "ws://localhost:9000", protocols: ["ocpp1.6"], strictMode: true, strictModeValidators: [vendorProtoValidator] });
`;

/** The part of the generated validator this test uses. */
interface GeneratedValidator {
  subprotocol: string;
  validate(schemaId: string, params: object): void;
}

describe("ocpp generate, end to end", () => {
  let dir: string;
  const generated = generateProtocolFiles(schema, "vendor-proto", "vendor.json");

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "ocpp-generate-"));
    generated.files.forEach((content, name) => {
      writeFileSync(join(dir, name), content);
    });
    writeFileSync(join(dir, "usage.ts"), usage);
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("writes the types, the augmentation and the validator", () => {
    expect([...generated.files.keys()]).toEqual([
      "vendorproto.ts",
      "augment.d.ts",
      "vendorproto.validator.ts",
    ]);
    expect(generated.files.get("augment.d.ts")).toContain(
      '    "vendor-proto": VendorProtoSendMethods;',
    );
  });

  it("types a server and a client against the library", () => {
    const config = ts.getParsedCommandLineOfConfigFile(
      join(libraryDir, "tsconfig.json"),
      {},
      {
        ...ts.sys,
        onUnRecoverableConfigFileDiagnostic: (d) => {
          throw new Error(ts.flattenDiagnosticMessageText(d.messageText, "\n"));
        },
      },
    );
    if (!config) throw new Error("the library's tsconfig.json did not parse");
    const program = ts.createProgram(
      [join(dir, "usage.ts"), join(dir, "augment.d.ts")],
      {
        ...config.options,
        noEmit: true,
        rootDir: undefined,
        outDir: undefined,
        paths: { "ocpp-ws-io": [join(libraryDir, "src", "index.ts")] },
      },
    );
    const errors = ts
      .getPreEmitDiagnostics(program)
      .map(
        (d) =>
          `${d.file?.fileName ?? ""}: ${ts.flattenDiagnosticMessageText(d.messageText, "\n")}`,
      );
    expect(errors).toEqual([]);
  }, COMPILE_TIMEOUT_MS);

  it("validates what the types describe", async () => {
    const mod: { vendorProtoValidator: GeneratedValidator } = await import(
      pathToFileURL(join(dir, "vendorproto.validator.ts")).href
    );
    const validator = mod.vendorProtoValidator;
    expect(validator.subprotocol).toBe("vendor-proto");
    validator.validate("urn:VendorPing.req", { n: 1 });
    expect(() => validator.validate("urn:VendorPing.req", { n: "1" })).toThrow();
    expect(() =>
      validator.validate("urn:VendorPing.conf", { status: "Accepted", bogus: 1 }),
    ).toThrow();
    // 2.1 style ids are looked up as .req / .conf; the open object takes any key.
    validator.validate("urn:VendorConfig.req", {
      settings: { mode: "eco", vendorKey: 1 },
    });
  });
});

/**
 * CG1–CG11: vendor schemas with shapes the OCA files do not use must still
 * generate TypeScript that compiles, and types that keep the schema's shape.
 */
describe("ocpp generate, schemas outside the OCA set", () => {
  const obj = (properties: Record<string, SchemaEntry>, extra: Partial<SchemaEntry> = {}): SchemaEntry => ({
    type: "object",
    additionalProperties: false,
    properties,
    ...extra,
  });
  const pair = (name: string, req: SchemaEntry, conf: SchemaEntry = obj({})): SchemaEntry[] => [
    { $id: `urn:${name}.req`, ...req },
    { $id: `urn:${name}.conf`, ...conf },
  ];
  const TUPLE_LENGTH = 2;
  const cases: { name: string; protocol: string; schema: SchemaEntry[]; use: string }[] = [
    {
      name: "CG1",
      protocol: "vendor-cg1",
      schema: pair("my-action", obj({ a: { type: "string" } }, { required: ["a"] })),
      use: `const a: string = ({} as M["my-action"]["request"]).a;`,
    },
    {
      name: "CG2",
      protocol: "vendor-cg2",
      schema: pair("Ping", obj({ meta: obj({ "x-id": { type: "string" } }, { required: ["x-id"] }) }, { required: ["meta"] })),
      use: `const id: string = ({} as M["Ping"]["request"]).meta["x-id"];`,
    },
    {
      name: "CG3",
      protocol: "vendor-cg3",
      schema: pair("Ping", obj({ s: { type: "string", enum: ['a"b', "c\\d"] } }, { required: ["s"] })),
      use: `const s: 'a"b' | "c\\\\d" = ({} as M["Ping"]["request"]).s;`,
    },
    {
      name: "CG5",
      protocol: "vendor-cg5",
      schema: pair("Ping", obj({ f: { $ref: "#/$defs/Foo" } }, { required: ["f"], $defs: { Foo: obj({ n: { type: "number" } }, { required: ["n"] }) } })),
      use: `const n: number = ({} as M["Ping"]["request"]).f.n;`,
    },
    {
      name: "CG6",
      protocol: "vendor-cg6",
      schema: pair("Ping", { $ref: "#/definitions/Req", definitions: { Req: obj({ n: { type: "number" } }, { required: ["n"] }) } }),
      use: `const n: number = ({} as M["Ping"]["request"]).n;`,
    },
    {
      name: "CG7",
      protocol: "vendor-cg7",
      // A closed tuple of two required items, then one that takes more items.
      schema: pair(
        "Ping",
        obj({ t: { type: "array", items: [{ type: "string" }, { type: "number" }], minItems: TUPLE_LENGTH, additionalItems: false } }, { required: ["t"] }),
        obj({ t: { type: "array", items: [{ type: "string" }, { type: "number" }] } }, { required: ["t"] }),
      ),
      use: `import type { JsonValue } from "ocpp-ws-io";\nconst t: [string, number] = ({} as M["Ping"]["request"]).t;\nconst open: [string?, number?, ...JsonValue[]] = ({} as M["Ping"]["response"]).t;\n// @ts-expect-error the second item may be missing\nconst two: [string, number] = ({} as M["Ping"]["response"]).t;`,
    },
    {
      name: "CG8",
      protocol: "vendor-cg8",
      schema: pair("Ping", { allOf: [obj({ a: { type: "string" } }, { required: ["a"] })] }),
      use: `const a: string = ({} as M["Ping"]["request"]).a;`,
    },
    {
      name: "CG9",
      protocol: "vendor-cg9",
      schema: pair("Ping", { type: "object", properties: { a: { type: "string" } }, additionalProperties: { type: "number" } }),
      use: `const r = {} as M["Ping"]["request"];\nconst x: number | string | undefined = r["other"];\n// @ts-expect-error other keys hold numbers\nconst bad: M["Ping"]["request"] = { other: true };`,
    },
    {
      name: "CG10",
      protocol: "vendor-cg10",
      schema: [{ $id: "urn:Vendor_Tick", ...obj({ n: { type: "number" } }) }],
      use: `const k: keyof S = "Vendor_Tick";`,
    },
    {
      name: "CG11",
      protocol: "2custom",
      schema: pair("Ping", obj({})),
      use: "",
    },
  ];

  let dir: string;
  const roots: string[] = [];

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "ocpp-generate-shapes-"));
    cases.forEach((c) => {
      const caseDir = join(dir, c.name);
      mkdirSync(caseDir);
      const { files, version, validatorName } = generateProtocolFiles(c.schema, c.protocol, "vendor.json");
      files.forEach((content, name) => writeFileSync(join(caseDir, name), content));
      const usageFile = join(caseDir, "use.ts");
      writeFileSync(
        usageFile,
        [
          `import type { ${version.mapName} as M, ${version.sendMapName} as S } from "./${version.key}.js";`,
          `import { ${validatorName} } from "./${version.key}.validator.js";`,
          `export type Keep = [M, S, typeof ${validatorName}];`,
          c.use,
          "",
        ].join("\n"),
      );
      roots.push(usageFile);
    });
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("compiles every case, with the schema's types", () => {
    const config = ts.getParsedCommandLineOfConfigFile(join(libraryDir, "tsconfig.json"), {}, {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (d) => {
        throw new Error(ts.flattenDiagnosticMessageText(d.messageText, "\n"));
      },
    });
    if (!config) throw new Error("the library's tsconfig.json did not parse");
    const program = ts.createProgram(roots, {
      ...config.options,
      noEmit: true,
      noUnusedLocals: false,
      rootDir: undefined,
      outDir: undefined,
      paths: { "ocpp-ws-io": [join(libraryDir, "src", "index.ts")] },
    });
    // TypeScript names files with forward slashes: "C:/tmp/x", not "C:\\tmp\\x".
    const ownDir = dir.split("\\").join("/");
    const errors = ts
      .getPreEmitDiagnostics(program)
      .filter((d) => d.file?.fileName.startsWith(ownDir))
      .map((d) => `${d.file?.fileName.slice(dir.length + 1) ?? ""}: ${ts.flattenDiagnosticMessageText(d.messageText, "\n")}`);
    expect(errors).toEqual([]);
  }, COMPILE_TIMEOUT_MS);
});
