/**
 * modular-usage.ts — the same typed patterns as single-usage.ts, organised
 * the way a real CSMS / charging-station codebase is: one handler module per
 * OCPP version, typed standalone handler functions, and small `register*`
 * functions that wire them into a server, a route or a client.
 *
 * In a real project each `// ── module: … ──` block is its own file; they are
 * kept in one file here so the example stays self-contained.
 *
 * Typechecks with zero errors against the library as published (no casts to
 * `any`, no `@ts-ignore`).
 */
import {
  type ConnectionOf,
  type DuplicateConnectionPolicy,
  type HandlerOf,
  NOREPLY,
  type OCPP16,
  type OCPP201,
  OCPPClient,
  type OCPPRouter,
  OCPPServer,
  type OCPPServerClient,
  type SendHandlerOf,
  type ServerOptions,
} from "ocpp-ws-io";

// ── module: ocpp/protocols.ts ─────────────────────────────────────
// Handler, context and value types all come from the library:
// HandlerOf<V, M>, SendHandlerOf<V, M>, OCPP16.*, OCPP201.*, OCPP21.*.

/** The protocols this CSMS speaks: one source of truth for every module. */
export const CSMS_PROTOCOLS = ["ocpp1.6", "ocpp2.0.1", "ocpp2.1"] as const;
export type CsmsProtocol = (typeof CSMS_PROTOCOLS)[number];

// ── module: ocpp/enums.ts ─────────────────────────────────────────
// Prefer `as const` objects checked against the library's named types;
// keep a legacy enum only behind typed conversions.

export const RegistrationStatus = {
  Accepted: "Accepted",
  Pending: "Pending",
  Rejected: "Rejected",
} as const satisfies Record<
  OCPP16.RegistrationStatus,
  OCPP16.RegistrationStatus
>;

/** A legacy enum that must stay (e.g. persisted in a database). */
export enum LegacyRegistrationStatus {
  Accepted = "Accepted",
  Pending = "Pending",
  Rejected = "Rejected",
}
/** A legacy enum of action names. */
export enum LegacyAction {
  Heartbeat = "Heartbeat",
  StatusNotification = "StatusNotification",
  Reset = "Reset",
}

/**
 * Library value -> legacy enum. Enums are nominal: `"Accepted"` is not
 * assignable to `LegacyRegistrationStatus` (TS2322), so convert through a
 * total table. A new schema value is a compile error here until mapped.
 */
export const toLegacyStatus: Record<
  OCPP16.RegistrationStatus,
  LegacyRegistrationStatus
> = {
  Accepted: LegacyRegistrationStatus.Accepted,
  Pending: LegacyRegistrationStatus.Pending,
  Rejected: LegacyRegistrationStatus.Rejected,
};
// Enum -> library value needs no conversion: a string enum member is
// assignable to its matching literal ("Accepted"), and names an action in
// handle() and call() as its string does.

// ── module: ocpp/v16/handlers.ts ──────────────────────────────────
export const bootNotification16: HandlerOf<
  "ocpp1.6",
  "BootNotification"
> = async ({ params }) => {
  console.log("[1.6] boot", params.chargePointVendor, params.chargePointModel);
  return {
    status: LegacyRegistrationStatus.Accepted, // enum member -> literal: OK
    currentTime: new Date().toISOString(),
    interval: 300,
  };
};

export const startTransaction16: HandlerOf<"ocpp1.6", "StartTransaction"> = ({
  params,
}) => ({
  transactionId: Date.now() % 1_000_000,
  idTagInfo: { status: params.idTag ? "Accepted" : "Invalid" },
});

export const meterValues16: HandlerOf<"ocpp1.6", "MeterValues"> = ({
  params,
}) => {
  console.log("[1.6] meter values for connector", params.connectorId);
  return {};
};

// ── module: ocpp/v201/handlers.ts ─────────────────────────────────
export const bootNotification201: HandlerOf<
  "ocpp2.0.1",
  "BootNotification"
> = async ({ params }) => {
  const reason: OCPP201.BootReasonEnumType = params.reason;
  return {
    status:
      reason === "Watchdog"
        ? RegistrationStatus.Pending
        : RegistrationStatus.Accepted,
    currentTime: new Date().toISOString(),
    interval: 300,
  };
};

export const transactionEvent201: HandlerOf<
  "ocpp2.0.1",
  "TransactionEvent"
> = ({ params }) => {
  console.log(
    "[2.0.1] tx",
    params.transactionInfo.transactionId,
    params.eventType,
  );
  return {};
};

