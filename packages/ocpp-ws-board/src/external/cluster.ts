import { hostname } from "node:os";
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

/** What a board tells the others about one of its chargers. */
type RosterCharger = Pick<
  ConnectionRecord,
  "identity" | "protocol" | "remoteAddress" | "connectedAt" | "securityProfile"
>;

type RosterMessage =
  | { type: "hello"; node: string }
  | { type: "bye"; node: string }
  | { type: "snapshot"; node: string; chargers: RosterCharger[] }
  | { type: "up"; node: string; charger: RosterCharger }
  | { type: "down"; node: string; identity: string };

type Outgoing =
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

const READERS: Record<
  string,
  (message: JsonObject, node: string) => RosterMessage | null
> = {
  hello: (_message, node) => ({ type: "hello", node }),
  bye: (_message, node) => ({ type: "bye", node }),
  snapshot: (message, node) => {
    const list = message.chargers;
    if (!Array.isArray(list) || list.length > MAX_CHARGERS_PER_NODE)
      return null;
    const chargers = list
      .map(readCharger)
      .filter((charger): charger is RosterCharger => charger !== null);
    return { type: "snapshot", node, chargers };
  },
  up: (message, node) => {
    const charger = readCharger(message.charger);
    return charger ? { type: "up", node, charger } : null;
  },
  down: (message, node) => {
    const identity = text(message.identity);
    return identity ? { type: "down", node, identity } : null;
  },
};

/** Another board's message, or `null` for anything this board does not understand. */
function readMessage(value: JsonValue): RosterMessage | null {
  if (!isObject(value) || value.v !== VERSION) return null;
  const node = text(value.node);
  const type = text(value.type);
  if (!node || !type || !Object.hasOwn(READERS, type)) return null;
  return READERS[type]?.(value, node) ?? null;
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
  adapter: BoardClusterOptions["adapter"];
  node: string;
  heartbeatMs: number;
}

/** Checks `cluster` before the board starts anything, so a bad option leaves nothing running. */
export function readClusterOptions(
  options: BoardClusterOptions,
): ClusterSettings {
  const { adapter } = options;
  const methods = [
    adapter?.publish,
    adapter?.subscribe,
    adapter?.unsubscribe,
  ] as const;
  if (!methods.every((method) => typeof method === "function"))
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
  return { adapter, node, heartbeatMs };
}

export function createClusterRoster(
  { adapter, node, heartbeatMs }: ClusterSettings,
  localChargers: () => Promise<ConnectionRecord[]>,
) {
  const nodes = new Map<string, RemoteNode>();
  let subscribed = false;
  let closed = false;

  async function send(message: Outgoing) {
    try {
      await adapter.publish(CHANNEL, { v: VERSION, node, ...message });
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
  function receive(data: unknown) {
    if (closed || typeof data !== "object" || data === null) return;
    const message = readMessage(jsonValue(data));
    if (!message || message.node === node) return;
    if (message.type === "bye") {
      nodes.delete(message.node);
      return;
    }
    const entry = seen(message.node);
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
  }

  async function start() {
    if (subscribed || closed) return;
    try {
      await adapter.subscribe(CHANNEL, receive);
      subscribed = true;
    } catch {
      return;
    }
    await send({ type: "hello" });
    await announce();
  }

  const ready = start();
  const timer = setInterval(() => {
    sweep();
    void (subscribed ? announce() : start());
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
        nodes: [...nodes].map(([name, entry]) => ({
          node: name,
          chargers: entry.chargers.size,
          lastSeen: new Date(entry.lastSeen).toISOString(),
        })),
      };
    },
    /** Tells the other boards this one is leaving, then stops listening. */
    async close() {
      closed = true;
      clearInterval(timer);
      await ready;
      await send({ type: "bye" });
      if (subscribed) {
        try {
          await adapter.unsubscribe(CHANNEL);
        } catch {
          // The adapter is going away with the process.
        }
      }
      nodes.clear();
    },
  };
}
