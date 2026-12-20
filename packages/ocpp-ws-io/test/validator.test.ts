import { describe, it, expect, test } from "vitest";
import { Validator, createValidator } from "../src/core/validation/validator.js";
import { getStandardValidators } from "../src/core/validation/standard-validators.js";

// Minimal JSON schema for testing
const testSchemas = [
  {
    $id: "urn:Heartbeat.req",
    type: "object",
    properties: {},
    additionalProperties: false,
  },
  {
    $id: "urn:Authorize.req",
    type: "object",
    properties: {
      idTag: { type: "string", maxLength: 20 },
    },
    required: ["idTag"],
  },
  {
    $id: "urn:StatusNotification.req",
    type: "object",
    properties: {
      status: { type: "string", enum: ["Available", "Occupied", "Faulted"] },
      connectorId: { type: "integer", minimum: 0, maximum: 10 },
    },
    required: ["status", "connectorId"],
  },
  {
    // Schema without urn: prefix (non-standard)
    $id: "custom/TestAction.req",
    type: "object",
    properties: {
      value: { type: "number" },
    },
  },
];

describe("Validator", () => {
  describe("constructor", () => {
    it("should create a validator with subprotocol name", () => {
      const v = new Validator("ocpp1.6", []);
      expect(v.subprotocol).toBe("ocpp1.6");
    });

    it("should normalize urn: schema IDs during construction", () => {
      const v = new Validator("ocpp1.6", testSchemas);
      // The urn: prefix should be normalized to urn/ internally
      expect(v.hasSchema("urn:Heartbeat.req")).toBe(true);
    });

    it("should handle schemas without urn: prefix", () => {
      const v = new Validator("ocpp1.6", testSchemas);
      expect(v.hasSchema("custom/TestAction.req")).toBe(true);
    });

    // B16: such a schema was either refused by ajv ("URI scheme is
    // malformed.") or registered under an id no lookup uses, so strict mode
    // let invalid payloads through.
    it.each([
      ['"urn:Asasas.req"'],
      ['urn:Asasas.req"'],
      ["urn:Asasas.req "],
      ["URN:Asasas.req"],
      ["urn:"],
    ])("throws for $id %s, which mentions urn: but names no action", (id) => {
      expect(() =>
        createValidator("asasas", [{ $id: id, type: "object" }]),
      ).toThrow(TypeError);
      expect(() =>
        createValidator("asasas", [{ $id: id, type: "object" }]),
      ).toThrow(`schema $id ${JSON.stringify(id)} for "asasas" does not name an action`);
    });

    it("accepts the ids a lookup uses, in every OCPP style", () => {
      const v = createValidator("asasas", [
        { $id: "urn:Asasas.req", type: "object" },
        { $id: "urn:Asasas.conf", type: "object" },
        { $id: "urn:VendorPingRequest", type: "object" },
        { $id: "urn:VendorPingResponse", type: "object" },
        { $id: "urn:VendorNotify", type: "object" },
        { $id: "urn:Vendor_Ping-2.req", type: "object" },
      ]);
      expect(v.hasSchema("urn:Asasas.req")).toBe(true);
      expect(v.hasSchema("urn:VendorPing.conf")).toBe(true);
      expect(v.hasSchema("urn:VendorNotify")).toBe(true);
      expect(v.hasSchema("urn:Vendor_Ping-2.req")).toBe(true);
    });
  });

  describe("validate", () => {
    it("should pass validation for a valid payload", () => {
      const v = new Validator("ocpp1.6", testSchemas);
      expect(() => v.validate("urn:Heartbeat.req", {})).not.toThrow();
    });

    it("should pass validation for valid Authorize payload", () => {
      const v = new Validator("ocpp1.6", testSchemas);
      expect(() =>
        v.validate("urn:Authorize.req", { idTag: "ABC123" }),
      ).not.toThrow();
    });

    it("should skip validation for unknown schema ID", () => {
      const v = new Validator("ocpp1.6", testSchemas);
      // Unknown schema should not throw
      expect(() =>
        v.validate("urn:UnknownAction.req", { anything: true }),
      ).not.toThrow();
    });

    it("should throw OccurrenceConstraintViolation for missing required field", () => {
      const v = new Validator("ocpp1.6", testSchemas);
      expect(() => v.validate("urn:Authorize.req", {})).toThrow(/required/i);
    });

    it("should throw TypeConstraintViolation for wrong type", () => {
      const v = new Validator("ocpp1.6", testSchemas);
      try {
        v.validate("urn:Authorize.req", { idTag: 12345 });
        expect.unreachable("should have thrown");
      } catch (err: unknown) {
        expect((err as { rpcErrorCode: string }).rpcErrorCode).toBe(
          "TypeConstraintViolation",
        );
      }
    });

    it("should throw PropertyConstraintViolation for invalid enum value", () => {
      const v = new Validator("ocpp1.6", testSchemas);
      try {
        v.validate("urn:StatusNotification.req", {
          status: "InvalidStatus",
          connectorId: 1,
        });
        expect.unreachable("should have thrown");
      } catch (err: unknown) {
        expect((err as { rpcErrorCode: string }).rpcErrorCode).toBe(
          "PropertyConstraintViolation",
        );
      }
    });

    it("should throw FormationViolation for value exceeding maxLength (1.6 spelling, M7)", () => {
      const v = new Validator("ocpp1.6", testSchemas);
      try {
        v.validate("urn:Authorize.req", {
          idTag: "A".repeat(25), // exceeds maxLength: 20
        });
        expect.unreachable("should have thrown");
      } catch (err: unknown) {
        expect((err as { rpcErrorCode: string }).rpcErrorCode).toBe(
          "FormationViolation",
        );
      }
    });

    it("should throw OccurenceConstraintViolation for additionalProperties (1.6 spelling)", () => {
      const v = new Validator("ocpp1.6", testSchemas);
      try {
        v.validate("urn:Heartbeat.req", { extraField: "nope" });
        expect.unreachable("should have thrown");
      } catch (err: unknown) {
        // 1.6 Part 4 spells this with one `r` — the typo is the spec's own and
        // is what a 1.6 charge point's error enum contains. Same treatment as
        // FormationViolation in the test above.
        expect((err as { rpcErrorCode: string }).rpcErrorCode).toBe(
          "OccurenceConstraintViolation",
        );
      }
    });

    it("keeps the corrected spelling on 2.0.1", () => {
      const v = new Validator("ocpp2.0.1", testSchemas);
      try {
        v.validate("urn:Heartbeat.req", { extraField: "nope" });
        expect.unreachable("should have thrown");
      } catch (err: unknown) {
        expect((err as { rpcErrorCode: string }).rpcErrorCode).toBe(
          "OccurrenceConstraintViolation",
        );
      }
    });
  });

  describe("hasSchema", () => {
    it("should return true for registered schema with urn: prefix", () => {
      const v = new Validator("ocpp1.6", testSchemas);
      expect(v.hasSchema("urn:Heartbeat.req")).toBe(true);
      expect(v.hasSchema("urn:Authorize.req")).toBe(true);
    });

    it("should return false for unregistered schema", () => {
      const v = new Validator("ocpp1.6", testSchemas);
      expect(v.hasSchema("urn:UnknownAction.req")).toBe(false);
    });

    it("should return true for non-urn schema", () => {
      const v = new Validator("ocpp1.6", testSchemas);
      expect(v.hasSchema("custom/TestAction.req")).toBe(true);
    });
  });

  describe("createValidator", () => {
    it("should create a Validator instance", () => {
      const v = createValidator("ocpp2.0.1", testSchemas);
      expect(v).toBeInstanceOf(Validator);
      expect(v.subprotocol).toBe("ocpp2.0.1");
    });
  });
});