// ── module: ocpp/v21/handlers.ts ──────────────────────────────────
export const bootNotification21: HandlerOf<
  "ocpp2.1",
  "BootNotification"
> = async ({ params, signal }) => {
  if (signal.aborted) return NOREPLY;
  return {
    status: params.reason === "PowerUp" ? "Accepted" : "Pending",
    currentTime: new Date().toISOString(),
    interval: 300,
  };
};

export const periodicEventStream21: SendHandlerOf<
  "ocpp2.1",
  "NotifyPeriodicEventStream"
> = ({ params }) => {
  console.log("[2.1] stream", params.id, params.data.map((d) => d.v).join(","));
};

// ── module: ocpp/shared/handlers.ts ───────────────────────────────
// Version-agnostic: registered once, answers every version defining the action.
// Checking ctx.protocol narrows ctx.params to that version's request.

export const statusNotificationAnyVersion: HandlerOf<
  CsmsProtocol,
  "StatusNotification"
> = (ctx) => {
  if (ctx.protocol === "ocpp1.6") {
    console.log("[1.6] connector", ctx.params.connectorId, ctx.params.status);
  } else {
    console.log(
      `[${ctx.protocol}] evse`,
      ctx.params.evseId,
      ctx.params.connectorStatus,
    );
  }
  return {};
};

export const heartbeatAnyVersion: HandlerOf<
  CsmsProtocol,
  "Heartbeat"
> = () => ({
  currentTime: new Date().toISOString(),
});

// ── module: ocpp/register.ts ──────────────────────────────────────
// Wiring: each version module registers onto a route typed for the CSMS.

type CsmsRoute = OCPPRouter<CsmsProtocol>;

export function registerOcpp16(route: CsmsRoute): void {
  route
    .handle("ocpp1.6", "BootNotification", bootNotification16)
    .handle("ocpp1.6", "StartTransaction", startTransaction16)
    .handle("ocpp1.6", "MeterValues", meterValues16);
}

export function registerOcpp201(route: CsmsRoute): void {
  route
    .handle("ocpp2.0.1", "BootNotification", bootNotification201)
    .handle("ocpp2.0.1", "TransactionEvent", transactionEvent201);
}

export function registerOcpp21(route: CsmsRoute): void {
  route
    .handle("ocpp2.1", "BootNotification", bootNotification21)
    .handle("ocpp2.1", "NotifyPeriodicEventStream", periodicEventStream21);
}

export function registerShared(route: CsmsRoute): void {
  route
    .handle(LegacyAction.StatusNotification, statusNotificationAnyVersion)
    .handle(LegacyAction.Heartbeat, heartbeatAnyVersion);
}

/** Per-connection logic: narrow to the negotiated protocol before calling. */
export async function onConnection(
  client: OCPPServerClient<CsmsProtocol>,
): Promise<void> {
  switch (client.protocol) {
    case "ocpp1.6": {
      const res = await client.call("ocpp1.6", "ChangeConfiguration", {
        key: "HeartbeatInterval",
        value: "300",
      });
      console.log("[1.6] config", res.status);
      break;
    }
    case "ocpp2.0.1":
    case "ocpp2.1": {
      const res = await client.call(client.protocol, "GetVariables", {
        getVariableData: [
          {
            component: { name: "OCPPCommCtrlr" },
            variable: { name: "HeartbeatInterval" },
          },
        ],
      });
      console.log(
        `[${client.protocol}] variables`,
        res.getVariableResult.length,
      );
      break;
    }
    default:
      break;
  }
  // Or let forProtocol() narrow the whole connection object.
  await client
    .forProtocol("ocpp2.1")
    ?.call("Reset", { type: "ImmediateAndResume" });
}

// ── module: ocpp/server.ts ────────────────────────────────────────
// duplicateConnection: only "replace" (default) and "reject" exist
// (DuplicateConnectionPolicy). A third mode such as "accept" is NOT
// implemented by the library, in its types or at runtime.

/** Options shared by every server instance; `satisfies` keeps the literals. */
const baseOptions = {
  protocols: CSMS_PROTOCOLS,
  duplicateConnection: "replace",
  callTimeoutMs: 15_000,
} satisfies ServerOptions<CsmsProtocol>;

export function duplicatePolicyFromEnv(
  value: string | undefined,
): DuplicateConnectionPolicy {
  return value === "reject" ? "reject" : "replace";
}

