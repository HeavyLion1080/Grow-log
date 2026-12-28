import { type Chart, CORNER_NAMES, CORNERS } from "./plant-chart";

/** Each its own color, line and dot, so they can be told apart without the color. Checked for color blindness. */
export const SERIES = [
  { line: "stroke-[#257de0] dark:stroke-[#338ced]", fill: "fill-[#257de0] dark:fill-[#338ced]", dash: undefined, dot: "circle" },
  { line: "stroke-[#f47230] dark:stroke-[#e76624]", fill: "fill-[#f47230] dark:fill-[#e76624]", dash: "7 4", dot: "square" },
  { line: "stroke-[#00b894] dark:stroke-[#00a888]", fill: "fill-[#00b894] dark:fill-[#00a888]", dash: "2 4", dot: "diamond" },
] as const;

type Series = (typeof SERIES)[number];

export function Dot({ x, y, r, series }: { x: number; y: number; r: number; series: Series }) {
  const look = `${series.fill} stroke-background`;
  if (series.dot === "circle") return <circle cx={x} cy={y} r={r} className={look} strokeWidth={1.5} />;
  return (
    <rect
      x={x - r}
      y={y - r}
      width={2 * r}
      height={2 * r}
      transform={series.dot === "diamond" ? `rotate(45 ${x} ${y})` : undefined}
      className={look}
      strokeWidth={1.5}
    />
  );
}

/**
 * Up to three plants' corners laid over each other (T308). Only drawn between corners that are scored:
 * one that isn't has no dot, and its name says so. Hidden from screen readers, so always put the
 * numbers next to it as text.
 */
export function CornerChart({ charts, isSmall }: { charts: { name: string; chart: Chart }[]; isSmall?: boolean }) {
  const [width, height, radius] = isSmall ? [88, 88, 38] : [410, 270, 96];
  const [cx, cy] = [width / 2, height / 2];
  const at = (i: number, score: number): [number, number] => {
    const angle = (2 * Math.PI * i) / CORNERS.length - Math.PI / 2;
    // Rounded, so the server and the browser draw the same.
    return [cx + Math.cos(angle) * radius * (score / 10), cy + Math.sin(angle) * radius * (score / 10)].map((n) => Math.round(n * 10) / 10) as [number, number];
  };
  const ring = (score: number) => CORNERS.map((_, i) => at(i, score).join()).join(" ");
  return (
    <svg viewBox={`0 0 ${width} ${height}`} aria-hidden className={isSmall ? "size-22 shrink-0" : "w-full max-w-md"}>
      {[5, 10].map((score) => (
        <polygon key={score} points={ring(score)} className="fill-none stroke-zinc-300 dark:stroke-zinc-700" strokeWidth={1} />
      ))}
      {CORNERS.map((corner, i) => {
        const [x, y] = at(i, 10);
        const [labelX, labelY] = at(i, 12.2);
        const isScored = charts.some(({ chart }) => chart.scores[corner]);
        const score = charts.length === 1 ? charts[0].chart.scores[corner]?.score : undefined;
        return (
          <g key={corner}>
            <line x1={cx} y1={cy} x2={x} y2={y} className="stroke-zinc-200 dark:stroke-zinc-800" strokeWidth={1} />
            {!isSmall && (
              <text
                x={labelX}
                y={labelY}
                textAnchor={Math.abs(labelX - cx) < 12 ? "middle" : labelX > cx ? "start" : "end"}
                dominantBaseline="middle"
                fontSize={13}
                className={isScored ? "fill-foreground" : "fill-zinc-500"}
              >
                {CORNER_NAMES[corner]} {isScored ? score : "–"}
              </text>
            )}
          </g>
        );
      })}
      {charts.map(({ name, chart }, s) => {
        const points = CORNERS.map((corner, i) => {
          const score = chart.scores[corner]?.score;
          return score === undefined ? undefined : at(i, score);
        });
        const series = SERIES[s];
        return (
          <g key={s}>
            {/* A shape with a gap in it would draw a line across, as if that corner had a score. */}
            {charts.length === 1 && points.every((p) => p) && (
              <polygon points={points.join(" ")} className={series.fill} fillOpacity={0.15} />
            )}
            {points.map((p, i) => {
              const next = points[(i + 1) % points.length];
              return p && next ? (
                <line key={i} x1={p[0]} y1={p[1]} x2={next[0]} y2={next[1]} className={series.line} strokeWidth={2} strokeLinecap="round" strokeDasharray={series.dash} />
              ) : null;
            })}
            {points.map((p, i) => p && (
              <g key={i}>
                <Dot x={p[0]} y={p[1]} r={isSmall ? 2 : 4} series={series} />
                {!isSmall && (
                  // A bigger spot to point at than the dot.
                  <circle cx={p[0]} cy={p[1]} r={12} fill="transparent">
                    <title>{`${name}: ${CORNER_NAMES[CORNERS[i]]} ${chart.scores[CORNERS[i]]!.score}`}</title>
                  </circle>
                )}
              </g>
            ))}
          </g>
        );
      })}
    </svg>
  );
}
