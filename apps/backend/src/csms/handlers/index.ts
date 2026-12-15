import type { CsmsDeps, CsmsRoute } from "../deps.js";
import { registerShared } from "./shared.js";
import { registerOcpp16 } from "./v16.js";
import { registerOcpp21 } from "./v21.js";
import { registerOcpp201 } from "./v201.js";

/** Wires every handler module onto the chargers' route. */
export function registerHandlers(route: CsmsRoute, deps: CsmsDeps): void {
  registerOcpp16(route, deps);
  registerOcpp201(route);
  registerOcpp21(route);
  registerShared(route, deps);
}
