import { expressAdapter } from "ocpp-ws-board";
import { config } from "../config.js";

/**
 * The monitoring board, served by this backend at /board. Its plugin records
 * every connection and message of the CSMS.
 * @see https://ocpp-ws-io.rohittiwari.me/docs/ocpp-ws-board/integration
 */
export const board = expressAdapter({
  basePath: "/board",
  auth: { mode: "token", token: config.boardToken },
});