describe("OCPP 2.1 schema ID normalization (C2)", () => {
  test("resolves urn:<Method>.req for 2.1 Request/Response-style ids", () => {
    const v21 = getStandardValidators().find((v) => v.subprotocol === "ocpp2.1")!;
    expect(v21.hasSchema("urn:BootNotification.req")).toBe(true);
    expect(v21.hasSchema("urn:BootNotification.conf")).toBe(true);
  });

  test("2.1 strict validation actually rejects invalid payloads", () => {
    const v21 = getStandardValidators().find((v) => v.subprotocol === "ocpp2.1")!;
    // BootNotificationRequest requires `reason` and `chargingStation`
    expect(() => v21.validate("urn:BootNotification.req", {})).toThrow();
    expect(() =>
      v21.validate("urn:BootNotification.req", {
        reason: "PowerUp",
        chargingStation: { model: "M1", vendorName: "V1" },
      }),
    ).not.toThrow();
  });
});

describe("protocol-aware error codes (M7)", () => {
  test("1.6 format violations use FormationViolation", () => {
    const v16 = getStandardValidators().find(
      (v) => v.subprotocol === "ocpp1.6",
    )!;
    try {
      // chargePointVendor maxLength 20 → FORMAT violation keyword
      v16.validate("urn:BootNotification.req", {
        chargePointVendor: "X".repeat(50),
        chargePointModel: "M",
      });
      expect.unreachable("should have thrown");
    } catch (err: any) {
      expect(err.rpcErrorCode).toBe("FormationViolation");
    }
  });

  test("2.0.1 format violations keep FormatViolation", () => {
    const v201 = getStandardValidators().find(
      (v) => v.subprotocol === "ocpp2.0.1",
    )!;
    try {
      v201.validate("urn:BootNotification.req", {
        reason: "NotARealReason",
        chargingStation: { model: "M", vendorName: "V" },
      });
      expect.unreachable("should have thrown");
    } catch (err: any) {
      expect(["FormatViolation", "PropertyConstraintViolation"]).toContain(
        err.rpcErrorCode,
      );
    }
  });
});

