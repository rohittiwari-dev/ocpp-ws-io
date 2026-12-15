import type { CSSProperties } from "react";
import { cn } from "@/lib/cn";

const GRID_COLUMNS = 36;
const GRID_ROWS = 14;
// The fixed site header covers about the first three rows; a lit cell there competes with the nav links.
const FIRST_LIT_ROW = 3;
const LIT_CELL_COUNT = 20;
const MAX_DELAY_S = 7;
const MIN_DURATION_S = 6;
const DURATION_SPREAD_S = 3;

// Each axis and timing uses its own prime base, so the values do not line up with each other.
const BASE_COLUMN = 2;
const BASE_ROW = 3;
const BASE_DELAY = 5;
const BASE_DURATION = 7;

// The Halton sequence spreads points evenly with no clumps and no visible rows, and gives the same output on every render.
export function halton(index: number, base: number, scale = 1): number {
  if (index === 0) return 0;
  const fraction = scale / base;
  return (
    fraction * (index % base) + halton(Math.floor(index / base), base, fraction)
  );
}

const LIT_CELLS: CSSProperties[] = Array.from(
  { length: LIT_CELL_COUNT },
  (_, position) => {
    const index = position + 1;
    const column = Math.floor(halton(index, BASE_COLUMN) * GRID_COLUMNS);
    const row =
      FIRST_LIT_ROW +
      Math.floor(halton(index, BASE_ROW) * (GRID_ROWS - FIRST_LIT_ROW));
    return {
      left: `calc(${column} * var(--square-grid-cell))`,
      top: `calc(${row} * var(--square-grid-cell))`,
      animationDelay: `${halton(index, BASE_DELAY) * MAX_DELAY_S}s`,
      animationDuration: `${MIN_DURATION_S + halton(index, BASE_DURATION) * DURATION_SPREAD_S}s`,
    };
  },
);

/**
 * A faint square grid with a few cells that fade in and out, drawn behind a section.
 * The parent must be `relative isolate`. Pass a `mask-image` in `className` to fade the edges.
 */
export function SquareGrid({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        "square-grid pointer-events-none absolute inset-0 -z-10 overflow-hidden",
        className,
      )}
    >
      {LIT_CELLS.map((style) => (
        <span
          key={`${style.left}-${style.top}`}
          className="square-grid-cell absolute"
          style={style}
        />
      ))}
    </div>
  );
}
