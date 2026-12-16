import { randomUUID } from "node:crypto";
import { hostname } from "node:os";
import type { OCPPServer } from "ocpp-ws-io";
import { jsonValue } from "./plugin.js";
import type {
  BoardClusterOptions,
  ClusterInfo,
  ConnectionRecord,
  JsonObject,
  JsonValue,
} from "./types.js";

const CHANNEL = "ocpp-ws-board:roster";
const VERSION = 1;
const DEFAULT_HEARTBEAT_MS = 15_000;
const MIN_HEARTBEAT_MS = 1000;
/** Announcements a node may miss before the others drop it. */
const MISSED_BEATS = 3;
/** Bounds on what another node can make this board hold. */
const MAX_NODES = 256;
const MAX_CHARGERS_PER_NODE = 50_000;
const MAX_TEXT = 256;
const MAX_SECURITY_PROFILE = 3;

type RosterAdapter = NonNullable<BoardClusterOptions["adapter"]>;

/** What a board tells the others about one of its chargers. */
type RosterCharger = Pick<
  ConnectionRecord,
  "identity" | "protocol" | "remoteAddress" | "connectedAt" | "securityProfile"
>;

type RosterBody =
  | { type: "hello" }
  | { type: "bye" }
  | { type: "snapshot"; chargers: RosterCharger[] }
  | { type: "up"; charger: RosterCharger }
  | { type: "down"; identity: string };

interface RemoteNode {
  lastSeen: number;
  chargers: Map<string, RosterCharger>;
}

type RemoteCharger = RosterCharger & { node: string };

function text(value: JsonValue | undefined): string | null {
  return typeof value === "string" && value.length <= MAX_TEXT ? value : null;
}

function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readCharger(value: JsonValue | undefined): RosterCharger | null {
  if (!isObject(value)) return null;
  const identity = text(value.identity);
  const protocol = text(value.protocol);
  const remoteAddress = text(value.remoteAddress);
  const connectedAt = text(value.connectedAt);
  const securityProfile = value.securityProfile;
  const validProfile =
    typeof securityProfile === "number" &&
    Number.isInteger(securityProfile) &&
    securityProfile >= 0 &&
    securityProfile <= MAX_SECURITY_PROFILE;
  if (
    !identity ||
    protocol === null ||
    remoteAddress === null ||
    !connectedAt ||
    !validProfile
  )
    return null;
  return { identity, protocol, remoteAddress, connectedAt, securityProfile };
}

/** A board's message: who sent it, which run of that board, and what it says. */
interface RosterEnvelope {
  node: string;
  instance: string;
  body: RosterBody;
}

type RosterHandler = (data: unknown) => void;

interface SharedRoster {
  handlers: Set<RosterHandler>;
  joined: Promise<boolean>;
}

/**
 * One roster subscription per adapter, shared by the boards of a process:
 * `unsubscribe(channel)` drops every listener on a channel, so a board that
 * left would silence the others.
 */
const sharedRosters = new WeakMap<RosterAdapter, SharedRoster>();

async function subscribeShared(adapter: RosterAdapter, shared: SharedRoster) {
  try {
    await adapter.subscribe(CHANNEL, (data) =>
      shared.handlers.forEach((handler) => handler(data)),
    );
    return true;
  } catch {
    if (sharedRosters.get(adapter) === shared) sharedRosters.delete(adapter);
    return false;
  }
}

async function joinRoster(adapter: RosterAdapter, handler: RosterHandler) {
  const existing = sharedRosters.get(adapter);
  const shared = existing ?? {
    handlers: new Set<RosterHandler>(),
    joined: Promise.resolve(false),
  };
  if (!existing) {
    sharedRosters.set(adapter, shared);
    shared.joined = subscribeShared(adapter, shared);
  }
  shared.handlers.add(handler);
  const joined = await shared.joined;
  if (!joined) shared.handlers.delete(handler);
  return joined;
}

