// The CLI's prompts. With `--yes` each takes the answer Enter would give,
// without asking, so a command runs in CI with no terminal.
import * as p from "@clack/prompts";

let assumeYes = false;

/** `--yes`: every prompt after this takes its default without asking. */
export function setAssumeYes(on: boolean): void {
  assumeYes = on;
}

function answered<T>(message: string, value: T, shown: string): T {
  p.log.info(`${message} ${shown} (--yes)`);
  return value;
}

export async function text(options: p.TextOptions): ReturnType<typeof p.text> {
  if (!assumeYes) return p.text(options);
  const value = options.initialValue || options.defaultValue || "";
  const problem =
    typeof options.validate === "function"
      ? options.validate(value)
      : undefined;
  if (problem !== undefined) {
    const reason = problem instanceof Error ? problem.message : problem;
    throw new Error(
      `--yes: "${options.message}" has no usable default (${reason}); pass it as an option`,
    );
  }
  return answered(options.message, value, value || "(empty)");
}

export async function select<Value>(
  options: p.SelectOptions<Value>,
): ReturnType<typeof p.select<Value>> {
  if (!assumeYes) return p.select(options);
  const chosen =
    options.options.find((o) => o.value === options.initialValue) ??
    options.options[0];
  if (!chosen) throw new Error(`--yes: "${options.message}" has no options`);
  return answered(
    options.message,
    chosen.value,
    chosen.label ?? String(chosen.value),
  );
}

export async function confirm(
  options: p.ConfirmOptions,
): ReturnType<typeof p.confirm> {
  if (!assumeYes) return p.confirm(options);
  const value = options.initialValue ?? true;
  return answered(options.message, value, value ? "yes" : "no");
}

export async function multiselect<Value>(
  options: p.MultiSelectOptions<Value>,
): ReturnType<typeof p.multiselect<Value>> {
  if (!assumeYes) return p.multiselect(options);
  const values = [...(options.initialValues ?? [])];
  if (values.length === 0 && options.required !== false) {
    throw new Error(
      `--yes: "${options.message}" has no default; pass it as an option`,
    );
  }
  return answered(options.message, values, values.map(String).join(", "));
}
