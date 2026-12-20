import { randomUUID } from "node:crypto";
import type {
  OCPPRequestType,
  OCPPResponseType,
} from "../../generated/index.js";
import type {
  ProxyPayload,
  TranslationContext,
  TranslationMap,
} from "../core/types.js";
import { statusMap16to21 } from "./status-enums.js";

/**
 * The next 1.6 transaction id when the session store has no
 * nextTransactionId(). It starts at the seconds since 2020-01-01, so a
 * restarted proxy gives higher ids than before, unless it gave more than one
 * a second on average (report X3). Counted from 2020, not 1970, it fits the
 * 32-bit integer many chargers keep it in until 2088.
 */
let txIdCounter = Math.floor((Date.now() - Date.UTC(2020, 0, 1)) / 1000);

/** Session key: the 1.6 ids of transactions started on this connection and not yet stopped. */
const OPEN_TRANSACTIONS = "openTransactions";
/** The charger's last answered StopTransaction, kept to recognise its resend. */
const LAST_STOP = "lastStop";

/**
 * The 2.x connectorId of a 1.6 connector. A 1.6 connector is a 2.x EVSE with
 * one connector, and 2.x counts connectors from 1 within each EVSE ("The id
 * of the connector within the EVSE", X17). Connector 0, the whole charger,
 * stays 0.
 */
const connectorOnEvse = (connectorId: number) => (connectorId === 0 ? 0 : 1);

/**
 * Core profile preset — the only mandatory OCPP 1.6 profile.
 * Covers all 16 Core messages.
 */
