// PreToolUse (Edit|Write|MultiEdit|NotebookEdit): refuse edits to files that a
// tool owns or that hold secrets, and say what to change instead.
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

const PROTECTED = [
  {
    test: /^packages\/ocpp-ws-io\/src\/generated\//,
    why: "It is generated from the OCPP JSON schemas. Change src/codegen or the schemas in src/core/validation/schemas, then run `node scripts/generate-types.js` in packages/ocpp-ws-io.",
  },
  {
    test: /(^|\/)dist\//,
    why: "It is build output. Change the source and rebuild.",
  },
  {
    test: /^bun\.lock$/,
    why: "It is the lockfile. Change dependencies with `bun add` or `bun remove`, after asking.",
  },
  {
    // .env, .env.local, .env.production; not .env.example.
    test: /(^|\/)\.env(\.(?!example$)[^/]+)?$/,
    why: "It holds secrets. Agents do not read or write it.",
  },
];

let input = "";
for await (const chunk of process.stdin) input += chunk;

try {
  const toolInput = JSON.parse(input).tool_input ?? {};
  const file = toolInput.file_path ?? toolInput.notebook_path;
  if (typeof file === "string") {
    const rel = relative(root, resolve(file)).replaceAll("\\", "/");
    const hit = PROTECTED.find((p) => p.test.test(rel));
    if (hit) {
      process.stdout.write(
        JSON.stringify({
          hookSpecificOutput: {
            hookEventName: "PreToolUse",
            permissionDecision: "deny",
            permissionDecisionReason: `${rel} is protected. ${hit.why}`,
          },
        }),
      );
    }
  }
} catch {
  // A malformed payload must never break the session.
}
