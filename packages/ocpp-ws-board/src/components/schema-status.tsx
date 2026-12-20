import { IconAlertTriangle, IconCircleCheck } from "@tabler/icons-react";
import { pointerToPath } from "@/lib/json-diff";
import type { CommandValidation } from "@/types/operations";

/** What the Command Center shows under the payload about the OCA schema. */
export function SchemaStatus({
  check,
  protocol,
  method,
}: {
  check: CommandValidation | null;
  protocol: string | undefined;
  method: string;
}) {
  if (!protocol)
    return (
      <p className="schema-status" aria-live="polite">
        Pick a charger to check the payload against its OCPP version.
      </p>
    );
  if (!check) return null;
  if (!check.known)
    return (
      <p className="schema-status" aria-live="polite">
        No built-in {protocol} schema for {method}. The charger checks it.
      </p>
    );
  if (check.issues.length === 0)
    return (
      <p className="schema-status is-ok" aria-live="polite">
        <IconCircleCheck size={14} aria-hidden="true" />
        Matches the {protocol} schema for {method}.
      </p>
    );
  return (
    <div className="schema-status is-issues" aria-live="polite">
      <p>
        <IconAlertTriangle size={14} aria-hidden="true" />
        {check.issues.length === 1
          ? "1 problem"
          : `${check.issues.length} problems`}{" "}
        against the {protocol} schema. You can still send it, for example to see
        how the charger answers.
      </p>
      <ul>
        {check.issues.map((issue) => (
          <li key={`${issue.path} ${issue.keyword} ${issue.message}`}>
            <code>{pointerToPath(issue.path) || "payload"}</code>{" "}
            <span>{issue.message}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
