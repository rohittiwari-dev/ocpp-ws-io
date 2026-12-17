import { useEffect } from "react";
import { useResource } from "@/hooks/use-resource";
import { api } from "@/lib/api";
import type { WorkspaceSettings } from "@/types";

const CHANGED = "board:workspace";
const POLL_MS = 60_000;
const DEFAULT_TIMEOUT_MS = 30_000;

/** What the board shows until the server's settings arrive. */
export const DEFAULT_WORKSPACE: WorkspaceSettings = {
  name: "OCPP WS IO",
  commandTimeoutMs: DEFAULT_TIMEOUT_MS,
  timeZone: "local",
  pinnedChargers: [],
};

/** The shared workspace settings; every copy refreshes after a save. */
export function useWorkspace() {
  const resource = useResource<WorkspaceSettings>("/workspace", POLL_MS);
  const { refresh } = resource;
  useEffect(() => {
    window.addEventListener(CHANGED, refresh);
    return () => window.removeEventListener(CHANGED, refresh);
  }, [refresh]);
  return {
    settings: resource.data ?? DEFAULT_WORKSPACE,
    loaded: resource.data !== null,
    error: resource.error,
  };
}

/** Saves the settings for everyone. Operators only. */
export async function saveWorkspace(settings: WorkspaceSettings) {
  const saved = await api.put<WorkspaceSettings>("/workspace", settings);
  window.dispatchEvent(new Event(CHANGED));
  return saved;
}