async function leaveRoster(adapter: RosterAdapter, handler: RosterHandler) {
  const shared = sharedRosters.get(adapter);
  if (!shared?.handlers.delete(handler) || shared.handlers.size > 0) return;
  sharedRosters.delete(adapter);
  if (!(await shared.joined)) return;
  try {
    await adapter.unsubscribe(CHANNEL);
  } catch {
    // The adapter is going away with the process.
  }
}

const READERS: Record<string, (message: JsonObject) => RosterBody | null> = {
  hello: () => ({ type: "hello" }),
  bye: () => ({ type: "bye" }),
  snapshot: (message) => {
    const list = message.chargers;
    if (!Array.isArray(list) || list.length > MAX_CHARGERS_PER_NODE)
      return null;
    const chargers = list
      .map(readCharger)
      .filter((charger): charger is RosterCharger => charger !== null);
    return { type: "snapshot", chargers };
  },
  up: (message) => {
    const charger = readCharger(message.charger);
    return charger ? { type: "up", charger } : null;
  },
  down: (message) => {
    const identity = text(message.identity);
    return identity ? { type: "down", identity } : null;
  },
};

/** Another board's message, or `null` for anything this board does not understand. */
function readMessage(value: JsonValue): RosterEnvelope | null {
  if (!isObject(value) || value.v !== VERSION) return null;
  const node = text(value.node);
  const instance = text(value.instance);
  const type = text(value.type);
  if (!node || !instance || !type || !Object.hasOwn(READERS, type)) return null;
  const body = READERS[type]?.(value);
  return body ? { node, instance, body } : null;
}

function toRoster(record: ConnectionRecord): RosterCharger {
  return {
    identity: record.identity,
    protocol: record.protocol,
    remoteAddress: record.remoteAddress,
    connectedAt: record.connectedAt,
    securityProfile: record.securityProfile,
  };
}

/**
 * The chargers of every board in a cluster. Each board announces its online
 * chargers every `heartbeatMs`, and each connect and disconnect as it happens,
 * on one channel of the cluster adapter. Charger messages stay with the board
 * that recorded them.
 */
export interface ClusterSettings {
  /** The adapter to listen on now, or null while there is none. */
  adapter: () => RosterAdapter | null;
  node: string;
  heartbeatMs: number;
  onError: (error: Error) => void;
}

/** The server's adapter; `adapter` is absent before ocpp-ws-io 3.2.1. */
type ServerWithAdapter = Partial<Pick<OCPPServer, "adapter">>;

/** Reads the adapter of the server the board is plugged into, each time. */
function serverAdapter(
  server: () => ServerWithAdapter | undefined,
  onError: (error: Error) => void,
) {
  let warned = false;
  return (): RosterAdapter | null => {
    const current = server();
    if (!current) return null;
    if (!("adapter" in current)) {
      if (!warned)
        onError(
          new Error(
            "ocpp-ws-board: cluster without an adapter reads server.adapter, which needs ocpp-ws-io 3.2.1 or later. Upgrade ocpp-ws-io, or pass cluster.adapter.",
          ),
        );
      warned = true;
      return null;
    }
    return current.adapter ?? null;
  };
}

/** Checks `cluster` before the board starts anything, so a bad option leaves nothing running. */
export function readClusterOptions(
  options: BoardClusterOptions,
  server: () => ServerWithAdapter | undefined,
): ClusterSettings {
  const { adapter } = options;
  const methods = [
    adapter?.publish,
    adapter?.subscribe,
    adapter?.unsubscribe,
  ] as const;
  if (
    adapter !== undefined &&
    !methods.every((method) => typeof method === "function")
  )
    throw new TypeError(
      "cluster.adapter needs publish, subscribe and unsubscribe functions",
    );
  const node = options.nodeName ?? `${hostname()}:${process.pid}`;
  const heartbeatMs = options.heartbeatMs ?? DEFAULT_HEARTBEAT_MS;
  if (!Number.isFinite(heartbeatMs) || heartbeatMs < MIN_HEARTBEAT_MS)
    throw new RangeError(
      `cluster.heartbeatMs must be at least ${MIN_HEARTBEAT_MS} ms`,
    );
  if (typeof node !== "string" || node === "" || node.length > MAX_TEXT)
    throw new TypeError(
      `cluster.nodeName must be 1 to ${MAX_TEXT} characters long`,
    );
  const onError =
    options.onError ?? ((error: Error) => console.warn(error.message));
  return {
    adapter: adapter ? () => adapter : serverAdapter(server, onError),
    node,
    heartbeatMs,
    onError,
  };
}

