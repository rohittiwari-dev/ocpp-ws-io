import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { clock, connectorLabel, kw } from "@/lib/meters";
import type { ChargerMeters, PowerSeries } from "@/types";

/** Points of one connector further apart than this (20 minutes) are not joined: the time between has no readings. */
const MAX_LINE_GAP_MS = 1_200_000;
const HOUR_MS = 3_600_000;
/** An axis label every third hour, on the same hours as the heatmap's columns. */
const TICK_EVERY = 3;
/** Room on the right for the labels at the line ends. */
const END_LABEL_SPACE = 84;
const END_LABEL_OFFSET = 6;
const MARGIN = { top: 12, right: END_LABEL_SPACE, bottom: 4, left: 0 };
const FONT_SIZE = 11;
const TICK = { fontSize: FONT_SIZE, fill: "var(--muted-foreground)" };
const X_TICK_GAP = 8;
/** Lines 2px wide; the hovered point 8px across, ringed in the surface colour. */
const LINE_WIDTH = 2;
const ACTIVE_DOT_RADIUS = 4;

interface Run {
  key: string;
  connector: number;
  points: { x: number; kw: number }[];
}

type Row = { x: number } & Record<string, number>;

function runsOf(series: PowerSeries): Run[] {
  const points = series.points.map((point) => ({
    x: Date.parse(point.t),
    kw: point.kw,
  }));
  return points
    .reduce<{ x: number; kw: number }[][]>((runs, point, index) => {
      const previous = points[index - 1];
      if (!previous || point.x - previous.x > MAX_LINE_GAP_MS)
        runs.push([point]);
      else runs.at(-1)?.push(point);
      return runs;
    }, [])
    .map((group, index) => ({
      key: `c${series.connector}r${index}`,
      connector: series.connector,
      points: group,
    }));
}

interface ReadoutProps {
  active?: boolean;
  label?: number | string;
  payload?: Array<{ dataKey?: string | number; value?: number | string }>;
  connectorOf: Map<string, number>;
  slots: Map<number, number>;
  unit: ChargerMeters["unit"];
}

/** Every connector's power at the pointer's time: the value first, the connector after. */
function Readout({
  active,
  label,
  payload,
  connectorOf,
  slots,
  unit,
}: ReadoutProps) {
  if (!active || !payload?.length || label === undefined) return null;
  const rows = [
    ...new Map(
      payload.flatMap((entry) => {
        const connector = connectorOf.get(String(entry.dataKey));
        return connector === undefined || typeof entry.value !== "number"
          ? []
          : [[connector, entry.value] as const];
      }),
    ),
  ].sort(([a], [b]) => (slots.get(a) ?? 0) - (slots.get(b) ?? 0));
  return (
    <div className="meters-readout">
      <p className="meters-readout-time">{clock(Number(label))}</p>
      {rows.map(([connector, value]) => (
        <p key={connector} className="meters-readout-row">
          <span
            className="meters-line-key"
            style={{ background: `var(--series-${slots.get(connector)})` }}
          />
          <strong>{kw(value)}</strong>
          <span>{connectorLabel(connector, unit)}</span>
        </p>
      ))}
    </div>
  );
}

/** Average power per connector in 5-minute steps over the last 24 hours. */
export function PowerChart({
  power,
  slots,
  unit,
  hours,
}: {
  power: PowerSeries[];
  slots: Map<number, number>;
  unit: ChargerMeters["unit"];
  /** The heatmap's hours, so both share one time axis. */
  hours: string[];
}) {
  const charted = power.filter((series) => slots.has(series.connector));
  const runs = charted.flatMap(runsOf);
  const rows: Row[] = [
    ...runs
      .flatMap((run) => run.points.map((point) => ({ ...point, key: run.key })))
      .reduce((byX, point) => {
        byX.set(point.x, {
          ...byX.get(point.x),
          x: point.x,
          [point.key]: point.kw,
        });
        return byX;
      }, new Map<number, Row>())
      .values(),
  ].sort((a, b) => a.x - b.x);
  const connectorOf = new Map(runs.map((run) => [run.key, run.connector]));
  const lastRunOf = new Map(runs.map((run) => [run.connector, run.key]));
  const endIndex = (run: Run) =>
    rows.findIndex((row) => row.x === run.points.at(-1)?.x);

  return (
    <>
      {charted.length > 1 && (
        <ul className="meters-legend" aria-label="Connectors">
          {charted.map((series) => (
            <li key={series.connector}>
              <span
                className="meters-line-key"
                style={{
                  background: `var(--series-${slots.get(series.connector)})`,
                }}
              />
              {connectorLabel(series.connector, unit)}
            </li>
          ))}
        </ul>
      )}
      <div className="chart-panel meters-power-chart">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={MARGIN}>
            <CartesianGrid
              stroke="var(--border)"
              strokeDasharray="3 3"
              vertical={false}
            />
            <XAxis
              dataKey="x"
              type="number"
              scale="time"
              domain={[
                Date.parse(hours[0] ?? ""),
                Date.parse(hours.at(-1) ?? "") + HOUR_MS,
              ]}
              ticks={hours
                .filter((_, index) => index % TICK_EVERY === 0)
                .map((hour) => Date.parse(hour))}
              allowDataOverflow
              tickFormatter={(value: number) => clock(value)}
              tick={TICK}
              tickMargin={X_TICK_GAP}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              width={52}
              tickFormatter={(value: number) => `${value} kW`}
              tick={TICK}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ stroke: "var(--muted-foreground)", strokeWidth: 1 }}
              content={
                <Readout connectorOf={connectorOf} slots={slots} unit={unit} />
              }
            />
            {runs.map((run) => {
              const last = lastRunOf.get(run.connector) === run.key;
              const end = endIndex(run);
              return (
                <Line
                  key={run.key}
                  dataKey={run.key}
                  type="linear"
                  connectNulls
                  stroke={`var(--series-${slots.get(run.connector)})`}
                  strokeWidth={LINE_WIDTH}
                  dot={false}
                  activeDot={{
                    r: ACTIVE_DOT_RADIUS,
                    strokeWidth: LINE_WIDTH,
                    stroke: "var(--card)",
                    fill: `var(--series-${slots.get(run.connector)})`,
                  }}
                  isAnimationActive={false}
                  label={(props: {
                    x?: number | string;
                    y?: number | string;
                    index?: number;
                  }) =>
                    last && props.index === end ? (
                      <text
                        x={Number(props.x) + END_LABEL_OFFSET}
                        y={Number(props.y)}
                        dominantBaseline="middle"
                        fontSize={FONT_SIZE}
                        fill="var(--foreground)"
                      >
                        {connectorLabel(run.connector, unit)}
                      </text>
                    ) : (
                      <g />
                    )
                  }
                />
              );
            })}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <details className="meters-table-view">
        <summary>Table view</summary>
        <div className="meters-table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Time</th>
                {charted.map((series) => (
                  <th key={series.connector} scope="col">
                    {connectorLabel(series.connector, unit)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {charted
                .flatMap((series) => series.points.map((point) => point.t))
                .filter((t, index, all) => all.indexOf(t) === index)
                .sort()
                .map((t) => (
                  <tr key={t}>
                    <th scope="row">{clock(t)}</th>
                    {charted.map((series) => {
                      const point = series.points.find((p) => p.t === t);
                      return (
                        <td key={series.connector}>
                          {point ? kw(point.kw) : ""}
                        </td>
                      );
                    })}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}