export function createCsms(
  policy: DuplicateConnectionPolicy = "replace",
): OCPPServer<CsmsProtocol> {
  const server = new OCPPServer({
    ...baseOptions,
    duplicateConnection: policy,
  });
  const route = server.route("/ocpp/:identity");
  registerOcpp16(route);
  registerOcpp201(route);
  registerOcpp21(route);
  registerShared(route);
  route.on("client", (client) => {
    onConnection(client).catch((err: Error) =>
      console.error(`[csms] ${client.identity}: ${err.message}`),
    );
  });
  return server;
}

/** A connection registry typed from the server itself. */
export const connections = new Map<
  string,
  ConnectionOf<OCPPServer<CsmsProtocol>>
>();

// ── module: station/v16.ts ── (charging-station side) ─────────────
export function registerStation16(cp: OCPPClient<"ocpp1.6">): void {
  cp.handle("Reset", ({ params }) => ({
    status: params.type === "Soft" ? "Accepted" : "Rejected",
  }));
  cp.handle("ChangeConfiguration", ({ params }) => ({
    status: params.key === "HeartbeatInterval" ? "Accepted" : "NotSupported",
  }));
}
export async function bootStation16(
  cp: OCPPClient<"ocpp1.6">,
): Promise<LegacyRegistrationStatus> {
  const res = await cp.call("BootNotification", {
    chargePointVendor: "Acme",
    chargePointModel: "X1",
  });
  return toLegacyStatus[res.status]; // library value -> legacy enum, no cast
}

// ── module: station/v201.ts ───────────────────────────────────────
export function registerStation201(cp: OCPPClient<"ocpp2.0.1">): void {
  cp.handle("Reset", async ({ params }) => ({
    status: params.type === "OnIdle" ? "Scheduled" : "Accepted",
  }));
  cp.handle("GetVariables", ({ params }) => ({
    getVariableResult: params.getVariableData.map((d) => ({
      attributeStatus: "Accepted" as const,
      attributeValue: "300",
      component: d.component,
      variable: d.variable,
    })),
  }));
}
export async function bootStation201(
  cp: OCPPClient<"ocpp2.0.1">,
): Promise<void> {
  const res = await cp.call("BootNotification", {
    reason: "PowerUp",
    chargingStation: { model: "X2", vendorName: "Acme" },
  });
  console.log("[2.0.1] boot", res.status, res.interval);
}

// ── module: station/v21.ts ────────────────────────────────────────
export function registerStation21(cp: OCPPClient<"ocpp2.1">): void {
  cp.handle("Reset", ({ params }) => ({
    status: params.type === "ImmediateAndResume" ? "Scheduled" : "Accepted",
  }));
  cp.handle("GetVariables", ({ params }) => ({
    getVariableResult: params.getVariableData.map((d) => ({
      attributeStatus: "Accepted" as const,
      attributeValue: "300",
      component: d.component,
      variable: d.variable,
    })),
  }));
}
export async function runStation21(cp: OCPPClient<"ocpp2.1">): Promise<void> {
  await cp.call("BootNotification", {
    reason: "PowerUp",
    chargingStation: { model: "X3", vendorName: "Acme" },
  });
  await cp.send("NotifyPeriodicEventStream", {
    id: 7,
    pending: 0,
    basetime: new Date().toISOString(),
    data: [{ t: 0, v: "11.2" }],
  });
}

// ── module: main.ts ───────────────────────────────────────────────
export async function main(): Promise<void> {
  const csms = createCsms(duplicatePolicyFromEnv(process.env.OCPP_DUPLICATES));
  csms.on("client", (client) => {
    connections.set(client.identity, client);
  });
  await csms.listen(5000);

  const cp16 = new OCPPClient({
    identity: "CP-16",
    endpoint: "ws://localhost:5000/ocpp",
    protocols: ["ocpp1.6"],
  });
  registerStation16(cp16);
  await cp16.connect();
  console.log("[1.6] registered as", await bootStation16(cp16));

  const cp201 = new OCPPClient({
    identity: "CP-201",
    endpoint: "ws://localhost:5000/ocpp",
    protocols: ["ocpp2.0.1"],
  });
  registerStation201(cp201);
  await cp201.connect();
  await bootStation201(cp201);

  const cp21 = new OCPPClient({
    identity: "CP-21",
    endpoint: "ws://localhost:5000/ocpp",
    protocols: ["ocpp2.1"],
  });
  registerStation21(cp21);
  await cp21.connect();
  await runStation21(cp21);

  await csms.sendToClient("CP-201", "ocpp2.0.1", "Reset", { type: "OnIdle" });
}

if (import.meta.main) await main();