export const corePreset: Partial<TranslationMap> = {
  upstream: {
    "ocpp1.6:BootNotification": (params) => ({
      action: "BootNotification",
      payload: {
        reason: "PowerUp",
        chargingStation: {
          model: params.chargePointModel,
          vendorName: params.chargePointVendor,
          firmwareVersion: params.firmwareVersion,
          serialNumber: params.chargePointSerialNumber,
        },
      },
    }),
    "ocpp1.6:Heartbeat": () => ({
      action: "Heartbeat",
      payload: {},
    }),
    "ocpp1.6:StatusNotification": (params) => ({
      action: "StatusNotification",
      payload: {
        timestamp: params.timestamp || new Date().toISOString(),
        connectorStatus: statusMap16to21[params.status] || params.status,
        evseId: params.connectorId,
        connectorId: connectorOnEvse(params.connectorId),
      },
    }),
    "ocpp1.6:Authorize": (params) => ({
      action: "Authorize",
      payload: {
        idToken: {
          idToken: params.idTag,
          type: "ISO14443",
        },
      },
    }),
    "ocpp1.6:StartTransaction": async (params, ctx) => {
      // A charger resends a start whose answer it lost. The resend (same
      // connector, idTag, meterStart and timestamp, as SteVe matches it)
      // keeps its 2.x id, so the CSMS sees one transaction (X16). One record
      // per connector, replaced by the connector's next start.
      const startKey = `txStart_${params.connectorId}`;
      const last = await ctx.session.get<StartRecord>(ctx.identity, startKey);
      const resent =
        last?.idTag === params.idTag &&
        last.meterStart === params.meterStart &&
        last.timestamp === params.timestamp;
      const proxyGeneratedTxId = resent ? last.uuid : randomUUID();
      await ctx.session.set(ctx.identity, startKey, {
        idTag: params.idTag,
        meterStart: params.meterStart,
        timestamp: params.timestamp,
        uuid: proxyGeneratedTxId,
      } satisfies StartRecord);
      await ctx.session.set(ctx.identity, "pendingStartTx", {
        uuid: proxyGeneratedTxId,
        connectorId: params.connectorId,
      });

      return {
        action: "TransactionEvent",
        payload: {
          eventType: "Started",
          timestamp: params.timestamp || new Date().toISOString(),
          triggerReason: "Authorized",
          seqNo: 0,
          transactionInfo: {
            transactionId: proxyGeneratedTxId,
          },
          idToken: {
            idToken: params.idTag,
            type: "ISO14443",
          },
          evse: {
            id: params.connectorId,
            connectorId: connectorOnEvse(params.connectorId),
          },
          meterValue: [
            {
              timestamp: params.timestamp || new Date().toISOString(),
              sampledValue: [
                {
                  value: params.meterStart,
                  measurand: "Energy.Active.Import.Register",
                },
              ],
            },
          ],
        },
      };
    },
    "ocpp1.6:StopTransaction": async (params, ctx) => {
      const numericId = params.transactionId;
      const open = await ctx.session.get<string>(
        ctx.identity,
        `txId_int2uuid_${numericId}`,
      );
      // A charger resends a stop whose answer it lost, after the answer closed
      // the transaction here. The resend goes out as the same event, with the
      // same id and seqNo, as a 2.x charger resubmits a TransactionEvent
      // (MessageAttempts), so the CSMS sees one transaction (testing-3-2 B5).
      const last = open
        ? undefined
        : await ctx.session.get<StopRecord>(ctx.identity, LAST_STOP);
      const resent =
        last?.transactionId === numericId &&
        last.meterStop === params.meterStop &&
        last.timestamp === params.timestamp
          ? last
          : undefined;
      const uuid = open ?? resent?.uuid;
      // 1.6 leaves the reason out only when it is Local (1.6 §6.48).
      const reason = stopReasons[params.reason ?? "Local"];

      return {
        action: "TransactionEvent",
        payload: {
          eventType: "Ended",
          timestamp: params.timestamp || new Date().toISOString(),
          triggerReason: reason.trigger,
          seqNo: open ? await nextSeqNo(ctx, numericId) : (resent?.seqNo ?? 0),
          transactionInfo: {
            transactionId: uuid || randomUUID(),
            stoppedReason: reason.stopped,
          },
          ...(params.idTag
            ? { idToken: { idToken: params.idTag, type: "ISO14443" } }
            : {}),
          meterValue: [
            {
              timestamp: params.timestamp || new Date().toISOString(),
              sampledValue: [
                {
                  value: params.meterStop,
                  measurand: "Energy.Active.Import.Register",
                },
              ],
            },
          ],
        },
      };
    },
    "ocpp1.6:MeterValues": async (params, ctx) => {
      const numericId = params.transactionId;
      const uuid = numericId
        ? await ctx.session.get<string>(
            ctx.identity,
            `txId_int2uuid_${numericId}`,
          )
        : undefined;

      const meterValue = toMeterValues(params.meterValue || []);

      // A TransactionEvent must name its transaction. Readings outside one, or
      // for one the proxy does not know, go as 2.x MeterValues (report H5).
      if (!numericId || !uuid) {
        return {
          action: "MeterValues",
          payload: { evseId: params.connectorId, meterValue },
        };
      }
      return {
        action: "TransactionEvent",
        payload: {
          eventType: "Updated",
          timestamp: new Date().toISOString(),
          triggerReason: "MeterValuePeriodic",
          seqNo: await nextSeqNo(ctx, numericId),
          transactionInfo: { transactionId: uuid },
          evse: {
            id: params.connectorId,
            connectorId: connectorOnEvse(params.connectorId),
          },
          ...(meterValue.length > 0 ? { meterValue } : {}),
        },
      };
    },
  },
  downstream: {
    "ocpp2.1:RequestStartTransaction": (params) => ({
      action: "RemoteStartTransaction",
      payload: {
        connectorId: params.evseId || 1,
        idTag: params.idToken?.idToken,
      },
    }),
    "ocpp2.1:RequestStopTransaction": async (params, ctx) => {
      const uuid = params.transactionId;
      const numericId = uuid
        ? await ctx.session.get<number>(ctx.identity, `txId_uuid2int_${uuid}`)
        : undefined;

      return {
        action: "RemoteStopTransaction",
        payload: {
          transactionId: numericId ?? 0,
        },
      };
    },
    "ocpp2.1:ChangeAvailability": (params) => ({
      action: "ChangeAvailability",
      payload: {
        // A 1.6 connector is a 2.x EVSE; a 2.x connectorId counts from 1
        // within its EVSE, so the EVSE id names the 1.6 connector (X7).
        connectorId: params.evse?.id ?? 0,
        type:
          params.operationalStatus === "Operative"
            ? "Operative"
            : "Inoperative",
      },
    }),
    "ocpp2.1:Reset": async (params, ctx) => {
      // 1.6 resets only the whole station; a station refuses an EVSE reset it
      // cannot do with Rejected (libocpp, B11.FR.10).
      if (params.evseId !== undefined) return { reply: { status: "Rejected" } };
      if (params.type === "OnIdle") {
        // A 1.6 Soft reset stops running transactions (1.6 §5.14); OnIdle
        // must not, so it is refused while one is open.
        const open = await ctx.session.get<number[]>(
          ctx.identity,
          OPEN_TRANSACTIONS,
        );
        if (open && open.length > 0) return { reply: { status: "Rejected" } };
      }
      return {
        action: "Reset",
        payload: {
          // 1.6 has Hard and Soft only. Immediate and ImmediateAndResume end
          // transactions at once, as Hard does (report M10).
          type: params.type === "OnIdle" ? "Soft" : "Hard",
        },
      };
    },
    "ocpp2.1:UnlockConnector": (params) => ({
      action: "UnlockConnector",
      payload: {
        connectorId: params.evseId || params.connectorId || 1,
      },
    }),
    "ocpp2.1:TriggerMessage": (params) => {
      const requestedMessage = triggers[params.requestedMessage];
      // A message 1.6 lacks is answered NotImplemented, as a station answers
      // for a message it does not have (1.6 §5.17; libocpp for 2.x).
      if (!requestedMessage) return { reply: { status: "NotImplemented" } };
      return {
        action: "TriggerMessage",
        payload: {
          requestedMessage,
          connectorId: params.evse?.id,
        },
      };
    },
  },
  responses: {
    "ocpp2.1:BootNotificationResponse": (params) => ({
      currentTime: params.currentTime,
      interval: params.interval,
      status: params.status,
    }),
    "ocpp2.1:HeartbeatResponse": (params) => ({
      currentTime: params.currentTime,
    }),
    "ocpp2.1:StatusNotificationResponse": () => ({}),
    "ocpp2.1:AuthorizeResponse": (params) => ({
      idTagInfo: {
        status: authStatuses[params.idTokenInfo?.status ?? "Accepted"],
      },
    }),
    "ocpp2.1:TransactionEventResponse": async (params, ctx) => {
      const status = authStatuses[params.idTokenInfo?.status ?? "Accepted"];
      // StartTransaction, StopTransaction and MeterValues all become a
      // TransactionEvent. Only StartTransaction.conf carries a transaction id;
      // StopTransaction.conf has an optional idTagInfo and MeterValues.conf
      // nothing (report H4).
      const answered = ctx.call?.original.action;
      const numericId = ctx.call?.original.payload.transactionId;
      if (answered === "MeterValues") {
        // The CSMS has this event: the next one takes the next number (X14).
        const seqNo = ctx.call?.translated.payload.seqNo;
        if (typeof seqNo === "number") {
          await ctx.session.set(
            ctx.identity,
            `txSeqNo_${numericId}`,
            seqNo + 1,
          );
        }
        return {};
      }
      if (answered === "StopTransaction") {
        const open = await ctx.session.get<number[]>(
          ctx.identity,
          OPEN_TRANSACTIONS,
        );
        if (open) {
          await ctx.session.set(
            ctx.identity,
            OPEN_TRANSACTIONS,
            open.filter((id) => id !== numericId),
          );
        }
        // The transaction is over, so its keys go: the session holds only
        // what a reconnecting charger still needs (X6).
        const uuid = ctx.call && transactionIdOf(ctx.call.translated.payload);
        const stop = ctx.call?.original.payload;
        const seqNo = ctx.call?.translated.payload.seqNo;
        if (
          uuid &&
          typeof numericId === "number" &&
          typeof seqNo === "number" &&
          typeof stop?.meterStop === "number" &&
          typeof stop.timestamp === "string"
        ) {
          await ctx.session.set(ctx.identity, LAST_STOP, {
            transactionId: numericId,
            meterStop: stop.meterStop,
            timestamp: stop.timestamp,
            uuid,
            seqNo,
          } satisfies StopRecord);
        }
        await ctx.session.delete(ctx.identity, `txId_int2uuid_${numericId}`);
        await ctx.session.delete(ctx.identity, `txId_uuid2int_${uuid}`);
        await ctx.session.delete(ctx.identity, `txSeqNo_${numericId}`);
        return params.idTokenInfo ? { idTagInfo: { status } } : {};
      }

      // Without ctx.call (a translator driven by hand), the id comes from the
      // session, as before.
      const pending = await ctx.session.get<{ uuid: string }>(
        ctx.identity,
        "pendingStartTx",
      );
      const uuid = ctx.call
        ? transactionIdOf(ctx.call.translated.payload)
        : pending?.uuid;
      // A resent start (X16) already has its 1.6 id.
      const known = uuid
        ? await ctx.session.get<number>(ctx.identity, `txId_uuid2int_${uuid}`)
        : undefined;
      const numericTxId =
        known ??
        (ctx.session.nextTransactionId
          ? await ctx.session.nextTransactionId(ctx.identity)
          : txIdCounter++);

      if (uuid) {
        await ctx.session.set(
          ctx.identity,
          `txId_int2uuid_${numericTxId}`,
          uuid,
        );
        await ctx.session.set(
          ctx.identity,
          `txId_uuid2int_${uuid}`,
          numericTxId,
        );
      }
      if (pending) await ctx.session.delete(ctx.identity, "pendingStartTx");
      const open =
        (await ctx.session.get<number[]>(ctx.identity, OPEN_TRANSACTIONS)) ??
        [];
      await ctx.session.set(ctx.identity, OPEN_TRANSACTIONS, [
        ...open,
        numericTxId,
      ]);

      return {
        idTagInfo: { status },
        transactionId: numericTxId,
      };
    },
  },
  errors: {
    "ocpp2.1:Error": (
      errorCode: string,
      errorDescription: string,
      errorDetails,
    ) => {
      const errorMap: Record<string, string> = {
        SecurityError: "SecurityError",
        FormatViolation: "FormationViolation",
        MessageTypeNotSupported: "NotSupported",
        PropertyConstraintViolation: "PropertyConstraintViolation",
        OccurrenceConstraintViolation: "OccurenceConstraintViolation",
        TypeConstraintViolation: "TypeConstraintViolation",
        GenericError: "GenericError",
        NotImplemented: "NotImplemented",
        NotSupported: "NotSupported",
        ProtocolError: "ProtocolError",
        // 1.6 has no RpcFrameworkError; GenericError is its catch-all.
        RpcFrameworkError: "GenericError",
      };
      return {
        errorCode: errorMap[errorCode] || "InternalError",
        errorDescription,
        errorDetails,
      };
    },
    // A charger's 1.6 CALLERROR on its way to the 2.x CSMS: two codes are
    // spelt differently in 2.x (1.6 errata spells the second right), the rest
    // of 1.6's Table 7 is 2.x's too.
    "ocpp1.6:Error": (
      errorCode: string,
      errorDescription: string,
      errorDetails,
    ) => {
      const errorMap: Record<string, string> = {
        FormationViolation: "FormatViolation",
        OccurenceConstraintViolation: "OccurrenceConstraintViolation",
        OccurrenceConstraintViolation: "OccurrenceConstraintViolation",
        GenericError: "GenericError",
        InternalError: "InternalError",
        NotImplemented: "NotImplemented",
        NotSupported: "NotSupported",
        PropertyConstraintViolation: "PropertyConstraintViolation",
        ProtocolError: "ProtocolError",
        SecurityError: "SecurityError",
        TypeConstraintViolation: "TypeConstraintViolation",
      };
      return {
        errorCode: errorMap[errorCode] || "InternalError",
        errorDescription,
        errorDetails,
      };
    },
  },
};

