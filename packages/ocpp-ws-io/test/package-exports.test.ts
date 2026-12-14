import { createRequire } from "node:module";
import { describe, expect, test } from "vitest";

const require = createRequire(import.meta.url);

interface PackageJson {
  name: string;
  version: string;
}

describe("package exports", () => {
  test("ocpp-ws-io/package.json resolves, so tools can read the installed version (F1)", () => {
    const pkg = require("ocpp-ws-io/package.json") as PackageJson;
    expect(pkg.name).toBe("ocpp-ws-io");
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+/);
  });
});
