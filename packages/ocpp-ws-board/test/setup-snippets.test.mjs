import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const boardRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(boardRoot, "package.json"));
const IMPORT = /^import [\s\S]*?from "([^"]+)";$/gm;

function readSnippets() {
  const source = readFileSync(
    join(boardRoot, "src/routes/integrations.tsx"),
    "utf8",
  );
  const start = source.indexOf("const SETUP_SNIPPETS = {");
  assert.notEqual(start, -1, "SETUP_SNIPPETS is defined");
  const block = source.slice(start, source.indexOf("};", start) + 2);
  return Object.values(
    new Function(block.replace("const SETUP_SNIPPETS =", "return"))(),
  );
}

function typesFor(specifier) {
  const [scope, ...rest] = specifier.split("/");
  const pkgDir = dirname(require.resolve(`${scope}/package.json`));
  const exportsMap = require(`${scope}/package.json`).exports;
  const subpath = rest.length ? `./${rest.join("/")}` : ".";
  const entry = exportsMap[subpath];
  // The snippets are ES modules: the import condition's types when the entry
  // has types per condition, as ocpp-ws-io's do.
  const types = entry?.import?.types ?? entry?.types;
  assert.ok(types, `${specifier} is an exported subpath with types`);
  return join(pkgDir, types).replaceAll("\\", "/");
}

test("the Integrations page setup snippets compile against the published types", () => {
  const snippets = readSnippets();
  const imports = snippets.flatMap((s) => s.match(IMPORT) ?? []);
  const body = snippets.map((s) => s.replace(IMPORT, "")).join("\n");
  const specifiers = [
    ...new Set(imports.map((line) => line.match(/from "([^"]+)"/)[1])),
  ];
  const paths = Object.fromEntries(
    specifiers
      .filter((s) => s !== "ocpp-ws-board")
      .map((s) => [s, [typesFor(s)]]),
  );
  paths["ocpp-ws-board"] = [join(boardRoot, "dist/index.d.ts")];

  const dir = mkdtempSync(join(tmpdir(), "board-snippets-"));
  try {
    writeFileSync(
      join(dir, "snippets.ts"),
      `${[...new Set(imports)].join("\n")}
declare const Bun: { serve(options: { fetch: unknown; port: number }): void };
${body}
export {};
`,
    );
    writeFileSync(
      join(dir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          target: "ES2022",
          module: "ESNext",
          moduleResolution: "Bundler",
          strict: true,
          noEmit: true,
          skipLibCheck: true,
          types: ["node"],
          typeRoots: [
            dirname(dirname(require.resolve("@types/node/package.json"))),
          ],
          paths,
        },
        files: ["snippets.ts"],
      }),
    );
    const tsc = require.resolve("typescript/bin/tsc");
    try {
      execFileSync(process.execPath, [tsc, "-p", join(dir, "tsconfig.json")], {
        encoding: "utf8",
      });
    } catch (error) {
      assert.fail(`Setup snippets do not compile:\n${error.stdout}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
