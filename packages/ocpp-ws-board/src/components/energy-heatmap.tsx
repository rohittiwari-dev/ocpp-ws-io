import { useLayoutEffect, useRef, useState } from "react";
import { clock, connectorLabel, kwh } from "@/lib/meters";
import type { ChargerMeters, EnergyHeatmap as Heatmap } from "@/types";

/** Steps in the ramp (`--heat-1` to `--heat-7`). */
const STEPS = 7;
const HOUR_MS = 3_600_000;
/** Hour labels every third column; every cell still names its hour. */
const LABEL_EVERY = 3;

function step(value: number, max: number): number {
  if (max <= 0) return 1;
  return Math.min(STEPS, 1 + Math.floor((value / max) * STEPS));
}

function span(hour: string): string {
  return `${clock(hour)} to ${clock(Date.parse(hour) + HOUR_MS)}`;
}

/** Energy each connector delivered per hour; darker is more (lighter in dark mode). */
export function EnergyHeatmap({
  heatmap,
  unit,
}: {
  heatmap: Heatmap;
  unit: ChargerMeters["unit"];
}) {
  const [focused, setFocused] = useState<{
    connector: number;
    hour: string;
    kwh: number | null;
  } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  // On a narrow screen the grid scrolls; open it at the newest hours.
  useLayoutEffect(() => {
    const box = scroller.current;
    if (box) box.scrollLeft = box.scrollWidth;
  }, []);
  const max = Math.max(
    0,
    ...heatmap.rows.flatMap((row) => row.kwh.flatMap((value) => value ?? [])),
  );
  const clear = () => setFocused(null);

  return (
    <div className="meters-heatmap">
      <p className="meters-readout-line" aria-live="polite">
        {focused ? (
          <>
            <strong>
              {focused.kwh === null ? "No readings" : kwh(focused.kwh)}
            </strong>
            <span>
              {connectorLabel(focused.connector, unit)}, {span(focused.hour)}
            </span>
          </>
        ) : (
          <span>Point at or tab to an hour to see its energy.</span>
        )}
      </p>
      <div className="meters-table-scroll" ref={scroller}>
        <table className="meters-heatmap-grid" onMouseLeave={clear}>
          <caption className="sr-only">
            Energy delivered per hour, in kWh. An empty cell is an hour with no
            readings.
          </caption>
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Connector</span>
              </th>
              {heatmap.hours.map((hour, index) => (
                <th key={hour} scope="col">
                  <span className={index % LABEL_EVERY === 0 ? "" : "sr-only"}>
                    {clock(hour)}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {heatmap.rows.map((row) => (
              <tr key={row.connector}>
                <th scope="row">{connectorLabel(row.connector, unit)}</th>
                {row.kwh.map((value, index) => {
                  const hour = heatmap.hours[index] ?? "";
                  const show = () =>
                    setFocused({ connector: row.connector, hour, kwh: value });
                  return (
                    <td
                      key={hour}
                      tabIndex={0}
                      className={value === null ? "is-empty" : ""}
                      style={
                        value === null
                          ? undefined
                          : { background: `var(--heat-${step(value, max)})` }
                      }
                      onMouseEnter={show}
                      onFocus={show}
                      onBlur={clear}
                    >
                      <span className="sr-only">
                        {span(hour)}:{" "}
                        {value === null ? "no readings" : kwh(value)}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="meters-scale" aria-hidden="true">
        <span>0 kWh</span>
        {Array.from({ length: STEPS }, (_, index) => (
          <i key={index} style={{ background: `var(--heat-${index + 1})` }} />
        ))}
        <span>{kwh(max)}</span>
        <i className="is-empty" />
        <span>No readings</span>
      </div>
    </div>
  );
}
