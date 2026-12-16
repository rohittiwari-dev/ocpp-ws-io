import { createBoard } from "../board.js";
import type { BoardOptions } from "../types.js";

/**
 * Hono adapter — thin wrapper since board.ts is already Hono.
 * Usage:
 *   import { honoAdapter } from "ocpp-ws-board";
 *   const { subApp, plugin } = honoAdapter({
 *     basePath: "/ocpp-ws-io/ui",
 *     auth: { mode: "token", token: "secret" },
 *   });
 *   app.route("/ocpp-ws-io/ui", subApp);
 * `basePath` must be the path the board is mounted at: the page loads its
 * scripts, icons and data relative to it.
 */
export function honoAdapter(options: BoardOptions) {
  const board = createBoard(options);
  return {
    ...board,
    subApp: board.app,
    plugin: board.plugin,
    store: board.store,
    cleanup: board.cleanup,
  };
}