describe("createValidator custom schemas (M8)", () => {
  test("custom schemas are not shadowed by the standard registry", () => {
    getStandardValidators(); // ensure standard ocpp1.6 validator exists first
    const custom = createValidator("ocpp1.6", [
      {
        $id: "urn:MyCustom.req",
        type: "object",
        properties: { x: { type: "number" } },
        required: ["x"],
      },
    ]);
    expect(custom.hasSchema("urn:MyCustom.req")).toBe(true);
    expect(() => custom.validate("urn:MyCustom.req", {})).toThrow();
  });

  test("getStandardValidators still returns cached instances", () => {
    expect(getStandardValidators()[0]).toBe(getStandardValidators()[0]);
  });
});

describe("check() lists every schema problem with its field; schemaFor() returns the schema", () => {
  const v16 = new Validator("ocpp1.6", testSchemas);

  test("a valid payload and an unknown schema both give no issues", () => {
    expect(v16.check("urn:Authorize.req", { idTag: "TAG" })).toEqual([]);
    expect(v16.check("urn:NoSuchAction.req", { anything: true })).toEqual([]);
    expect(v16.hasSchema("urn:NoSuchAction.req")).toBe(false);
  });

  test("every problem is reported, each at its own field, with the 1.6 spelling", () => {
    expect(
      v16.check("urn:StatusNotification.req", {
        status: "Broken",
        connectorId: 99,
      }),
    ).toEqual([
      {
        path: "/status",
        keyword: "enum",
        message: 'must be one of "Available", "Occupied", "Faulted"',
        errorCode: "PropertyConstraintViolation",
      },
      {
        path: "/connectorId",
        keyword: "maximum",
        message: "must be <= 10",
        errorCode: "FormationViolation",
      },
    ]);
  });

  test("a missing required field and a field the schema forbids are named by their own path", () => {
    expect(v16.check("urn:Authorize.req", {})).toEqual([
      {
        path: "/idTag",
        keyword: "required",
        message: "must have required property 'idTag'",
        errorCode: "OccurenceConstraintViolation",
      },
    ]);
    expect(v16.check("urn:Heartbeat.req", { extra: 1 })).toMatchObject([
      { path: "/extra", keyword: "additionalProperties" },
    ]);
  });

  test("a long enum names its first six values and how many more", () => {
    const v = new Validator("ocpp2.0.1", [
      {
        $id: "urn:Many.req",
        type: "object",
        properties: { unit: { enum: ["a", "b", "c", "d", "e", "f", "g", "h"] } },
      },
    ]);
    expect(v.check("urn:Many.req", { unit: "z" })[0]?.message).toBe(
      'must be one of "a", "b", "c", "d", "e", "f" and 2 more',
    );
  });

  test("a key with / or ~ is escaped as a JSON Pointer segment", () => {
    const v = new Validator("ocpp2.0.1", [
      { $id: "urn:Odd.req", type: "object", required: ["a/b", "c~d"] },
    ]);
    expect(v.check("urn:Odd.req", {}).map((issue) => issue.path)).toEqual([
      "/a~1b",
      "/c~0d",
    ]);
  });

  test("the standard 2.0.1 validator uses the 2.0.1 spelling, and validate() still throws", () => {
    const v201 = getStandardValidators().find(
      (validator) => validator.subprotocol === "ocpp2.0.1",
    )!;
    expect(v201.check("urn:Reset.req", {})).toEqual([
      {
        path: "/type",
        keyword: "required",
        message: "must have required property 'type'",
        errorCode: "OccurrenceConstraintViolation",
      },
    ]);
    expect(() => v201.validate("urn:Reset.req", {})).toThrow();
  });

  test("schemaFor() returns a copy named as check() names it, with its definitions", () => {
    const v21 = getStandardValidators().find(
      (validator) => validator.subprotocol === "ocpp2.1",
    )!;
    const schema = v21.schemaFor("urn:Reset.req");
    expect(schema?.$id).toBe("urn:Reset.req");
    expect(schema?.required).toEqual(["type"]);
    expect(schema?.definitions).toBeTypeOf("object");
    expect(v21.schemaFor("urn:NoSuchAction.req")).toBeUndefined();

    // Changing the copy does not change what check() enforces.
    (schema!.required as string[]).length = 0;
    expect(v21.check("urn:Reset.req", {})).toHaveLength(1);
  });
});