export function createClusterRoster(
  { adapter: currentAdapter, node, heartbeatMs, onError }: ClusterSettings,
  localChargers: () => Promise<ConnectionRecord[]>,
) {
  const nodes = new Map<string, RemoteNode>();
  /** This run's id, so a board can tell another board with its name from itself. */
  const instance = randomUUID();
  /** Other boards using this board's name, by instance, with when each was last heard. */
  const namesakes = new Map<string, number>();
  /** The adapter this board listens on, or null while it has none. */
  let joined: RosterAdapter | null = null;
  let following: Promise<void> | null = null;
  let closed = false;

  async function send(message: RosterBody) {
    // A heartbeat still running when the board closed must not follow its goodbye.
    if (closed && message.type !== "bye") return;
    const adapter = joined;
    if (!adapter) return;
    try {
      await adapter.publish(CHANNEL, {
        v: VERSION,
        node,
        instance,
        ...message,
      });
    } catch {
      // The next announcement carries the full list again.
    }
  }

  async function announce() {
    try {
      const online = (await localChargers()).filter(
        (record) => record.status === "online",
      );
      await send({ type: "snapshot", chargers: online.map(toRoster) });
    } catch {
      // A store that cannot list its chargers now is asked again next beat.
    }
  }

  function seen(name: string): RemoteNode | null {
    const known = nodes.get(name);
    if (!known && nodes.size >= MAX_NODES) return null;
    const entry = known ?? { lastSeen: 0, chargers: new Map() };
    entry.lastSeen = Date.now();
    nodes.set(name, entry);
    return entry;
  }

  /** Another board's message, straight from the adapter: checked before use. */
  function namesake(other: string, leaving: boolean) {
    if (leaving) {
      namesakes.delete(other);
      return;
    }
    const known = namesakes.has(other);
    if (!known && namesakes.size >= MAX_NODES) return;
    namesakes.set(other, Date.now());
    if (!known)
      onError(
        new Error(
          `ocpp-ws-board: another board also uses the node name "${node}", so these boards do not list each other's chargers. Give each board its own cluster.nodeName.`,
        ),
      );
  }

  function receive(data: unknown) {
    if (closed || typeof data !== "object" || data === null) return;
    const envelope = readMessage(jsonValue(data));
    if (!envelope) return;
    const { body: message } = envelope;
    if (envelope.node === node) {
      if (envelope.instance !== instance)
        namesake(envelope.instance, message.type === "bye");
      return;
    }
    if (message.type === "bye") {
      nodes.delete(envelope.node);
      return;
    }
    const entry = seen(envelope.node);
    if (!entry) return;
    if (message.type === "hello") void announce();
    else if (message.type === "snapshot")
      entry.chargers = new Map(
        message.chargers.map((charger) => [charger.identity, charger]),
      );
    else if (message.type === "up") {
      const room =
        entry.chargers.has(message.charger.identity) ||
        entry.chargers.size < MAX_CHARGERS_PER_NODE;
      if (room) entry.chargers.set(message.charger.identity, message.charger);
    } else entry.chargers.delete(message.identity);
  }

  function sweep() {
    const cutoff = Date.now() - heartbeatMs * MISSED_BEATS;
    [...nodes]
      .filter(([, entry]) => entry.lastSeen < cutoff)
      .forEach(([name]) => nodes.delete(name));
    [...namesakes]
      .filter(([, lastSeen]) => lastSeen < cutoff)
      .forEach(([other]) => namesakes.delete(other));
  }

  /** Announces on the current adapter, moving to it first when it changed. */
  async function step() {
    if (closed) return;
    const adapter = currentAdapter();
    if (adapter && adapter === joined) {
      await announce();
      return;
    }
    const left = joined;
    joined = null;
    // The boards heard so far were heard on the adapter being left.
    nodes.clear();
    namesakes.clear();
    if (left) await leaveRoster(left, receive);
    if (!adapter || closed || !(await joinRoster(adapter, receive))) return;
    if (closed) {
      await leaveRoster(adapter, receive);
      return;
    }
    joined = adapter;
    await send({ type: "hello" });
    await announce();
  }

  async function followOnce() {
    try {
      await step();
    } finally {
      following = null;
    }
  }

  /** One step at a time: a slow adapter never has two joins in flight. */
  function follow() {
    following ??= followOnce();
    return following;
  }

  const ready = follow();
  const timer = setInterval(() => {
    sweep();
    void follow();
  }, heartbeatMs);
  timer.unref();

  function remoteChargers(): RemoteCharger[] {
    sweep();
    return [...nodes].flatMap(([name, entry]) =>
      [...entry.chargers.values()].map((charger) => ({
        ...charger,
        node: name,
      })),
    );
  }

  /** The charger on another node; the newest connection when two claim it. */
  function find(identity: string): RemoteCharger | undefined {
    return remoteChargers()
      .filter((charger) => charger.identity === identity)
      .sort((a, b) => b.connectedAt.localeCompare(a.connectedAt))[0];
  }

  /**
   * One charger as the board shows it: its local record while it is online
   * here, else its record on another node, else its local history.
   */
  function resolve(
    identity: string,
    local: ConnectionRecord | undefined,
    remote: RemoteCharger | undefined,
  ): ConnectionRecord | undefined {
    if (local?.status === "online" || !remote)
      return local && { ...local, node };
    return {
      ...remote,
      status: "online",
      sessionData: {},
      remote: true,
      identity,
    };
  }

  return {
    node,
    ready,
    up(record: ConnectionRecord) {
      if (!closed) void send({ type: "up", charger: toRoster(record) });
    },
    down(identity: string) {
      if (!closed) void send({ type: "down", identity });
    },
    find,
    /** One record per charger, from this board's store and the other boards. */
    merge(local: ConnectionRecord[]): ConnectionRecord[] {
      const byIdentity = new Map(
        local.map((record) => [record.identity, record]),
      );
      const remote = remoteChargers();
      const identities = new Set([
        ...byIdentity.keys(),
        ...remote.map((charger) => charger.identity),
      ]);
      return [...identities]
        .map((identity) =>
          resolve(identity, byIdentity.get(identity), find(identity)),
        )
        .filter((record): record is ConnectionRecord => record !== undefined);
    },
    one(identity: string, local: ConnectionRecord | undefined) {
      return resolve(identity, local, find(identity));
    },
    info(): ClusterInfo {
      sweep();
      return {
        node,
        listening: joined !== null,
        duplicateNodeName: namesakes.size > 0,
        nodes: [...nodes].map(([name, entry]) => ({
          node: name,
          chargers: entry.chargers.size,
          lastSeen: new Date(entry.lastSeen).toISOString(),
        })),
      };
    },
    /** Tells the other boards this one is leaving, then stops listening. */
    async close() {
      // An announce in flight is not waited for: a slow store must not hold up
      // cleanup. A join in flight sees `closed` and leaves again.
      closed = true;
      clearInterval(timer);
      const adapter = joined;
      await send({ type: "bye" });
      joined = null;
      if (adapter) await leaveRoster(adapter, receive);
      nodes.clear();
      namesakes.clear();
    },
  };
}
