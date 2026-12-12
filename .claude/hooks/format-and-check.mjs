// PostToolUse (Edit|Write|MultiEdit): format the touched file with Biome, then
// hold new source code to the typing rule in AGENTS.md.
//
// - A new `any` in package source blocks: Claude gets the reason and fixes it.
// - A new `unknown` outside a catch parameter adds a reminder to the context.
// Only what the edit adds is counted, so code already in the file is not
// flagged on every touch.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const biome = join(root, "node_modules", "@biomejs", "biome", "bin", "biome");

const FORMATTABLE = /\.(?:[cm]?[jt]sx?|jsonc?|css)$/;
const TYPED_SOURCE = /^packages\/[^/]+\/src\/(?!generated\/).+\.(?:[cm]?ts|tsx)$/;

const ANY = /(?<![\w$.])any(?![\w$(])/g;
const UNKNOWN = /(?<![\w$.])unknown(?![\w$(])/g;
// `catch (err: unknown)` and `.catch((err: unknown) => …)`: the language
// gives these no other type.
const CATCH_UNKNOWN =
  /(?:\bcatch\s*\(\s*|\.catch\(\s*\(?\s*)[\w$]+\s*:\s*unknown\b/g;

/** Drop comments and string contents, so prose like "any of them" is not counted. */
function codeOnly(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(["'`])(?:\\.|(?!\1)[^\\\n])*\1/g, '""')
    .replace(/\/\/.*$/gm, "");
}

const count = (text, re) => (codeOnly(text).match(re) ?? []).length;
const unknowns = (text) => count(text, UNKNOWN) - count(text, CATCH_UNKNOWN);

function committedText(rel) {
  const r = spawnSync("git", ["show", `HEAD:${rel}`], {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
  });
  return r.status === 0 ? r.stdout : "";
}

/** The text before and after this tool call, as far as the payload tells it. */
function beforeAfter(toolName, toolInput, rel) {
  if (toolName === "Write") {
    return [committedText(rel), toolInput.content ?? ""];
  }
  const edits =
    toolName === "MultiEdit" ? (toolInput.edits ?? []) : [toolInput];
  return [
    edits.map((e) => e.old_string ?? "").join("\n"),
    edits.map((e) => e.new_string ?? "").join("\n"),
  ];
}

function offendingLines(text) {
  return text
    .split("\n")
    .filter((line) => count(line, ANY) > 0)
    .slice(0, 5)
    .map((line) => `  ${line.trim()}`)
    .join("\n");
}

function runBiome(rel) {
  if (!FORMATTABLE.test(rel) || !existsSync(biome)) return "";
  const r = spawnSync(
    process.execPath,
    [
      biome,
      "check",
      "--write",
      "--no-errors-on-unmatched",
      "--files-ignore-unknown=true",
      rel,
    ],
    { cwd: root, encoding: "utf8", timeout: 30_000, windowsHide: true },
  );
  if (r.status === 0) return "";
  const report = `${r.stdout}${r.stderr}`.trim().split("\n").slice(0, 25);
  return `Biome left problems in ${rel} that it cannot fix on its own:\n${report.join("\n")}`;
}

let input = "";
for await (const chunk of process.stdin) input += chunk;

try {
  const payload = JSON.parse(input);
  const toolInput = payload.tool_input ?? {};
  const file = toolInput.file_path;
  if (typeof file !== "string") process.exit(0);
  const rel = relative(root, resolve(file)).replaceAll("\\", "/");
  if (rel.startsWith("..")) process.exit(0);

  const notes = [];
  const biomeNote = runBiome(rel);
  if (biomeNote) notes.push(biomeNote);

  if (TYPED_SOURCE.test(rel)) {
    const [before, after] = beforeAfter(payload.tool_name, toolInput, rel);
    const addedAny = count(after, ANY) - count(before, ANY);
    const addedUnknown = unknowns(after) - unknowns(before);

    if (addedAny > 0) {
      process.stdout.write(
        JSON.stringify({
          decision: "block",
          reason: `AGENTS.md: no \`any\`. This edit to ${rel} adds ${addedAny}:\n${offendingLines(after)}\nUse a named type from packages/ocpp-ws-io/src/types (JsonValue for raw JSON), a generic, or an overload. See .claude/skills/typescript-strict.${notes.length ? `\n\n${notes.join("\n\n")}` : ""}`,
        }),
      );
      process.exit(0);
    }
    if (addedUnknown > 0) {
      notes.push(
        `AGENTS.md asks for named types. This edit to ${rel} adds ${addedUnknown} \`unknown\` outside a catch parameter. Keep \`unknown\` only for data not yet validated at a trust boundary, and narrow it there; otherwise use a type from src/types (JsonValue for wire data). See .claude/skills/typescript-strict.`,
      );
    }
  }

  if (notes.length) {
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "PostToolUse",
          additionalContext: notes.join("\n\n"),
        },
      }),
    );
  }
} catch {
  // A malformed payload or a missing tool must never break the session.
}
