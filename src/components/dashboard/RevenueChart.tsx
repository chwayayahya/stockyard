"use client";

import { useMemo, useState } from "react";
import { formatCompactMoney, formatMoney } from "@/lib/format";

export type SeriesPoint = { key: string; label: string; revenue: number; orders: number };

const WIDTH = 660;
const HEIGHT = 230;
const PAD = { top: 18, right: 14, bottom: 30, left: 46 };

/** Hand-rolled SVG revenue chart — no chart dependency, prints cleanly. */
export function RevenueChart({
  series,
  currency,
}: {
  series: SeriesPoint[];
  currency: string;
}) {
  const [hover, setHover] = useState<number | null>(null);

  const geometry = useMemo(() => {
    const innerWidth = WIDTH - PAD.left - PAD.right;
    const innerHeight = HEIGHT - PAD.top - PAD.bottom;
    const peak = Math.max(...series.map((point) => point.revenue), 1);
    const niceMax = Math.ceil(peak / 500) * 500 || 500;
    const step = series.length > 1 ? innerWidth / (series.length - 1) : innerWidth;

    const points = series.map((point, index) => ({
      x: PAD.left + index * step,
      y: PAD.top + innerHeight - (point.revenue / niceMax) * innerHeight,
      ...point,
    }));

    const line = points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x},${point.y}`).join(" ");
    const area = `${line} L${points.at(-1)?.x ?? PAD.left},${PAD.top + innerHeight} L${PAD.left},${
      PAD.top + innerHeight
    } Z`;

    const ticks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
      value: niceMax * ratio,
      y: PAD.top + innerHeight - ratio * innerHeight,
    }));

    const bars = points.map((point) => ({
      x: point.x - Math.min(step * 0.28, 16),
      width: Math.min(step * 0.56, 32),
      y: PAD.top + innerHeight - (point.orders / Math.max(...series.map((s) => s.orders), 1)) * (innerHeight * 0.42),
      height: (point.orders / Math.max(...series.map((s) => s.orders), 1)) * (innerHeight * 0.42),
    }));

    return { points, line, area, ticks, bars, innerHeight };
  }, [series]);

  const active = hover !== null ? geometry.points[hover] : null;

  const handleMove = (event: React.MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - rect.left) / rect.width;
    const x = ratio * WIDTH;
    let nearest = 0;
    let best = Number.POSITIVE_INFINITY;
    geometry.points.forEach((point, index) => {
      const distance = Math.abs(point.x - x);
      if (distance < best) {
        best = distance;
        nearest = index;
      }
    });
    setHover(nearest);
  };

  const total = series.reduce((sum, point) => sum + point.revenue, 0);

  return (
    <div className="relative">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[12.5px] text-muted">
          Invoiced revenue (sent, paid, overdue) across the last six months.
        </p>
        <p className="tnum text-[13px] font-semibold text-ink">{formatMoney(total, currency)}</p>
      </div>

      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="w-full"
        role="img"
        aria-label="Monthly invoiced revenue"
        onMouseMove={handleMove}
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0f6f5c" stopOpacity="0.26" />
            <stop offset="100%" stopColor="#0f6f5c" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {geometry.ticks.map((tick) => (
          <g key={tick.value}>
            <line
              x1={PAD.left}
              x2={WIDTH - PAD.right}
              y1={tick.y}
              y2={tick.y}
              stroke="#e6e1d5"
              strokeWidth="1"
              strokeDasharray={tick.value === 0 ? "0" : "3 4"}
            />
            <text
              x={PAD.left - 9}
              y={tick.y + 3.5}
              textAnchor="end"
              className="tnum"
              fontSize="9.5"
              fill="#98a09d"
            >
              {formatCompactMoney(tick.value, currency)}
            </text>
          </g>
        ))}

        {geometry.bars.map((bar, index) => (
          <rect
            key={`bar-${index}`}
            x={bar.x}
            y={bar.y}
            width={bar.width}
            height={Math.max(bar.height, 1)}
            rx="3"
            fill={hover === index ? "#0f6f5c" : "#dfe7e3"}
            opacity={hover === index ? 0.28 : 1}
          />
        ))}

        <path d={geometry.area} fill="url(#revenueFill)" />
        <path
          className="chart-line"
          d={geometry.line}
          fill="none"
          stroke="#0f6f5c"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {geometry.points.map((point, index) => (
          <g key={point.key}>
            {hover === index ? (
              <line
                x1={point.x}
                x2={point.x}
                y1={PAD.top}
                y2={PAD.top + geometry.innerHeight}
                stroke="#0f6f5c"
                strokeWidth="1"
                strokeDasharray="3 3"
                opacity="0.5"
              />
            ) : null}
            <circle
              cx={point.x}
              cy={point.y}
              r={hover === index ? 5 : 3.4}
              fill="#fff"
              stroke="#0f6f5c"
              strokeWidth="2"
            />
            <text
              x={point.x}
              y={HEIGHT - 9}
              textAnchor="middle"
              fontSize="10"
              fontWeight={hover === index ? 700 : 500}
              fill={hover === index ? "#141a19" : "#98a09d"}
            >
              {point.label}
            </text>
          </g>
        ))}
      </svg>

      {active ? (
        <div
          className="pointer-events-none absolute top-8 rounded-lg border border-line bg-card px-3 py-2 shadow-[var(--shadow-panel)]"
          style={{
            left: `calc(${(active.x / WIDTH) * 100}% - 60px)`,
          }}
        >
          <p className="text-[10px] font-bold tracking-[0.12em] text-muted uppercase">
            {active.label}
          </p>
          <p className="tnum mt-0.5 text-[14px] font-semibold text-ink">
            {formatMoney(active.revenue, currency)}
          </p>
          <p className="tnum text-[11px] text-muted">{active.orders} invoices</p>
        </div>
      ) : null}
    </div>
  );
}