/**
 * The seqNo of a 1.6 transaction's next TransactionEvent: 1 after Started.
 * It moves on only when the CSMS answers, so an event the charger resends
 * keeps its number (X14).
 */
async function nextSeqNo(
  ctx: TranslationContext,
  transactionId: number,
): Promise<number> {
  return (
    (await ctx.session.get<number>(ctx.identity, `txSeqNo_${transactionId}`)) ??
    1
  );
}

/** The last StartTransaction on a connector, and the 2.x id it was given. */
type StartRecord = {
  idTag: string;
  meterStart: number;
  timestamp: string;
  uuid: string;
};

/** The last answered StopTransaction, and the 2.x event it went out as. */
type StopRecord = {
  transactionId: number;
  meterStop: number;
  timestamp: string;
  uuid: string;
  seqNo: number;
};

/** The transaction id a TransactionEvent the proxy built carries. */
function transactionIdOf(payload: ProxyPayload): string | undefined {
  const info = payload.transactionInfo;
  if (!info || typeof info !== "object" || Array.isArray(info))
    return undefined;
  const id = info.transactionId;
  return typeof id === "string" ? id : undefined;
}

type StopReason16 = NonNullable<
  OCPPRequestType<"ocpp1.6", "StopTransaction">["reason"]
>;
type TransactionEvent21 = OCPPRequestType<"ocpp2.1", "TransactionEvent">;
type StoppedReason21 = NonNullable<
  TransactionEvent21["transactionInfo"]["stoppedReason"]
