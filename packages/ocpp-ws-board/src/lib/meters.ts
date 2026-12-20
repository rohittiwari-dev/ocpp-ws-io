import type { ChargerMeters } from "@/types";

/** How many series colours the charts have (`--series-1` to `--series-8`). */
export const SERIES_SLOTS = 8;

/**
 * The colour slot of each connector, by its place in the charger's own
 * connector list: numbered connectors first, the main meter last. The list
 * comes from the charger's status messages too, so a connector keeps its
 * colour when another one has no readings. Connectors past the eighth get no
 * colour; their figures stay in the table views.
 */
export function seriesSlots(ids: number[]): Map<number, number> {
  return new Map(
    orderConnectors(ids)
      .slice(0, SERIES_SLOTS)
      .map((id, index) => [id, index + 1]),
  );
}

/** Numbered connectors in order, then the main meter. */
export function orderConnectors(ids: number[]): number[] {
  return [
    ...ids.filter((id) => id > 0).sort((a, b) => a - b),
    ...ids.filter((id) => id === 0),
  ];
}

export function connectorLabel(id: number, unit: ChargerMeters["unit"]) {
  if (id === 0) return "Main meter";
  return unit === "evse" ? `EVSE ${id}` : `Connector ${id}`;
}

/** kWh to the nearest 10 Wh. */
const ENERGY_DIGITS = 2;
const POWER = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const ENERGY = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: ENERGY_DIGITS,
});
const WHOLE = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
const CLOCK = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
});

export const kw = (value: number) => `${POWER.format(value)} kW`;
export const kwh = (value: number) => `${ENERGY.format(value)} kWh`;
export const whole = (value: number, unit: string) =>
  `${WHOLE.format(value)} ${unit}`;
export const clock = (value: string | number) => CLOCK.format(new Date(value));

export type StatusTone = "good" | "active" | "warning" | "critical";

/** OCPP 1.6 `status` and 2.x `connectorStatus` values, by what they mean for the operator. */
const STATUS_TONES: Record<string, StatusTone> = {
  Available: "good",
  Preparing: "active",
  Charging: "active",
  SuspendedEV: "active",
  SuspendedEVSE: "active",
  Finishing: "active",
  Occupied: "active",
  Reserved: "warning",
  Unavailable: "warning",
  Faulted: "critical",
};

export function statusTone(status: string): StatusTone {
  return STATUS_TONES[status] ?? "warning";
}
