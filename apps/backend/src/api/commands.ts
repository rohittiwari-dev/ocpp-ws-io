import type { JsonObject, OCPP16, OCPP201, OCPPServerClient } from "ocpp-ws-io";
import type { CsmsProtocol } from "../csms/protocols.js";
import { intField, oneOf, stringField } from "./body.js";

/**
 * Server-to-charger commands. Each version names its fields and values its
 * own way, so each command switches on the negotiated protocol and sends that
 * version's payload, typed and checked against its schema.
 * @see https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-io/api-reference#callprotocol-method-params-options
 */
type Charger = OCPPServerClient<CsmsProtocol>;

// BX4: a server connection always has a version, but its type says it may not.
function versionOf(client: Charger): CsmsProtocol {
  if (!client.protocol)
    throw new Error(`${client.identity} has no negotiated version`);
  return client.protocol;
}

// BX2: the enum types have no runtime values, so input checks list them again.
const TRIGGERS_16 = [
  "BootNotification",
  "DiagnosticsStatusNotification",
  "FirmwareStatusNotification",
  "Heartbeat",
  "MeterValues",
  "StatusNotification",
] as const satisfies readonly OCPP16.MessageTrigger[];
const TRIGGERS_201 = [
  "BootNotification",
  "LogStatusNotification",
  "FirmwareStatusNotification",
  "Heartbeat",
  "MeterValues",
  "SignChargingStationCertificate",
  "SignV2GCertificate",
  "StatusNotification",
  "TransactionEvent",
  "SignCombinedCertificate",
  "PublishFirmwareStatusNotification",
] as const satisfies readonly OCPP201.MessageTriggerEnumType[];

export const commands = {
  /** body: { hard?: boolean } */
  async reset(client: Charger, body: JsonObject) {
    const hard = body.hard === true;
    const version = versionOf(client);
    switch (version) {
      case "ocpp1.6":
        return client.call("ocpp1.6", "Reset", {
          type: hard ? "Hard" : "Soft",
        });
      case "ocpp2.0.1":
      case "ocpp2.1":
        return client.call(version, "Reset", {
          type: hard ? "Immediate" : "OnIdle",
        });
    }
  },

  /** body: { message: "Heartbeat" | "StatusNotification" | ... } */
  async trigger(client: Charger, body: JsonObject) {
    const version = versionOf(client);
    switch (version) {
      case "ocpp1.6":
        return client.call("ocpp1.6", "TriggerMessage", {
          requestedMessage: oneOf(body, "message", TRIGGERS_16, "Heartbeat"),
        });
      case "ocpp2.0.1":
      case "ocpp2.1":
        return client.call(version, "TriggerMessage", {
          requestedMessage: oneOf(body, "message", TRIGGERS_201, "Heartbeat"),
        });
    }
  },

  /** body: { idTag?: string, connectorId?: number } */
  async remoteStart(client: Charger, body: JsonObject) {
    const idTag = stringField(body, "idTag", "TAG-REMOTE");
    const connectorId = intField(body, "connectorId", 1);
    const version = versionOf(client);
    switch (version) {
      case "ocpp1.6":
        return client.call("ocpp1.6", "RemoteStartTransaction", {
          idTag,
          connectorId,
        });
      case "ocpp2.0.1":
      case "ocpp2.1":
        return client.call(version, "RequestStartTransaction", {
          idToken: { idToken: idTag, type: "ISO14443" },
          remoteStartId: Date.now() % 1_000_000,
          evseId: connectorId,
        });
    }
  },

  /** body: { transactionId: number (1.6) | string (2.0.1, 2.1) } */
  async remoteStop(client: Charger, body: JsonObject) {
    const version = versionOf(client);
    switch (version) {
      case "ocpp1.6":
        return client.call("ocpp1.6", "RemoteStopTransaction", {
          transactionId: intField(body, "transactionId", 0),
        });
      case "ocpp2.0.1":
      case "ocpp2.1":
        return client.call(version, "RequestStopTransaction", {
          transactionId: stringField(body, "transactionId", ""),
        });
    }
  },

  /** body: { connectorId?: number } */
  async unlock(client: Charger, body: JsonObject) {
    const connectorId = intField(body, "connectorId", 1);
    const version = versionOf(client);
    switch (version) {
      case "ocpp1.6":
        return client.call("ocpp1.6", "UnlockConnector", { connectorId });
      case "ocpp2.0.1":
      case "ocpp2.1":
        return client.call(version, "UnlockConnector", {
          evseId: connectorId,
          connectorId: 1,
        });
    }
  },

  /** body: { operative?: boolean, connectorId?: number } */
  async availability(client: Charger, body: JsonObject) {
    const operative = body.operative !== false;
    const connectorId = intField(body, "connectorId", 0);
    const version = versionOf(client);
    switch (version) {
      case "ocpp1.6":
        return client.call("ocpp1.6", "ChangeAvailability", {
          connectorId,
          type: operative ? "Operative" : "Inoperative",
        });
      case "ocpp2.0.1":
      case "ocpp2.1":
        return client.call(version, "ChangeAvailability", {
          operationalStatus: operative ? "Operative" : "Inoperative",
          ...(connectorId > 0 ? { evse: { id: connectorId } } : {}),
        });
    }
  },

  /** body: { key?: string } (1.6 key, or 2.0.1 and 2.1 variable of OCPPCommCtrlr) */
  async configuration(client: Charger, body: JsonObject) {
    const key = stringField(body, "key", "HeartbeatInterval");
    const version = versionOf(client);
    switch (version) {
      case "ocpp1.6":
        return client.call("ocpp1.6", "GetConfiguration", { key: [key] });
      case "ocpp2.0.1":
      case "ocpp2.1":
        return client.call(version, "GetVariables", {
          getVariableData: [
            { component: { name: "OCPPCommCtrlr" }, variable: { name: key } },
          ],
        });
    }
  },

  /** body: { data?: string }: DataTransfer has one shape in every version. */
  async dataTransfer(client: Charger, body: JsonObject) {
    return client.call(versionOf(client), "DataTransfer", {
      vendorId: "demo",
      messageId: "echo",
      data: stringField(body, "data", "hello"),
    });
  },
} satisfies Record<
  string,
  (client: Charger, body: JsonObject) => Promise<object>
>;

export type CommandName = keyof typeof commands;