>;

/**
 * 1.6 stop reasons as 2.x's triggerReason and stoppedReason (report H5). The
 * reasons 2.x shares keep their name as stoppedReason. HardReset and SoftReset
 * both end a transaction on a Reset command, which 2.x calls ImmediateReset;
 * 2.x has UnlockCommand only as a trigger. Trigger reasons follow EVerest's
 * stop_reason_to_trigger_reason_enum.
 */
const stopReasons: Record<
  StopReason16,
  { trigger: TransactionEvent21["triggerReason"]; stopped: StoppedReason21 }
> = {
  DeAuthorized: { trigger: "Deauthorized", stopped: "DeAuthorized" },
  EmergencyStop: { trigger: "AbnormalCondition", stopped: "EmergencyStop" },
  EVDisconnected: { trigger: "EVCommunicationLost", stopped: "EVDisconnected" },
  HardReset: { trigger: "ResetCommand", stopped: "ImmediateReset" },
  Local: { trigger: "StopAuthorized", stopped: "Local" },
  Other: { trigger: "AbnormalCondition", stopped: "Other" },
  PowerLoss: { trigger: "AbnormalCondition", stopped: "PowerLoss" },
  Reboot: { trigger: "ResetCommand", stopped: "Reboot" },
  Remote: { trigger: "RemoteStop", stopped: "Remote" },
  SoftReset: { trigger: "ResetCommand", stopped: "ImmediateReset" },
  UnlockCommand: { trigger: "UnlockCommand", stopped: "Other" },
};

