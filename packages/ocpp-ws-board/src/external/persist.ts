import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { promisify } from "node:util";
import { gunzip, gzip } from "node:zlib";
import type { CommandRecord } from "../types/operations.js";
import type { CompressedMemoryStore } from "./store.js";
import type {
  BoardPersistOptions,
  BoardSnapshotStorage,
  BoardStoreSnapshot,
  JsonValue,
} from "./types.js";

const gzipAsync = promisify(gzip);
const gunzipAsync = promisify(gunzip);

const FORMAT = "ocpp-ws-board";
const VERSION = 1;
const DEFAULT_INTERVAL_MS = 60_000;
const MIN_INTERVAL_MS = 1000;
/** Read and write for the file's owner only. */
const OWNER_ONLY = 0o600;
/** The lists whose items are records; `smartChargeHistory` holds any JSON. */
const RECORD_LISTS = [
  "connections",
  "messages",
  "securityEvents",
  "errors",
  "systemEvents",
  "proxyEvents",
  "commands",
] as const;

/**
 * State a board feature keeps in the snapshot next to the store, such as open
 * alerts. A snapshot without it, from an older board, restores nothing.
 */
export interface PersistedPart {
  key: "alerts" | "batches" | "workspace";
  snapshot(): JsonValue;
  /** Takes the saved value; it ignores what it cannot read. */
  restore(value: JsonValue): void;
}

interface SnapshotDocument extends BoardStoreSnapshot {
  format: typeof FORMAT;
  version: typeof VERSION;
  savedAt: string;
  /** Newest first, as the board keeps them. */
  commands: CommandRecord[];
  parts?: Partial<Record<PersistedPart["key"], JsonValue>>;
}

function isRecord(value: JsonValue | object): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The board wrote this document, so its records are trusted. The checks catch
 * a truncated file, another program's file, or one from a newer board.
 */
function readDocument(text: string): SnapshotDocument {
  const document: SnapshotDocument = JSON.parse(text);
  if (!isRecord(document) || document.format !== FORMAT)
    throw new Error("The snapshot is not an ocpp-ws-board snapshot");
  if (document.version !== VERSION)
    throw new Error(
      `The snapshot has version ${String(document.version)}; this board reads version ${VERSION}`,
    );
  if (typeof document.savedAt !== "string")
    throw new Error("The snapshot has no savedAt time");
  const broken = RECORD_LISTS.find((key) => {
    const list: object[] = document[key];
    return !Array.isArray(list) || !list.every(isRecord);
  });
  if (broken)
    throw new Error(`The snapshot's ${broken} is not a list of records`);
  if (!Array.isArray(document.smartChargeHistory))
    throw new Error("The snapshot's smartChargeHistory is not a list");
  return document;
}

/**
 * Keeps a snapshot of `store` and `commands` in `options`. Saving waits for
 * the first load, so a save never replaces the snapshot with a near-empty one.
 */
export function createPersistence(
  store: CompressedMemoryStore,
  commands: CommandRecord[],
  commandLimit: number,
  options: BoardPersistOptions,
  parts: PersistedPart[] = [],
) {
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
  if (!Number.isFinite(intervalMs) || intervalMs < MIN_INTERVAL_MS)
    throw new RangeError(
      `persist.intervalMs must be at least ${MIN_INTERVAL_MS} ms`,
    );
  if (typeof options.load !== "function" || typeof options.save !== "function")
    throw new TypeError("persist needs load and save functions");
  const report = options.onError ?? ((error: Error) => console.warn(error));
  let canSave = false;
  let saving: Promise<void> | null = null;

  async function load() {
    try {
      const bytes = await options.load();
      if (bytes) {
        const document = readDocument(
          (await gunzipAsync(bytes)).toString("utf8"),
        );
        store.restore(document, document.savedAt);
        const failed = document.commands.map((command) =>
          command.status === "pending"
            ? {
                ...command,
                status: "failed" as const,
                error: "The board restarted before the charger answered.",
              }
            : command,
        );
        commands.push(...failed);
        commands.splice(commandLimit);
        parts.forEach((part) => {
          const saved = document.parts?.[part.key];
          if (saved !== undefined) part.restore(saved);
        });
      }
      canSave = true;
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      report(
        new Error(
          `ocpp-ws-board could not load its snapshot, so it will not save over it: ${reason}`,
        ),
      );
    }
  }

  async function write() {
    const document: SnapshotDocument = {
      format: FORMAT,
      version: VERSION,
      savedAt: new Date().toISOString(),
      ...store.snapshot(),
      commands,
      parts: Object.fromEntries(
        parts.map((part) => [part.key, part.snapshot()]),
      ),
    };
    try {
      await options.save(await gzipAsync(JSON.stringify(document)));
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      report(new Error(`ocpp-ws-board could not save its snapshot: ${reason}`));
    }
  }

  const ready = load();

  async function writeOnce() {
    try {
      await write();
    } finally {
      saving = null;
    }
  }

  /** Saves once the first load is done; a save already running is reused. */
  async function save(): Promise<void> {
    await ready;
    if (!canSave) return;
    saving ??= writeOnce();
    return saving;
  }

  const timer = setInterval(() => void save(), intervalMs);
  timer.unref();

  return {
    ready,
    save,
    /** Stops the timer and saves one last time, after any save in progress. */
    async close() {
      clearInterval(timer);
      await saving;
      await save();
    },
  };
}

/**
 * Keeps the snapshot in a file. It writes a temporary file and renames it, so
 * a crash mid-save leaves the previous snapshot whole. The file holds charger
 * messages, ID tags included, so it is created readable by its owner only.
 */
export function fileSnapshot(path: string): BoardSnapshotStorage {
  return {
    async load() {
      try {
        return await readFile(path);
      } catch (error: unknown) {
        const missing =
          error instanceof Error && "code" in error && error.code === "ENOENT";
        if (missing) return null;
        throw error;
      }
    },
    async save(snapshot) {
      await mkdir(dirname(path), { recursive: true });
      const temporary = `${path}.${process.pid}.tmp`;
      await writeFile(temporary, snapshot, { mode: OWNER_ONLY });
      await rename(temporary, path);
    },
  };
}
