#!/usr/bin/env node
/**
 * verify-dist.js
 *
 * Fails the build if any file referenced by package.json "exports", "bin",
 * "main", "module" or "types" is missing from dist/.
 *
 * Guards against silent publishes of an incomplete dist (e.g. a missing
 * subpath .d.ts, which makes TypeScript consumers fall back to `any`).
 *
 * Also fails if a published .d.ts imports another package's subpath, which
 * moduleResolution node10 cannot resolve, or default-imports a package typed
 * with `export =`, which needs esModuleInterop.
 */

const { existsSync, readdirSync, readFileSync } = require("node:fs");
const { dirname, join, resolve } = require("node:path");

const pkgDir = resolve(__dirname, "..");
const pkg = require(join(pkgDir, "package.json"));

const expected = new Set();

const collect = (value) => {
  if (typeof value === "string") {
    if (value.startsWith("./")) expected.add(value.slice(2));
    return;
  }
  if (value && typeof value === "object") {
    for (const nested of Object.values(value)) collect(nested);
  }
};

collect(pkg.exports);
collect(pkg.bin);
for (const field of ["main", "module", "types"]) {
  if (pkg[field]) expected.add(pkg[field].replace(/^\.\//, ""));
}

const missing = [...expected].filter((rel) => !existsSync(join(pkgDir, rel)));

if (missing.length > 0) {
  console.error(
    `\nverify-dist: ${missing.length} file(s) declared in package.json are missing from the build:`,
  );
  for (const rel of missing) console.error(`  - ${rel}`);
  console.error("");
  process.exit(1);
}

// T3: under moduleResolution node10, the default for `module: commonjs` before
// TypeScript 6, a subpath of another package ("voltlog-io/client") does not
// resolve, so a declaration importing one fails for users with skipLibCheck
// off. This package's own subpaths resolve through typesVersions.
const ownSubpaths = new Set(Object.keys(pkg.typesVersions?.["*"] ?? {}));
const declarationFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return declarationFiles(path);
    return entry.name.endsWith(".d.ts") ? [path] : [];
  });
// E3: a default import of a package typed with `export =` (`ws`, through
// @types/ws) fails with TS1259 for users without esModuleInterop.
const findPackageDir = (name) => {
  for (let dir = pkgDir; ; dir = dirname(dir)) {
    const candidate = join(dir, "node_modules", name);
    if (existsSync(join(candidate, "package.json"))) return candidate;
    if (dirname(dir) === dir) return undefined;
  }
};
const usesExportAssignment = (name) => {
  const typesName = `@types/${name.replace(/^@([^/]+)\//, "$1__")}`;
  for (const candidate of [name, typesName]) {
    const dir = findPackageDir(candidate);
    if (!dir) continue;
    const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    const entry = manifest.types ?? manifest.typings ?? "index.d.ts";
    if (!existsSync(join(dir, entry))) continue;
    return /^export\s*=/m.test(readFileSync(join(dir, entry), "utf8"));
  }
  throw new Error(`verify-dist: no type declarations found for ${name}`);
};
const unresolvable = [];
const defaultImports = [];
for (const file of declarationFiles(join(pkgDir, "dist"))) {
  const text = readFileSync(file, "utf8");
  for (const [, name] of text.matchAll(
    /^import\s+[\w$]+\s*(?:,\s*\{[^}]*\})?\s+from\s+['"]([^'"./][^'"]*)['"]/gm,
  )) {
    if (usesExportAssignment(name)) {
      defaultImports.push(`${file.slice(pkgDir.length + 1)}: ${name}`);
    }
  }
  for (const [, specifier] of text.matchAll(
    /(?:from|import)\s+['"]([^'"./][^'"]*)['"]/g,
  )) {
    if (specifier.startsWith("node:")) continue;
    const parts = specifier.split("/");
    const nameLength = specifier.startsWith("@") ? 2 : 1;
    const subpath = parts.slice(nameLength).join("/");
    if (subpath === "") continue;
    if (parts[0] === pkg.name && ownSubpaths.has(subpath)) continue;
    unresolvable.push(`${file.slice(pkgDir.length + 1)}: ${specifier}`);
  }
}

if (unresolvable.length > 0) {
  console.error(
    "\nverify-dist: declarations import a package subpath that moduleResolution node10 cannot resolve:",
  );
  for (const line of unresolvable) console.error(`  - ${line}`);
  console.error("");
  process.exit(1);
}

if (defaultImports.length > 0) {
  console.error(
    "\nverify-dist: declarations default-import a package typed with `export =`, which fails without esModuleInterop (TS1259). Use a named import:",
  );
  for (const line of defaultImports) console.error(`  - ${line}`);
  console.error("");
  process.exit(1);
}

console.log(`verify-dist: ok (${expected.size} declared files present)`);
