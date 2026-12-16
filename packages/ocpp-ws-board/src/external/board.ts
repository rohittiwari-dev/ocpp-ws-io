import { randomUUID } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { clearInterval, setInterval } from "node:timers";
import type { MiddlewareHandler } from "hono";
import { Hono } from "hono";
import { getStandardValidator, unchecked } from "ocpp-ws-io";
import {
  EXPORT_MEDIA_TYPES,
  type ExportFormat,
  encodeRows,
  isExportFormat,
  MESSAGE_COLUMNS,
  SECURITY_EVENT_COLUMNS,
} from "../lib/tabular.js";
import type {
  BoardEnvironment,
  CommandRecord,
  CommandRequest,
  CommandTemplate,
  CommandValidation,
} from "../types/operations.js";
import { createAdapterHealth } from "./adapter-health.js";
import {
  clearSessionCookieHeader,
  createAuthLayer,
  parseSessionCookie,
  sessionCookieHeader,
} from "./auth.js";
import { createClusterRoster, readClusterOptions } from "./cluster.js";
import { createIntegrations } from "./integrations.js";
import { readMeters } from "./meters.js";
import { createPersistence } from "./persist.js";
import { createBoardPlugin, jsonValue } from "./plugin.js";
import { requiredTemplate } from "./schema-template.js";
import { SSEBroker } from "./sse.js";
import { CompressedMemoryStore } from "./store.js";
import type {
  BoardOptions,
  BoardStorageAdapter,
  BoardUser,
  JsonValue,
  LoginCredentials,
  StoreOptions,
} from "./types.js";

function isBoardStorageAdapter(
  candidate: StoreOptions | BoardStorageAdapter,
): candidate is BoardStorageAdapter {
  return (
    typeof candidate === "object" &&
    candidate !== null &&
    "getMessages" in candidate &&
    typeof candidate.getMessages === "function"
  );
}

/** Rows one export may hold, whatever a custom store retains. */
const EXPORT_ROW_LIMIT = 100_000;
const EXPORT_FORMAT_ERROR = "format must be csv, ndjson or json";

/** A download of encoded rows. CSV starts with a BOM so spreadsheets read UTF-8. */
function attachment(format: ExportFormat, name: string, body: string) {
  const date = new Date().toISOString().slice(0, 10);
  return new Response(format === "csv" ? `\uFEFF${body}` : body, {
    headers: {
      "Content-Type": EXPORT_MEDIA_TYPES[format],
      "Content-Disposition": `attachment; filename="${name}-${date}.${format}"`,
      "Cache-Control": "no-store",
    },
  });
}

/** Commands kept in the history; pending commands are never dropped. */
const COMMAND_HISTORY_LIMIT = 200;

/** `basePath` as the board uses it: `"/a/b"`, or `""` for the root. */
export function normalizeBasePath(basePath: string | undefined): string {
  return basePath && basePath !== "/"
    ? `/${basePath.split("/").filter(Boolean).join("/")}`
    : "";
}

/**
 * An action name the board sends or checks. Matches "Reset",
 * "SetChargingProfile", "Vendor.Action_1"; rejects "1Reset", "Reset now",
 * "" and names over 128 characters.
 * https://regex101.com/?regex=%5E%5BA-Za-z%5D%5BA-Za-z0-9_.%3A-%5D%7B0%2C127%7D%24&testString=Reset%0ASetChargingProfile%0AVendor.Action_1%0A1Reset%0AReset%20now&flags=gm&flavor=javascript
 */
const OCPP_ACTION = /^[A-Za-z][A-Za-z0-9_.:-]{0,127}$/;

/** UTC offsets run from -12:00 to +14:00. */
const MAX_UTC_OFFSET_MINUTES = 840;
/** Messages read for a charger's meters when the store reports no limit: the default store's size. */
const DEFAULT_METER_SCAN = 10_000;
/**
 * How the board closes a charger: the close frame goes out at once, so the
 * charger gets the code and reason, and a peer that never answers it is
 * dropped after the timeout.
 */
const OPERATOR_CLOSE_TIMEOUT_MS = 5000;
const NORMAL_CLOSURE = 1000;
const HTTP_CONFLICT = 409;
const HTTP_BAD_GATEWAY = 502;
/** The user when the board runs without auth (`mode: "none"`). */
const LOCAL_OPERATOR: BoardUser = { name: "Local operator", role: "operator" };

