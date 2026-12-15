import {
  BrowserOCPPClient,
  type BrowserClientListener,
  createRPCError,
  type HandlerOf,
  type OCPP16,
  type RPCErrorCode,
} from "ocpp-ws-io/browser";

// T17's helpers from the browser entry, built, with no Node.js types.

const onReset: HandlerOf<"ocpp1.6", "Reset"> = ({ params }) => {
  const kind: OCPP16.ResetRequest["type"] = params.type;
  return { status: kind === "Hard" ? "Accepted" : "Rejected" };
};
const code: RPCErrorCode = "FormatViolation";
createRPCError(code);

const client = new BrowserOCPPClient({
  identity: "B1",
  endpoint: "wss://csms.example.com/ocpp",
  protocols: ["ocpp1.6"],
});
client.handle("ocpp1.6", "Reset", onReset);

const onClose: BrowserClientListener<"close"> = ({ code }) => {
  const n: number = code;
  void n;
};
const onError: BrowserClientListener<"error"> = (err) => {
  const e: Event | Error = err;
  void e;
};
client.on("close", onClose).on("error", onError);
