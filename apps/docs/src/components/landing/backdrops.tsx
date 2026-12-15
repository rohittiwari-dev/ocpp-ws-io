import type { CSSProperties } from "react";
import { halton } from "../square-grid";

// Section backdrops for the home page. Each one draws what its section is about, in thin lines
// and the primary colour, and is animated in CSS only (global.css, "Section backdrops").
// Every backdrop is aria-hidden and sits at -z-10, so its section must be `relative isolate`.

// Positions and timings use different prime bases, so a node's blink does not follow its column.
const BASE_A = 2;
const BASE_B = 3;
const BASE_C = 5;
const BASE_D = 7;

/** Timing spread evenly with the Halton sequence, so no two elements move in step. */
function timing(index: number, minSeconds: number, spreadSeconds: number) {
  const duration = minSeconds + halton(index, BASE_C) * spreadSeconds;
  return {
    animationDuration: `${duration}s`,
    // A negative delay starts each element part-way through its run, so nothing waits at the edge on load.
    animationDelay: `${-halton(index, BASE_D) * duration}s`,
  };
}

const WIRE_COUNT = 6;
const WIRE_MIN_S = 7;
const WIRE_SPREAD_S = 4;
const PERCENT = 100;

const WIRES: CSSProperties[] = Array.from(
  { length: WIRE_COUNT },
  (_, position) => ({
    top: `${(position / (WIRE_COUNT - 1)) * PERCENT}%`,
  }),
);

/**
 * Protocol rules: OCPP-J frames on the wire. Calls travel out in the primary colour, answers come back muted.
 */
export function FrameWire() {
  return (
    <div
      aria-hidden
      className="frame-wire pointer-events-none absolute bottom-16 left-0 -z-10 hidden h-64 w-[45%] lg:block"
    >
      {WIRES.map((style, position) => (
        <div key={String(style.top)} className="frame-wire-line" style={style}>
          <span
            className="frame-wire-frame"
            style={timing(position + 1, WIRE_MIN_S, WIRE_SPREAD_S)}
          />
        </div>
      ))}
    </div>
  );
}

const NODE_COLUMNS = 20;
const NODE_ROWS = 12;
const NODE_COUNT = 14;
const NODE_MIN_S = 3;
const NODE_SPREAD_S = 4;

const NODES: CSSProperties[] = Array.from(
  { length: NODE_COUNT },
  (_, position) => {
    const index = position + 1;
    const column = Math.floor(halton(index, BASE_A) * NODE_COLUMNS);
    const row = Math.floor(halton(index, BASE_B) * NODE_ROWS);
    return {
      right: `calc(${column} * var(--node-gap))`,
      top: `calc(${row} * var(--node-gap))`,
      ...timing(index, NODE_MIN_S, NODE_SPREAD_S),
    };
  },
);

/** Runtimes: a rack of server nodes, a few of them blinking with traffic. */
export function NodeDots() {
  return (
    <div
      aria-hidden
      className="node-dots pointer-events-none absolute inset-y-0 right-0 -z-10 hidden w-1/2 md:block"
    >
      {NODES.map((style) => (
        <span
          key={`${style.right}-${style.top}`}
          className="node-dot"
          style={style}
        />
      ))}
    </div>
  );
}

// One period of the trace in viewBox units. The strip holds two periods and slides by one, so it loops without a seam.
const TRACE_PERIOD = 600;
const TRACE_HEIGHT = 100;
const TRACE_MID = 58;
const TRACE_SAMPLES = 72;
const STRIP_PERIODS = 2;
const RADIANS_PER_CYCLE = Math.PI + Math.PI;
// Three waves add up to the trace. Whole cycles per period keep both ends of the period at the same height.
const SLOW_CYCLES = 2;
const SLOW_AMPLITUDE = 16;
const MID_CYCLES = 5;
const MID_AMPLITUDE = 8;
const MID_PHASE = 1.3;
const FAST_CYCLES = 13;
const FAST_AMPLITUDE = 3;
const FAST_PHASE = 0.4;
const TRACE_WAVES = [
  { cycles: SLOW_CYCLES, amplitude: SLOW_AMPLITUDE, phase: 0 },
  { cycles: MID_CYCLES, amplitude: MID_AMPLITUDE, phase: MID_PHASE },
  { cycles: FAST_CYCLES, amplitude: FAST_AMPLITUDE, phase: FAST_PHASE },
];
const STRIP_WIDTH = STRIP_PERIODS * TRACE_PERIOD;