export function createBoard(options: BoardOptions = {}) {
  const clusterSettings = options.cluster
    ? readClusterOptions(options.cluster, () => plugin.serverRef)
    : null;
  const basePath = normalizeBasePath(options.basePath);
  const store = !options.store
    ? new CompressedMemoryStore()
    : isBoardStorageAdapter(options.store)
      ? options.store
      : new CompressedMemoryStore(options.store);
  const auth = createAuthLayer(options?.auth || { mode: "none" });
  const integrations = createIntegrations(store);
  const messageBroker = new SSEBroker(options.sseHeartbeatMs);
  const telemetryBroker = new SSEBroker(options.sseHeartbeatMs);
  const securityBroker = new SSEBroker(options.sseHeartbeatMs);
  const commands: CommandRecord[] = [];
  const persistOptions =
    options.store && !isBoardStorageAdapter(options.store)
      ? options.store.persist
      : undefined;
  const persistence =
    persistOptions && store instanceof CompressedMemoryStore
      ? createPersistence(
          store,
          commands,
          COMMAND_HISTORY_LIMIT,
          persistOptions,
        )
      : null;
  let sampling = false;
  const telemetryInterval = setInterval(async () => {
    if (sampling) return;
    sampling = true;
    try {
      telemetryBroker.emit("telemetry", await store.getTelemetry());
    } catch {
      telemetryBroker.emit("unavailable", {
        error: "Telemetry storage unavailable",
      });
    } finally {
      sampling = false;
    }
  }, 2000);
  telemetryInterval.unref();
  // The callbacks run once a server has the plugin, after createBoard returns.
  const plugin = createBoardPlugin(store, {
    onMessage: (message) => messageBroker.emit("message", message),
    onSecurityEvent: (event) => securityBroker.emit("security", event),
    onConnection: (record) => cluster?.up(record),
    onDisconnect: (identity) => cluster?.down(identity),
  });
  // After the plugin: the roster reads plugin.serverRef as it starts.
  const cluster = clusterSettings
    ? createClusterRoster(clusterSettings, async () => store.getConnections())
    : null;
  const adapterHealth = createAdapterHealth(async () => {
    const server = plugin.serverRef;
    return server ? jsonValue(await server.adapterMetrics()) : null;
  });
  const app = new Hono<BoardEnvironment>();
  app.onError((error, c) =>
    c.json({ error: error.message || "Board request failed" }, 500),
  );
  // The public origin says how the browser reaches the board, behind a TLS
  // proxy too; without one, the request itself does.
  const servedOverHttps = (requestUrl: string) =>
    new URL(options.publicOrigin ?? requestUrl).protocol === "https:";
  app.use("/api/*", async (c, next) => {
    c.header("Cache-Control", "no-store");
    const origin = c.req.header("origin");
    if (
      !["GET", "HEAD", "OPTIONS"].includes(c.req.method) &&
      origin &&
      origin !==
        (options.publicOrigin
          ? new URL(options.publicOrigin).origin
          : new URL(c.req.url).origin)
    ) {
      return c.json({ error: "Cross-origin mutations are not allowed" }, 403);
    }
    await next();
  });
  const requireAuth: MiddlewareHandler<BoardEnvironment> = async (c, next) => {
    if (!auth.requiresAuth()) {
      c.set("user", LOCAL_OPERATOR);
      return next();
    }
    const id = parseSessionCookie(c.req.header("cookie"));
    const session = id ? auth.getSession(id) : undefined;
    if (!session)
      return c.json({ error: "Session expired. Sign in again." }, 401);
    c.set("user", session.user);
    await next();
  };
  const operatorOnly: MiddlewareHandler<BoardEnvironment> = async (c, next) => {
    if (c.get("user").role !== "operator")
      return c.json(
        { error: "Viewers can only read. Sign in as an operator to do this." },
        403,
      );
    await next();
  };
  app.post("/api/auth/login", async (c) => {
    let body: LoginCredentials;
    try {
      body = await c.req.json<LoginCredentials>();
    } catch {
      return c.json({ error: "Invalid JSON" }, 400);
    }
    if (
      !body ||
      typeof body !== "object" ||
      [body.token, body.username, body.password].some(
        (value) => value !== undefined && typeof value !== "string",
      )
    )
      return c.json({ error: "Invalid credentials format" }, 400);
    const user = await auth.authenticate(body);
    if (!user)
      return c.json({ success: false, error: "Invalid credentials" }, 401);
    c.header(
      "Set-Cookie",
      sessionCookieHeader(auth.createSession(user), servedOverHttps(c.req.url)),
    );
    return c.json({
      success: true,
      user: { name: user.name, role: user.role },
    });
  });
  app.get("/api/auth/session", (c) => {
    if (!auth.requiresAuth())
      return c.json({
        authenticated: true,
        user: LOCAL_OPERATOR,
        authMode: "disabled",
      });
    const id = parseSessionCookie(c.req.header("cookie"));
    const session = id ? auth.getSession(id) : undefined;
    return c.json({
      authenticated: Boolean(session),
      user: session?.user,
      authMode: auth.getAuthMode(),
    });
  });
  app.post("/api/auth/logout", (c) => {
    const id = parseSessionCookie(c.req.header("cookie"));
    if (id) auth.destroySession(id);
    c.header(
      "Set-Cookie",
      clearSessionCookieHeader(servedOverHttps(c.req.url)),
    );
    return c.json({ success: true });
  });
  app.use("/api/*", requireAuth);
  app.get("/api/overview", async (c) => c.json(await store.getOverview()));
  app.get("/api/connections", async (c) => {
    await plugin.flush();
    const local = await store.getConnections();
    return c.json(cluster ? cluster.merge(local) : local);
  });
  app.get("/api/connections/:identity", async (c) => {
    const identity = c.req.param("identity");
    const stored = await store.getConnection(identity);
    const connection = cluster ? cluster.one(identity, stored) : stored;
    if (!connection) return c.json({ error: "Station record not found" }, 404);
    return c.json({
      ...connection,
      messages: await store.getMessages({ identity, limit: 100 }),
    });
  });
  app.get("/api/connections/:identity/meters", async (c) => {
    const identity = c.req.param("identity");
    const offset = Number(c.req.query("offset") ?? 0);
    if (!Number.isInteger(offset) || Math.abs(offset) > MAX_UTC_OFFSET_MINUTES)
      return c.json(
        {
          error:
            "offset is the viewer's UTC offset in minutes, from -840 to 840",
        },
        400,
      );
    await plugin.flush();
    const messages = await store.getMessages({
      identity,
      limit: store.limits?.messages ?? DEFAULT_METER_SCAN,
    });
    return c.json(
      readMeters(identity, messages, {
        now: Date.now(),
        offsetMinutes: offset,
      }),
    );
  });
  async function closeClient(identity: string, reason: string) {
    const client = plugin.serverRef?.getLocalClient(identity);
    if (!client) return false;
    await client.close({
      code: NORMAL_CLOSURE,
      reason,
      awaitPending: false,
      timeoutMs: OPERATOR_CLOSE_TIMEOUT_MS,
    });
    await plugin.flush();
    return true;
  }
  /**
   * Closes the charger's connection on whichever node holds it. Before
   * ocpp-ws-io 3.2.1 the server has no disconnectClient, and only a charger
   * on this node can be closed.
   */
  async function disconnectAnywhere(identity: string, reason: string) {
    const server = plugin.serverRef;
    if (!server?.disconnectClient) return closeClient(identity, reason);
    const closed = await server.disconnectClient(identity, {
      code: NORMAL_CLOSURE,
      reason,
      awaitPending: false,
      timeoutMs: OPERATOR_CLOSE_TIMEOUT_MS,
    });
    if (closed) await plugin.flush();
    return closed;
  }
  app.post("/api/connections/:identity/disconnect", operatorOnly, async (c) => {
    const identity = c.req.param("identity");
    try {
      if (!(await disconnectAnywhere(identity, "Board operator disconnect")))
        return c.json(
          {
            error: cluster
              ? "Station is not connected to any node"
              : "Station is not connected on this node",
          },
          HTTP_CONFLICT,
        );
    } catch (error: unknown) {
      const failure = error instanceof Error ? error : new Error(String(error));
      return c.json(
        {
          error: `The node holding the station did not close it: ${failure.message}`,
        },
        HTTP_BAD_GATEWAY,
      );
    }
    return c.json({ success: true, disconnected: true });
  });
  app.post("/api/connections/:identity/reconnect", operatorOnly, (c) =>
    c.json(
      {
        success: false,
        error:
          "A physical station must reconnect itself. The board does not impersonate stations. Use Reset on an online station if supported.",
      },
      409,
    ),
  );
  const purge: MiddlewareHandler<BoardEnvironment> = async (c) => {
    const identity = c.req.param("identity") ?? "";
    if (!(await store.getConnection(identity)))
      return c.json({ error: "Station record not found" }, 404);
    const disconnected = await closeClient(identity, "Board operator purge");
    const record = await store.getConnection(identity);
    if (!disconnected && record?.status === "online")
      return c.json(
        {
          error:
            "Disconnect the station on its owning node before removing its record.",
        },
        409,
      );
    await store.purgeConnection(identity);
    return c.json({ success: true, disconnected });
  };
  app.post("/api/connections/:identity/purge", operatorOnly, purge);
  app.delete("/api/connections/:identity", operatorOnly, purge);
  app.get("/api/messages", async (c) =>
    c.json(
      await store.getMessages({
        limit: bounded(c.req.query("limit"), 100, 1000),
        offset: bounded(c.req.query("offset"), 0, 1_000_000),
        identity: c.req.query("identity"),
        method: c.req.query("method"),
        direction: c.req.query("direction"),
      }),
    ),
  );
  app.get("/api/messages/export", async (c) => {
    const format = c.req.query("format") ?? "ndjson";
    if (!isExportFormat(format))
      return c.json({ error: EXPORT_FORMAT_ERROR }, 400);
    const rows = await store.getMessages({
      limit: EXPORT_ROW_LIMIT,
      identity: c.req.query("identity"),
      method: c.req.query("method"),
      direction: c.req.query("direction"),
    });
    return attachment(
      format,
      "messages",
      encodeRows(format, rows, MESSAGE_COLUMNS),
    );
  });
  app.get("/api/messages/stream", () => streamSSE(messageBroker));
  app.get("/api/telemetry", async (c) => c.json(await store.getTelemetry()));
  app.get("/api/telemetry/history", async (c) =>
    c.json(await store.getTelemetryHistory()),
  );
  app.get("/api/telemetry/stream", () => streamSSE(telemetryBroker));
  app.get("/api/security-events", async (c) =>
    c.json({
      events: await store.getSecurityEvents({
        limit: bounded(c.req.query("limit"), 100, 1000),
        offset: bounded(c.req.query("offset"), 0, 1_000_000),
        category: c.req.query("category"),
        identity: c.req.query("identity"),
      }),
      totalCount: await store.getSecurityEventCount(),
    }),
  );
  app.get("/api/security-events/export", async (c) => {
    const format = c.req.query("format") ?? "ndjson";
    if (!isExportFormat(format))
      return c.json({ error: EXPORT_FORMAT_ERROR }, 400);
    const rows = await store.getSecurityEvents({
      limit: EXPORT_ROW_LIMIT,
      category: c.req.query("category"),
      identity: c.req.query("identity"),
    });
    return attachment(
      format,
      "security-events",
      encodeRows(format, rows, SECURITY_EVENT_COLUMNS),
    );
  });
  app.get("/api/security-events/stream", () => streamSSE(securityBroker));
  app.get("/api/errors", async (c) =>
    c.json({
      errors: await store.getErrors({
        limit: bounded(c.req.query("limit"), 100, 1000),
        offset: bounded(c.req.query("offset"), 0, 1_000_000),
        category: c.req.query("category"),
        identity: c.req.query("identity"),
      }),
      totalCount: await store.getErrorCount(),
    }),
  );
  app.get("/api/system-events", async (c) =>
    c.json(
      await store.getSystemEvents({
        limit: bounded(c.req.query("limit"), 100, 1000),
        offset: bounded(c.req.query("offset"), 0, 1_000_000),
        type: c.req.query("type"),
      }),
    ),
  );
  app.get("/api/smart-charge", (c) =>
    c.json({
      connected: store.smartChargeConnected ?? false,
      sessions: store.smartChargeSessions
        ? [...store.smartChargeSessions.values()]
        : [],
      engineConfig: store.smartChargeConfig ?? {},
      dispatchErrors: store.dispatchErrors ?? [],
    }),
  );
  app.get("/api/proxy", async (c) => {
    const events = await store.getProxyEvents();
    return c.json({
      connected: store.proxyConnected ?? false,
      events,
      totalTranslations: events.length,
      translationErrors: events.filter((event) => event.error).length,
      sessions: integrations.proxySessions(events),
    });
  });
  app.get("/api/server", async (c) => {
    const server = plugin.serverRef;
    return c.json({
      attached: Boolean(server),
      state: server?.state ?? "DETACHED",
      stats: server?.stats() ?? null,
      adapterMetrics: server ? jsonValue(await server.adapterMetrics()) : null,
      protocols: [
        ...new Set(
          [...(server?.clients ?? [])]
            .map((client) => client.protocol)
            .filter(Boolean),
        ),
      ],
      commandsEnabled: options.commandsEnabled !== false && Boolean(server),
      retention: {
        commands: COMMAND_HISTORY_LIMIT,
        store: store.limits ?? null,
      },
      cluster: cluster?.info() ?? null,
    });
  });
  app.get("/api/adapter-health", async (c) =>
    c.json(await adapterHealth.report()),
  );
  app.get("/api/commands", (c) => c.json(commands));
  // Schema checks read the built-in OCA schemas. They never block a send:
  // conformance tests send invalid payloads on purpose.
  const schemaId = (method: string) => `urn:${method}.req`;
  const methodName = (value: JsonValue | undefined): value is string =>
    typeof value === "string" && OCPP_ACTION.test(value);
  app.post("/api/commands/validate", async (c) => {
    let body: JsonValue;
    try {
      body = await c.req.json<JsonValue>();
    } catch {
      return c.json({ error: "Invalid JSON" }, 400);
    }
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      typeof body.protocol !== "string" ||
      !methodName(body.method) ||
      body.params === undefined
    )
      return c.json({ error: "Provide a protocol, an action and params" }, 400);
    const validator = getStandardValidator(body.protocol);
    const id = schemaId(body.method);
    const result: CommandValidation = validator?.hasSchema(id)
      ? { known: true, issues: validator.check(id, body.params) }
      : { known: false, issues: [] };
    return c.json(result);
  });
  app.get("/api/commands/template", (c) => {
    const protocol = c.req.query("protocol") ?? "";
    const method = c.req.query("method");
    const schema = methodName(method)
      ? getStandardValidator(protocol)?.schemaFor(schemaId(method))
      : undefined;
    const result: CommandTemplate = schema
      ? { known: true, template: requiredTemplate(schema) }
      : { known: false, template: {} };
    return c.json(result);
  });
  app.post("/api/commands", operatorOnly, async (c) => {
    if (options.commandsEnabled === false)
      return c.json({ error: "Commands are disabled for this board" }, 403);
    const server = plugin.serverRef;
    if (!server)
      return c.json({ error: "Board plugin is not attached to a server" }, 503);
    let body: JsonValue;
    try {
      body = await c.req.json<JsonValue>();
    } catch {
      return c.json({ error: "Invalid JSON" }, 400);
    }
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      typeof body.identity !== "string" ||
      !body.identity.trim() ||
      !methodName(body.method) ||
      !body.params ||
      typeof body.params !== "object" ||
      Array.isArray(body.params) ||
      typeof body.protocol !== "string" ||
      typeof body.timeoutMs !== "number" ||
      !Number.isInteger(body.timeoutMs) ||
      body.timeoutMs < 1000 ||
      body.timeoutMs > 120000
    )
      return c.json(
        {
          error:
            "Provide a station, action, protocol, JSON object and timeout from 1000 to 120000 ms",
        },
        400,
      );
    const client = server.getLocalClient(body.identity);
    const remote = client ? undefined : cluster?.find(body.identity);
    if (!client && !remote)
      return c.json(
        {
          error: cluster
            ? "Station is not connected to any node"
            : "Station is not connected on this node",
        },
        409,
      );
    if ((client ? client.protocol : remote?.protocol) !== body.protocol)
      return c.json(
        { error: "Station protocol changed. Refresh before sending." },
        409,
      );
    if (commands.filter((command) => command.status === "pending").length >= 20)
      return c.json(
        { error: "Too many pending commands. Wait for a response." },
        429,
      );
    const request: CommandRequest = {
      identity: body.identity,
      method: body.method,
      protocol: body.protocol,
      timeoutMs: body.timeoutMs,
      params: body.params,
    };
    const record: CommandRecord = {
      ...request,
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      status: "pending",
      operator: c.get("user").name,
    };
    commands.unshift(record);
    if (commands.length > COMMAND_HISTORY_LIMIT) {
      const index = commands
        .map((entry) => entry.status !== "pending")
        .lastIndexOf(true);
      if (index >= 0) commands.splice(index, 1);
    }
    const start = Date.now();
    try {
      record.result = jsonValue(
        await server.sendToClient(
          request.identity,
          unchecked(request.method),
          request.params,
          { timeoutMs: request.timeoutMs },
        ),
      );
      record.status = "succeeded";
    } catch (error) {
      record.status = "failed";
      record.error = error instanceof Error ? error.message : "Command failed";
    }
    record.durationMs = Date.now() - start;
    return c.json(record);
  });
  app.all("/api/*", (c) => c.json({ error: "API route not found" }, 404));
  const publicDir = resolve(__dirname, "public");
  app.get("/*", async (c) => {
    const filePath = resolve(
      publicDir,
      (basePath && c.req.path.startsWith(`${basePath}/`)
        ? c.req.path.slice(basePath.length)
        : c.req.path
      ).replace(/^\//, "") || "index.html",
    );
    if (!filePath.startsWith(publicDir + sep)) return c.text("Not found", 404);
    const mime: Record<string, string> = {
      html: "text/html",
      js: "application/javascript",
      css: "text/css",
      svg: "image/svg+xml",
      png: "image/png",
      ico: "image/x-icon",
      json: "application/json",
      woff2: "font/woff2",
      woff: "font/woff",
      webmanifest: "application/manifest+json",
    };
    try {
      if ((await stat(filePath)).isFile() && !filePath.endsWith("index.html")) {
        c.header(
          "Content-Type",
          mime[filePath.split(".").pop() ?? ""] ?? "application/octet-stream",
        );
        return c.body(await readFile(filePath));
      }
    } catch {
      /* SPA routes are handled below. */
    }
    if (/\.(js|css|woff2?|png|svg|ico|webmanifest)$/.test(c.req.path))
      return c.text("Asset not found", 404);
    try {
      const html = await readFile(join(publicDir, "index.html"), "utf-8");
      const safeBase = basePath
        .replaceAll("&", "&amp;")
        .replaceAll('"', "&quot;")
        .replaceAll("<", "&lt;");
      return c.html(
        html.replace(
          "<head>",
          `<head><base href="${safeBase}/"><meta name="ocpp-board-base" content="${safeBase}">`,
        ),
      );
    } catch {
      return c.text(
        "Board UI not built. Run npm run build:ui in ocpp-ws-board.",
        404,
      );
    }
  });
  return {
    app,
    plugin,
    store,
    messageBroker,
    telemetryBroker,
    securityBroker,
    connectSmartCharge: integrations.connectSmartCharge,
    connectProxy: integrations.connectProxy,
    proxyMiddleware: integrations.proxyMiddleware,
    /**
     * Settles once a `persist` snapshot is loaded and, with `cluster`, once
     * the board has joined the roster channel. Never rejects.
     */
    ready: allReady(persistence?.ready, cluster?.ready),
    /** Stops the board's timers and streams. With `persist`, settles after the last save. */
    cleanup: async () => {
      integrations.cleanup();
      adapterHealth.cleanup();
      auth.cleanup();
      clearInterval(telemetryInterval);
      messageBroker.close();
      telemetryBroker.close();
      securityBroker.close();
      await cluster?.close();
      await persistence?.close();
    },
  };
}
async function allReady(...steps: (Promise<void> | undefined)[]) {
  await Promise.all(steps);
}
function bounded(value: string | undefined, fallback: number, max: number) {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed)
    ? Math.max(0, Math.min(max, Math.floor(parsed)))
    : fallback;
}
function streamSSE(broker: SSEBroker): Response {
  let unsubscribe = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();
      unsubscribe = broker.subscribe((data) => {
        if ((controller.desiredSize ?? 0) < -100) {
          unsubscribe();
          controller.close();
          return;
        }
        try {
          controller.enqueue(encoder.encode(data));
        } catch {
          unsubscribe();
        }
      });
      controller.enqueue(encoder.encode("event: connected\ndata: {}\n\n"));
    },
    cancel() {
      unsubscribe();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
