import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { runTest } from "../../src/cli/commands/test.js";
import * as ask from "../../src/cli/lib/prompt.js";
import { OCPPServer } from "../../src/server/server.js";

/** Run with console and stdout muted; the CLI draws to the terminal. */
async function quietly<T>(run: () => Promise<T>): Promise<T> {
  const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    return await run();
  } finally {
    write.mockRestore();
    log.mockRestore();
  }
}

afterEach(() => ask.setAssumeYes(false));

describe("--yes (F3)", () => {
  test("each prompt takes the answer Enter would give", async () => {
    ask.setAssumeYes(true);
    await quietly(async () => {
      expect(await ask.text({ message: "Endpoint", initialValue: "ws://x" })).toBe("ws://x");
      expect(await ask.text({ message: "Optional" })).toBe("");
      expect(
        await ask.select({
          message: "Suite",
          options: [
            { value: "a", label: "A" },
            { value: "b", label: "B" },
          ],
        }),
      ).toBe("a");
      expect(
        await ask.select({
          message: "Suite",
          options: [
            { value: "a", label: "A" },
            { value: "b", label: "B" },
          ],
          initialValue: "b",
        }),
      ).toBe("b");
      expect(await ask.confirm({ message: "Report?", initialValue: false })).toBe(false);
      expect(await ask.confirm({ message: "Go?" })).toBe(true);
      expect(
        await ask.multiselect({
          message: "Domains",
          options: [{ value: "x" }, { value: "y" }],
          initialValues: ["x", "y"],
        }),
      ).toEqual(["x", "y"]);
    });
  });

  test("a prompt with no usable default fails, naming it", async () => {
    ask.setAssumeYes(true);
    await quietly(async () => {
      await expect(
        ask.text({
          message: "Endpoint",
          validate: (v) => (v ? undefined : "Endpoint is required"),
        }),
      ).rejects.toThrow('"Endpoint" has no usable default (Endpoint is required)');
      await expect(
        ask.multiselect({ message: "Domains", options: [{ value: "x" }] }),
      ).rejects.toThrow('"Domains" has no default');
    });
  });

  test("ocpp test runs to the end with no terminal input", async () => {
    const server = new OCPPServer({ protocols: ["ocpp1.6"], logging: false });
    const port = ((await server.listen(0)).address() as AddressInfo).port;
    const before = process.exitCode;
    const reportDir = mkdtempSync(join(tmpdir(), "ocpp-yes-"));
    ask.setAssumeYes(true);
    try {
      // Identity and protocol are left to their defaults.
      await quietly(() =>
        runTest({
          endpoint: `ws://127.0.0.1:${port}`,
          suite: "transport",
          report: "json",
          reportDir,
        }),
      );
      expect(readdirSync(reportDir)).toHaveLength(1);
    } finally {
      process.exitCode = before;
      await server.close({ force: true });
      rmSync(reportDir, { recursive: true, force: true });
    }
  }, 30_000);
});
