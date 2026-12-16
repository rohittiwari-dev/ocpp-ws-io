const WIDTH = 240;
const HEIGHT = 36;
const STROKE = 1.5;
/** The line keeps clear of the top and bottom edge by its own width. */
const TOP = STROKE;
const BOTTOM = HEIGHT - STROKE;
const MIN_POINTS = 2;

/** A trend line for a few dozen points. Draws nothing for fewer than two points. */
export function Sparkline({
  values,
  label,
}: {
  values: readonly number[];
  label: string;
}) {
  if (values.length < MIN_POINTS) return null;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const step = WIDTH / (values.length - 1);
  const points = values
    .map((value, index) => {
      const y = BOTTOM - ((value - min) / span) * (BOTTOM - TOP);
      return `${(index * step).toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg
      className="sparkline"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={`${label}: from ${values[0]} to ${values[values.length - 1]}, peak ${max}`}
    >
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth={STROKE}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
