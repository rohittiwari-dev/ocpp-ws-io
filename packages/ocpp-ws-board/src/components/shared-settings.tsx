import { IconPin, IconUsersGroup, IconX } from "@tabler/icons-react";
import { useState } from "react";
import { Status } from "@/components/workspace";
import { saveWorkspace, useWorkspace } from "@/hooks/use-workspace";
import type { WorkspaceSettings } from "@/types";

const MAX_NAME_LENGTH = 60;
const MAX_PINNED = 50;
const MS_PER_SECOND = 1000;
const SHORT_TIMEOUT_MS = 10_000;
const MIDDLE_TIMEOUT_MS = 30_000;
const LONG_TIMEOUT_MS = 60_000;
const MAX_TIMEOUT_MS = 120_000;
const TIMEOUTS = [
  SHORT_TIMEOUT_MS,
  MIDDLE_TIMEOUT_MS,
  LONG_TIMEOUT_MS,
  MAX_TIMEOUT_MS,
];
const TIME_ZONES: { value: WorkspaceSettings["timeZone"]; label: string }[] = [
  { value: "local", label: "Each browser's time zone" },
  { value: "utc", label: "UTC" },
];

/** Settings an operator saves for everyone; a viewer sees them read-only. */
export function SharedSettings({ canOperate }: { canOperate: boolean }) {
  const { settings, loaded } = useWorkspace();
  const [draft, setDraft] = useState<WorkspaceSettings | null>(null);
  const [pin, setPin] = useState("");
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{
    tone: "mint" | "rose";
    text: string;
  } | null>(null);
  const current = draft ?? settings;
  const timeouts = TIMEOUTS.includes(current.commandTimeoutMs)
    ? TIMEOUTS
    : [...TIMEOUTS, current.commandTimeoutMs].sort((a, b) => a - b);

  const change = (patch: Partial<WorkspaceSettings>) => {
    setDraft({ ...current, ...patch });
    setStatus(null);
  };

  const addPin = () => {
    const identity = pin.trim();
    if (!identity || current.pinnedChargers.includes(identity)) return;
    change({ pinnedChargers: [...current.pinnedChargers, identity] });
    setPin("");
  };

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      await saveWorkspace(current);
      setDraft(null);
      setStatus({ tone: "mint", text: "Saved for everyone" });
    } catch (failure) {
      setStatus({
        tone: "rose",
        text:
          failure instanceof Error
            ? failure.message
            : "The settings were not saved.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="settings-section" aria-labelledby="shared-heading">
      <div className="section-heading">
        <div className="flex items-center gap-2">
          <IconUsersGroup size={20} className="text-primary" />
          <div>
            <h2 id="shared-heading">Shared settings</h2>
            <span className="muted">
              Everyone who uses this board sees these. They are kept on the
              server.
            </span>
          </div>
        </div>
        {status && <Status tone={status.tone}>{status.text}</Status>}
      </div>
      <form className="shared-settings" onSubmit={save}>
        <fieldset disabled={!canOperate || !loaded || saving}>
          <div className="shared-settings-grid">
            <label className="field">
              <span>Workspace name</span>
              <input
                className="text-input"
                value={current.name}
                maxLength={MAX_NAME_LENGTH}
                required
                onChange={(event) => change({ name: event.target.value })}
              />
              <small>Shown at the top of the sidebar.</small>
            </label>
            <label className="field">
              <span>Default command timeout</span>
              <select
                className="text-input"
                value={current.commandTimeoutMs}
                onChange={(event) =>
                  change({ commandTimeoutMs: Number(event.target.value) })
                }
              >
                {timeouts.map((value) => (
                  <option key={value} value={value}>
                    {value / MS_PER_SECOND} s
                  </option>
                ))}
              </select>
              <small>The Command Center starts with this timeout.</small>
            </label>
            <div className="field" role="radiogroup" aria-label="Show times in">
              <span>Show times in</span>
              {TIME_ZONES.map((zone) => (
                <label key={zone.value} className="batch-check">
                  <input
                    type="radio"
                    name="time-zone"
                    checked={current.timeZone === zone.value}
                    onChange={() => change({ timeZone: zone.value })}
                  />
                  <span>{zone.label}</span>
                </label>
              ))}
            </div>
            <div className="field">
              <span>Pinned chargers</span>
              <ul className="shared-pins" aria-label="Pinned chargers">
                {current.pinnedChargers.map((identity) => (
                  <li key={identity}>
                    <IconPin size={13} />
                    <span>{identity}</span>
                    {canOperate && (
                      <button
                        type="button"
                        aria-label={`Unpin ${identity}`}
                        onClick={() =>
                          change({
                            pinnedChargers: current.pinnedChargers.filter(
                              (id) => id !== identity,
                            ),
                          })
                        }
                      >
                        <IconX size={12} />
                      </button>
                    )}
                  </li>
                ))}
                {current.pinnedChargers.length === 0 && (
                  <li className="muted">
                    None. Pin a charger from the Chargers page.
                  </li>
                )}
              </ul>
              {canOperate && (
                <div className="shared-pin-add">
                  <input
                    className="text-input"
                    placeholder="Charger identity"
                    aria-label="Charger to pin"
                    value={pin}
                    onChange={(event) => setPin(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter") return;
                      event.preventDefault();
                      addPin();
                    }}
                  />
                  <button
                    type="button"
                    className="button"
                    disabled={current.pinnedChargers.length >= MAX_PINNED}
                    onClick={addPin}
                  >
                    Pin
                  </button>
                </div>
              )}
            </div>
          </div>
          {canOperate ? (
            <div className="shared-settings-actions">
              <button
                type="submit"
                className="button primary"
                disabled={!draft}
              >
                Save for everyone
              </button>
              <button
                type="button"
                className="button"
                disabled={!draft}
                onClick={() => {
                  setDraft(null);
                  setStatus(null);
                }}
              >
                Discard changes
              </button>
            </div>
          ) : (
            <p className="muted">Viewers can read these settings.</p>
          )}
        </fieldset>
      </form>
    </section>
  );
}
