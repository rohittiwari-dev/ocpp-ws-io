import type { JsonValue, WorkspaceSettings } from "../types/index.js";
import type { PersistedPart } from "./persist.js";
import { jsonValue } from "./plugin.js";

const MAX_NAME_LENGTH = 60;
const MAX_PINNED = 50;
const MAX_IDENTITY_LENGTH = 255;
const MIN_TIMEOUT_MS = 1000;
const MAX_TIMEOUT_MS = 120_000;
const DEFAULT_TIMEOUT_MS = 30_000;
const TIME_ZONES: readonly WorkspaceSettings["timeZone"][] = ["local", "utc"];

export const DEFAULT_WORKSPACE: WorkspaceSettings = {
  name: "OCPP WS IO",
  commandTimeoutMs: DEFAULT_TIMEOUT_MS,
  timeZone: "local",
  pinnedChargers: [],
};

export const WORKSPACE_ERROR = `Provide a name of 1 to ${MAX_NAME_LENGTH} characters, a command timeout from ${MIN_TIMEOUT_MS} to ${MAX_TIMEOUT_MS} ms, a time zone of local or utc, and at most ${MAX_PINNED} pinned chargers`;

const isIdentity = (value: JsonValue): value is string =>
  typeof value === "string" &&
  value.trim() !== "" &&
  value.length <= MAX_IDENTITY_LENGTH;

/** Null when the value is not a whole, valid set of settings. */
export function readWorkspace(value: JsonValue): WorkspaceSettings | null {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return null;
  const { name, commandTimeoutMs, pinnedChargers } = value;
  const timeZone = TIME_ZONES.find((zone) => zone === value.timeZone);
  const trimmed = typeof name === "string" ? name.trim() : "";
  const listed = Array.isArray(pinnedChargers) ? pinnedChargers : [];
  const pinned = listed.filter(isIdentity);
  if (
    trimmed === "" ||
    trimmed.length > MAX_NAME_LENGTH ||
    typeof commandTimeoutMs !== "number" ||
    !Number.isInteger(commandTimeoutMs) ||
    commandTimeoutMs < MIN_TIMEOUT_MS ||
    commandTimeoutMs > MAX_TIMEOUT_MS ||
    !timeZone ||
    !Array.isArray(pinnedChargers) ||
    pinned.length !== listed.length ||
    pinned.length > MAX_PINNED
  )
    return null;
  return {
    name: trimmed,
    commandTimeoutMs,
    timeZone,
    pinnedChargers: [...new Set(pinned)],
  };
}

/** Where a custom store keeps the settings. */
export interface WorkspaceStorage {
  load(): Promise<WorkspaceSettings | null>;
  save(settings: WorkspaceSettings): Promise<void>;
}

/**
 * The shared settings. With `storage` they load from and save to the store;
 * otherwise they live in memory and in the snapshot part.
 */
export function createWorkspace(
  storage: WorkspaceStorage | null,
  report: (error: Error) => void,
) {
  let current = DEFAULT_WORKSPACE;

  async function load() {
    if (!storage) return;
    try {
      const saved = await storage.load();
      const read = saved ? readWorkspace(jsonValue(saved)) : null;
      if (read) current = read;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      report(
        new Error(
          `ocpp-ws-board could not load the workspace settings: ${reason}`,
        ),
      );
    }
  }

  const part: PersistedPart = {
    key: "workspace",
    snapshot: () => jsonValue(current),
    restore(value) {
      const read = readWorkspace(value);
      if (read) current = read;
    },
  };

  return {
    part,
    ready: load(),
    get: () => current,
    /** Rejects when the store could not save; the settings stay as they were. */
    async set(next: WorkspaceSettings) {
      await storage?.save(next);
      current = next;
    },
  };
}