const TRACE_POINTS = Array.from(
  { length: STRIP_PERIODS * TRACE_SAMPLES + 1 },
  (_, i) => {
    const x = (i * TRACE_PERIOD) / TRACE_SAMPLES;
    const y = TRACE_WAVES.reduce(
      (sum, wave) =>
        sum -
        wave.amplitude *
          Math.sin(
            (RADIANS_PER_CYCLE * wave.cycles * i) / TRACE_SAMPLES + wave.phase,
          ),
      TRACE_MID,
    );
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  },
);
const TRACE_LINE = `M ${TRACE_POINTS.join(" L ")}`;
const TRACE_AREA = `${TRACE_LINE} L ${STRIP_WIDTH} ${TRACE_HEIGHT} L 0 ${TRACE_HEIGHT} Z`;

/** Monitoring board: a live telemetry chart that keeps scrolling. */
export function TelemetryTrace() {
  return (
    <div
      aria-hidden
      className="telemetry-trace pointer-events-none absolute top-0 right-0 -z-10 hidden h-72 w-1/2 lg:block"
    >
      <svg
        aria-hidden
        className="telemetry-trace-strip"
        viewBox={`0 0 ${STRIP_WIDTH} ${TRACE_HEIGHT}`}
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="telemetry-trace-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" className="telemetry-trace-fill-top" />
            <stop offset="1" className="telemetry-trace-fill-bottom" />
          </linearGradient>
        </defs>
        <path d={TRACE_AREA} fill="url(#telemetry-trace-fill)" />
        <path
          d={TRACE_LINE}
          fill="none"
          vectorEffect="non-scaling-stroke"
          className="telemetry-trace-line"
        />
      </svg>
    </div>
  );
}

const BAR_COUNT = 10;
const BAR_MIN_S = 4;
const BAR_SPREAD_S = 3;

const BARS = Array.from({ length: BAR_COUNT }, (_, position) =>
  timing(position + 1, BAR_MIN_S, BAR_SPREAD_S),
);

/** Toolkit: smart charging shares one site limit (the dashed line) across chargers whose demand keeps changing. */
export function LoadBars() {
  return (
    <div
      aria-hidden
      className="load-bars pointer-events-none absolute top-20 right-6 -z-10 hidden h-36 w-80 lg:flex lg:top-28"
    >
      {BARS.map((style) => (
        <span
          key={`${style.animationDuration}-${style.animationDelay}`}
          className="load-bar"
          style={style}
        />
      ))}
    </div>
  );
}

// One drop over the middle of each card in the four-column grid. A drop lights when the trunk pulse passes it:
// the pulse covers the trunk (0 to 87.5%) in 2.8s of its 4s cycle.
const FEED_DROPS: CSSProperties[] = [
  { left: "12.5%", animationDelay: "0.4s" },
  { left: "37.5%", animationDelay: "1.2s" },
  { left: "62.5%", animationDelay: "2s" },
  { left: "87.5%", animationDelay: "2.8s" },
];

/**
 * Where to start: one feed that branches into each of the four paths, with current running along it.
 * It sits in the gap above the cards, so its parent is the cards' wrapper, which must be `relative`.
 */
export function PowerFeed() {
  return (
    <div
      aria-hidden
      className="power-feed pointer-events-none absolute inset-x-0 bottom-full hidden h-14 lg:block"
    >
      <span className="power-feed-trunk" />
      <span className="power-feed-trunk-pulse" />
      {FEED_DROPS.map(({ left, animationDelay }) => (
        <span key={left} className="power-feed-drop" style={{ left }}>
          <span className="power-feed-drop-pulse" style={{ animationDelay }} />
        </span>
      ))}
    </div>
  );
}
