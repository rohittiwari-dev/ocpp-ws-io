import { randomUUID } from "node:crypto";
import { hostname } from "node:os";
import type { OCPPServer } from "ocpp-ws-io";
import {
  ACTIVITY_WINDOW_MS,
  emptyActivity,
  sumChargerActivity,
} from "./activity.js";
import { jsonValue } from "./plugin.js";
import type {
  BoardClusterOptions,
  ChargerActivity,
  ClusterGraph,
  ClusterGraphCharger,
  ClusterGraphNode,
  ClusterInfo,
  ClusterRosterLink,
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
const MAX_ACTIVITY_COUNT = 10_000_000;
const MAX_RECENT_ROSTER = 2000;
/** How long a board waits for another board's answer. */
const ASK_TIMEOUT_MS = 3000;
const MAX_PENDING_ASKS = 32;
/** Answers a board works on at once; asks past this go unanswered. */
const MAX_ANSWERING = 4;
const MAX_UTC_OFFSET_MINUTES = 840;

type RosterAdapter = NonNullable<BoardClusterOptions["adapter"]>;

/** What a board tells the others about one of its chargers. */
type RosterCharger = Pick<
  ConnectionRecord,
  "identity" | "protocol" | "remoteAddress" | "connectedAt" | "securityProfile"
> & {
  activity?: ChargerActivity;
};

/** What a board asks the board of the node a charger is connected to. */
export type HistoryQuestion =
  | { topic: "messages"; identity: string }
  | { topic: "meters"; identity: string; offset: number };

type RosterBody =
  | { type: "ask"; id: string; to: string; question: HistoryQuestion }
  | { type: "answer"; id: string; to: string; answer: JsonValue }
  | { type: "hello" }
  | { type: "bye" }
  | { type: "snapshot"; chargers: RosterCharger[] }
  | { type: "up"; charger: RosterCharger }
  | { type: "down"; identity: string };

interface RemoteNode {
  lastSeen: number;
  lastType: string | null;
  receivedTotal: number;
  recentReceived: number[];
  chargers: Map<string, RosterCharger>;
}

type RemoteCharger = RosterCharger & { node: string };

function text(value: JsonValue | undefined): string | null {
  return typeof value === "string" && value.length <= MAX_TEXT ? value : null;
}

function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function countInt(value: JsonValue | undefined): number | null {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= MAX_ACTIVITY_COUNT
    ? value
    : null;
}

function readActivity(value: JsonValue | undefined): ChargerActivity {
  if (!isObject(value)) return emptyActivity();
  const recentMessages = countInt(value.recentMessages);
  const inbound = countInt(value.inbound);
  const outbound = countInt(value.outbound);
  const errors = countInt(value.errors);
  const totalMessages = countInt(value.totalMessages);
  const lastMessageAt =
    value.lastMessageAt === null || value.lastMessageAt === undefined
      ? null
      : text(value.lastMessageAt);
  if (
    recentMessages === null ||
    inbound === null ||
    outbound === null ||
    errors === null ||
    totalMessages === null ||
    (value.lastMessageAt !== null &&
      value.lastMessageAt !== undefined &&
      lastMessageAt === null)
  )
    return emptyActivity();
  return {
    recentMessages,
    inbound,
    outbound,
    errors,
    totalMessages,
    lastMessageAt,
  };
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
  return {
    identity,
    protocol,
    remoteAddress,
    connectedAt,
    securityProfile,
    activity: readActivity(value.activity),
  };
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

function readQuestion(value: JsonValue | undefined): HistoryQuestion | null {
  if (!isObject(value)) return null;
  const identity = text(value.identity);
  if (!identity) return null;
  if (value.topic === "messages") return { topic: "messages", identity };
  const offset = value.offset;
  const valid =
    value.topic === "meters" &&
    typeof offset === "number" &&
    Number.isInteger(offset) &&
    Math.abs(offset) <= MAX_UTC_OFFSET_MINUTES;
  return valid ? { topic: "meters", identity, offset } : null;
}

const READERS: Record<string, (message: JsonObject) => RosterBody | null> = {
  ask: (message) => {
    const id = text(message.id);
    const to = text(message.to);
    const question = readQuestion(message.question);
    return id && to && question ? { type: "ask", id, to, question } : null;
  },
  answer: (message) => {
    const id = text(message.id);
    const to = text(message.to);
    const answer = message.answer;
    return id && to && answer !== undefined
      ? { type: "answer", id, to, answer }
      : null;
  },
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

function toRoster(
  record: ConnectionRecord,
  activity?: ChargerActivity,
): RosterCharger {
  return {
    identity: record.identity,
    protocol: record.protocol,
    remoteAddress: record.remoteAddress,
    connectedAt: record.connectedAt,
    securityProfile: record.securityProfile,
    ...(activity ? { activity } : {}),
  };
}

function pruneTimestamps(samples: number[], cutoff: number): number[] {
  let start = 0;
  while (start < samples.length) {
    const ts = samples[start];
    if (ts === undefined || ts >= cutoff) break;
    start += 1;
  }
  const kept = start > 0 ? samples.slice(start) : samples;
  return kept.length > MAX_RECENT_ROSTER
    ? kept.slice(kept.length - MAX_RECENT_ROSTER)
    : kept;
}

function recordRosterTimestamp(samples: number[], now: number): number[] {
  const next = pruneTimestamps(samples, now - ACTIVITY_WINDOW_MS);
  if (next.length >= MAX_RECENT_ROSTER) next.shift();
  next.push(now);
  return next;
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

export function buildSingleNodeGraph(
  localChargers: readonly ConnectionRecord[],
  activityByIdentity: Map<string, ChargerActivity>,
): ClusterGraph {
  const generatedAt = new Date().toISOString();
  const chargers: ClusterGraphCharger[] = localChargers
    .filter((record) => record.status === "online")
    .sort((a, b) => a.identity.localeCompare(b.identity))
    .map((record) => ({
      identity: record.identity,
      protocol: record.protocol,
      securityProfile: record.securityProfile,
      connectedAt: record.connectedAt,
      remote: false,
      activity: activityByIdentity.get(record.identity) ?? emptyActivity(),
    }));
  const offlineChargers = localChargers.filter(
    (record) => record.status !== "online",
  ).length;
  return {
    clustered: false,
    localNode: "local",
    windowMs: ACTIVITY_WINDOW_MS,
    generatedAt,
    nodes: [
      {
        node: "local",
        local: true,
        listening: false,
        duplicateNodeName: false,
        lastSeen: generatedAt,
        recentMessages: sumChargerActivity(chargers),
        rosterMessages: 0,
        chargers,
      },
    ],
    rosterLinks: [],
    offlineChargers,
  };
}

export function createClusterRoster(
  { adapter: currentAdapter, node, heartbeatMs, onError }: ClusterSettings,
  localChargers: () => Promise<ConnectionRecord[]>,
  answerer: (question: HistoryQuestion) => Promise<JsonValue | null>,
  localActivity?: () => Map<string, ChargerActivity>,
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
  /** This board's asks still waiting for an answer, by ask id. */
  const pending = new Map<string, (answer: JsonValue | null) => void>();
  let answering = 0;
  let sentTotal = 0;
  let recentSent: number[] = [];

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
      sentTotal += 1;
      recentSent = recordRosterTimestamp(recentSent, Date.now());
    } catch {
      // The next announcement carries the full list again.
    }
  }

  async function announce() {
    try {
      const online = (await localChargers()).filter(
        (record) => record.status === "online",
      );
      const activityMap = localActivity?.();
      await send({
        type: "snapshot",
        chargers: online.map((record) =>
          toRoster(record, activityMap?.get(record.identity)),
        ),
      });
    } catch {
      // A store that cannot list its chargers now is asked again next beat.
    }
  }

  function seen(name: string, messageType?: string): RemoteNode | null {
    const known = nodes.get(name);
    if (!known && nodes.size >= MAX_NODES) return null;
    const now = Date.now();
    const entry = known ?? {
      lastSeen: 0,
      lastType: null,
      receivedTotal: 0,
      recentReceived: [],
      chargers: new Map(),
    };
    entry.lastSeen = now;
    if (messageType) {
      entry.lastType = messageType;
      entry.receivedTotal += 1;
      entry.recentReceived = recordRosterTimestamp(entry.recentReceived, now);
    }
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

  function settle(id: string, answer: JsonValue | null) {
    const done = pending.get(id);
    if (!done) return;
    pending.delete(id);
    done(answer);
  }

  async function reply(asker: string, id: string, question: HistoryQuestion) {
    if (answering >= MAX_ANSWERING) return;
    answering += 1;
    try {
      const answer = await answerer(question);
      await send({ type: "answer", id, to: asker, answer });
    } catch {
      // The asking board stops waiting after ASK_TIMEOUT_MS.
    } finally {
      answering -= 1;
    }
  }

  /** Asks the board of another node; `null` when it does not answer in time. */
  function ask(
    to: string,
    question: HistoryQuestion,
  ): Promise<JsonValue | null> {
    if (closed || !joined || pending.size >= MAX_PENDING_ASKS)
      return Promise.resolve(null);
    const id = randomUUID();
    const answered = new Promise<JsonValue | null>((resolve) => {
      const timer = setTimeout(() => settle(id, null), ASK_TIMEOUT_MS);
      timer.unref();
      pending.set(id, (answer) => {
        clearTimeout(timer);
        resolve(answer);
      });
    });
    void send({ type: "ask", id, to, question });
    return answered;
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
    if (message.type === "ask") {
      const peer = nodes.get(envelope.node);
      if (peer) seen(envelope.node, "ask");
      if (message.to === node)
        void reply(envelope.instance, message.id, message.question);
      return;
    }
    if (message.type === "answer") {
      const peer = nodes.get(envelope.node);
      if (peer) seen(envelope.node, "answer");
      if (message.to === instance) settle(message.id, message.answer);
      return;
    }
    if (message.type === "bye") {
      nodes.delete(envelope.node);
      return;
    }
    const entry = seen(envelope.node, message.type);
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
      if (!closed) {
        const activityMap = localActivity?.();
        void send({
          type: "up",
          charger: toRoster(record, activityMap?.get(record.identity)),
        });
      }
    },
    down(identity: string) {
      if (!closed) void send({ type: "down", identity });
    },
    find,
    ask,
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
    graph(
      localChargers: readonly ConnectionRecord[],
      activityByIdentity: Map<string, ChargerActivity>,
    ): ClusterGraph {
      sweep();
      const now = Date.now();
      const cutoff = now - ACTIVITY_WINDOW_MS;
      recentSent = pruneTimestamps(recentSent, cutoff);
      const generatedAt = new Date(now).toISOString();
      const localOnline: ClusterGraphCharger[] = localChargers
        .filter((record) => record.status === "online")
        .sort((a, b) => a.identity.localeCompare(b.identity))
        .map((record) => ({
          identity: record.identity,
          protocol: record.protocol,
          securityProfile: record.securityProfile,
          connectedAt: record.connectedAt,
          remote: false,
          activity: activityByIdentity.get(record.identity) ?? emptyActivity(),
        }));
      const offlineChargers = localChargers.filter(
        (record) => record.status !== "online",
      ).length;
      const peerEntries = [...nodes].sort(([a], [b]) => a.localeCompare(b));
      const peerNodes: ClusterGraphNode[] = [];
      const rosterLinks: ClusterRosterLink[] = [];
      for (const [name, entry] of peerEntries) {
        entry.recentReceived = pruneTimestamps(entry.recentReceived, cutoff);
        const peerChargers: ClusterGraphCharger[] = [...entry.chargers.values()]
          .sort((a, b) => a.identity.localeCompare(b.identity))
          .map((charger) => ({
            identity: charger.identity,
            protocol: charger.protocol,
            securityProfile: charger.securityProfile,
            connectedAt: charger.connectedAt,
            remote: true,
            activity: charger.activity ?? emptyActivity(),
          }));
        const peerLastSeen = new Date(entry.lastSeen).toISOString();
        peerNodes.push({
          node: name,
          local: false,
          listening: true,
          duplicateNodeName: false,
          lastSeen: peerLastSeen,
          recentMessages: sumChargerActivity(peerChargers),
          rosterMessages: entry.recentReceived.length,
          chargers: peerChargers,
        });
        rosterLinks.push({
          from: node,
          to: name,
          recentMessages: recentSent.length + entry.recentReceived.length,
          receivedTotal: entry.receivedTotal,
          sentTotal,
          lastSeen: peerLastSeen,
          lastType: entry.lastType,
        });
      }
      const localNode: ClusterGraphNode = {
        node,
        local: true,
        listening: joined !== null,
        duplicateNodeName: namesakes.size > 0,
        lastSeen: generatedAt,
        recentMessages: sumChargerActivity(localOnline),
        rosterMessages: recentSent.length,
        chargers: localOnline,
      };
      return {
        clustered: true,
        localNode: node,
        windowMs: ACTIVITY_WINDOW_MS,
        generatedAt,
        nodes: [localNode, ...peerNodes],
        rosterLinks,
        offlineChargers,
      };
    },
    /** Tells the other boards this one is leaving, then stops listening. */
    async close() {
      // An announce in flight is not waited for: a slow store must not hold up
      // cleanup. A join in flight sees `closed` and leaves again.
      closed = true;
      clearInterval(timer);
      [...pending.keys()].forEach((id) => settle(id, null));
      const adapter = joined;
      await send({ type: "bye" });
      joined = null;
      if (adapter) await leaveRoster(adapter, receive);
      nodes.clear();
      namesakes.clear();
    },
  };
}
