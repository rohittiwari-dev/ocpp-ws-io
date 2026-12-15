export type FrameDirection = "toCsms" | "toCharger";

export interface FrameSource {
  direction: FrameDirection;
  /** The OCPP-J message type the frame starts with. */
  kind: "CALL" | "CALLRESULT" | "SEND";
  json: string;
}

export interface VersionSource {
  protocol: "ocpp1.6" | "ocpp2.0.1" | "ocpp2.1";
  label: string;
  note: string;
  handler: string;
  frames: FrameSource[];
  /** Shown under the frames when the exchange has no answer. */
  noAnswer?: string;
}

export const HERO_VERSIONS: VersionSource[] = [
  {
    protocol: "ocpp1.6",
    label: "1.6",
    note: "A 1.6 charger sends its vendor and model as flat fields, and the handler's params have exactly those.",
    handler: `server.route("/ocpp/:identity")
  .handle("ocpp1.6", "BootNotification", ({ params }) => {
    // params.chargePointVendor: string
    return {
      status: "Accepted",
      currentTime: new Date().toISOString(),
      interval: 300,
    };
  });`,
    frames: [
      {
        direction: "toCsms",
        kind: "CALL",
        json: `[2, "19223201", "BootNotification", {
  "chargePointVendor": "Acme",
  "chargePointModel": "AC-22"
}]`,
      },
      {
        direction: "toCharger",
        kind: "CALLRESULT",
        json: `[3, "19223201", {
  "status": "Accepted",
  "currentTime": "2026-12-16T09:30:00.000Z",
  "interval": 300
}]`,
      },
    ],
  },
  {
    protocol: "ocpp2.0.1",
    label: "2.0.1",
    note: "2.0.1 nests the same facts under chargingStation and adds a reason. Same route, different types.",
    handler: `server.route("/ocpp/:identity")
  .handle("ocpp2.0.1", "BootNotification", ({ params }) => {
    // params.chargingStation.vendorName: string
    return {
      status: params.reason === "PowerUp" ? "Accepted" : "Pending",
      currentTime: new Date().toISOString(),
      interval: 300,
    };
  });`,
    frames: [
      {
        direction: "toCsms",
        kind: "CALL",
        json: `[2, "6c1e9a40", "BootNotification", {
  "reason": "PowerUp",
  "chargingStation": { "vendorName": "Acme", "model": "AC-22" }
}]`,
      },
      {
        direction: "toCharger",
        kind: "CALLRESULT",
        json: `[3, "6c1e9a40", {
  "status": "Accepted",
  "currentTime": "2026-12-16T09:30:00.000Z",
  "interval": 300
}]`,
      },
    ],
  },
  {
    protocol: "ocpp2.1",
    label: "2.1",
    note: "2.1 adds SEND, a one-way frame. Its handler returns nothing, and nothing goes back on the wire.",
    handler: `server.route("/ocpp/:identity")
  .handle("ocpp2.1", "NotifyPeriodicEventStream", ({ params }) => {
    // A SEND frame: there is nothing to return
    meter.record(params.id, params.data);
  });`,
    frames: [
      {
        direction: "toCsms",
        kind: "SEND",
        json: `[6, "b41f02d7", "NotifyPeriodicEventStream", {
  "id": 1,
  "pending": 0,
  "basetime": "2026-12-16T09:30:00.000Z",
  "data": [{ "t": 0, "v": "7.4" }, { "t": 5, "v": "7.2" }]
}]`,
      },
    ],
    noAnswer: "No answer. A SEND is never acknowledged.",
  },
];