type MeterValue16 = OCPPRequestType<
  "ocpp1.6",
  "MeterValues"
>["meterValue"][number];
type MeterValue21 = OCPPRequestType<
  "ocpp2.1",
  "MeterValues"
>["meterValue"][number];
type SampledValue21 = MeterValue21["sampledValue"][number];

/**
 * 1.6 meter values in 2.x's form (report H5): the value as a number, the unit
 * in unitOfMeasure. A signed reading has no number to send, and 2.x has no
 * Temperature or RPM measurand, so those samples are left out, and so is a
 * reading left with none.
 */
function toMeterValues(values: MeterValue16[]): MeterValue21[] {
  return values.flatMap((mv) => {
    const sampledValue = mv.sampledValue.flatMap((sv): SampledValue21[] => {
      if (sv.format === "SignedData") return [];
      if (sv.measurand === "Temperature" || sv.measurand === "RPM") {
        return [];
      }
      const value = Number.parseFloat(sv.value);
      if (!Number.isFinite(value)) return [];
      return [
        {
          value,
          measurand: sv.measurand || "Energy.Active.Import.Register",
          ...(sv.context ? { context: sv.context } : {}),
          ...(sv.location ? { location: sv.location } : {}),
          ...(sv.phase ? { phase: sv.phase } : {}),
          ...(sv.unit ? { unitOfMeasure: { unit: sv.unit } } : {}),
        },
      ];
    });
    return sampledValue.length > 0
      ? [{ timestamp: mv.timestamp, sampledValue }]
      : [];
  });
}

type AuthStatus21 = OCPPResponseType<
  "ocpp2.1",
  "Authorize"
>["idTokenInfo"]["status"];
type AuthStatus16 = OCPPResponseType<
  "ocpp1.6",
  "Authorize"
>["idTagInfo"]["status"];

/**
 * 2.x authorization statuses in 1.6 (report L6). Those 1.6 lacks all mean
 * "not allowed to charge", which 1.6 says with Invalid, as CitrineOS does.
 */
const authStatuses: Record<AuthStatus21, AuthStatus16> = {
  Accepted: "Accepted",
  Blocked: "Blocked",
  ConcurrentTx: "ConcurrentTx",
  Expired: "Expired",
  Invalid: "Invalid",
  NoCredit: "Invalid",
  NotAllowedTypeEVSE: "Invalid",
  NotAtThisLocation: "Invalid",
  NotAtThisTime: "Invalid",
  Unknown: "Invalid",
};

type Trigger21 = OCPPRequestType<
  "ocpp2.1",
  "TriggerMessage"
>["requestedMessage"];
type Trigger16 = OCPPRequestType<
  "ocpp1.6",
  "TriggerMessage"
>["requestedMessage"];

/**
 * 2.1 trigger values as 1.6 ones (report M10). TransactionEvent becomes
 * MeterValues, which the proxy sends on as a TransactionEvent; LogStatusNotification
 * becomes DiagnosticsStatusNotification, which the firmware preset sends on as
 * LogStatusNotification. null: 1.6 has no such message.
 */
const triggers: Record<Trigger21, Trigger16 | null> = {
  BootNotification: "BootNotification",
  FirmwareStatusNotification: "FirmwareStatusNotification",
  Heartbeat: "Heartbeat",
  LogStatusNotification: "DiagnosticsStatusNotification",
  MeterValues: "MeterValues",
  StatusNotification: "StatusNotification",
  TransactionEvent: "MeterValues",
  CustomTrigger: null,
  PublishFirmwareStatusNotification: null,
  SignChargingStationCertificate: null,
  SignCombinedCertificate: null,
  SignV2G20Certificate: null,
  SignV2GCertificate: null,
};
