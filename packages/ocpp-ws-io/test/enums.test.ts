import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { SchemaEntry } from "../src/codegen/generator.js";
import { OCPP16Enums, OCPP201Enums, OCPP21Enums } from "../src/enums/index.js";

const schemaDir = fileURLToPath(
  new URL("../src/core/validation/schemas/", import.meta.url),
);

/** Each enum the schemas of one version define by name, with its values. */
function schemaEnums(file: string): Map<string, SchemaEntry["enum"]> {
  const schemas = JSON.parse(
    readFileSync(join(schemaDir, file), "utf8"),
  ) as SchemaEntry[];
  return new Map(
    schemas.flatMap((schema) =>
      Object.entries(schema.definitions ?? {}).flatMap(([name, def]) =>
        def.enum ? [[name, def.enum] as const] : [],
      ),
    ),
  );
}

/**
 * BX2: the named enums were types only, so code that checked input against
 * one listed its values again, by hand.
 */
describe("BX2: each named enum has its values at runtime", () => {
  it.each([
    ["ocpp1_6.json", OCPP16Enums],
    ["ocpp2_0_1.json", OCPP201Enums],
    ["ocpp2_1.json", OCPP21Enums],
  ] as const)("%s: every enum its schemas define, with their values", (file, enums) => {
    const defined = schemaEnums(file);
    expect(defined.size).toBeGreaterThan(0);
    for (const [name, values] of defined) {
      expect(Object.getOwnPropertyDescriptor(enums, name)?.value).toEqual(values);
    }
  });

  it("names 1.6's inline enums as OCPP 1.6 §7 does", () => {
    expect(OCPP16Enums.MessageTrigger).toEqual([
      "BootNotification",
      "DiagnosticsStatusNotification",
      "FirmwareStatusNotification",
      "Heartbeat",
      "MeterValues",
      "StatusNotification",
    ]);
    expect(OCPP16Enums.RegistrationStatus).toEqual([
      "Accepted",
      "Pending",
      "Rejected",
    ]);
  });

  it("2.1 lists the values it added", () => {
    expect(OCPP21Enums.MessageTriggerEnumType).toContain("CustomTrigger");
    expect(OCPP201Enums.MessageTriggerEnumType).not.toContain("CustomTrigger");
  });

  it("the object and its lists are frozen", () => {
    for (const enums of [OCPP16Enums, OCPP201Enums, OCPP21Enums]) {
      expect(Object.isFrozen(enums)).toBe(true);
      expect(Object.values(enums).every((list) => Object.isFrozen(list))).toBe(
        true,
      );
    }
    expect(() =>
      (OCPP16Enums.MessageTrigger as string[]).push("Unknown"),
    ).toThrow(TypeError);
  });
});
