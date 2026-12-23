"use client";

import type { ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

/**
 * The plot inside `HistoryChart`, and the only module on the overview that
 * imports Recharts. `dashboard-view.tsx` loads it through `next/dynamic` with
 * `ssr: false`, so Recharts and its decimal library (about 450 KB before
 * compression, the largest chunk in the build) leave the dashboard's first
 * load and arrive after hydration. Server render lost nothing: an unmeasured
 * `ResponsiveContainer` draws no chart on the server either.
 *
 * Everything that decides what is drawn (data, ticks, which month is pinned,
 * the tooltip body) stays in `HistoryChart`, so this file is only the drawing.
 */

export type HistoryBarSeries = { key: string; name: string; color: string };

const BAR_CAP_RADIUS = 4;

// Recharts applies `radius` to every segment of a stack, which turns the middle
// pieces into pills. Cap only the topmost segment that actually has value this
// month so the stack still reads as one column.
function topmostSeriesKey(payload: Record<string, unknown>, seriesKeys: string[]) {
  for (let index = seriesKeys.length - 1; index >= 0; index -= 1) {
    if (Number(payload[seriesKeys[index]] ?? 0) > 0) return seriesKeys[index];
  }
  return null;
}

function StackedBarShape({ seriesKey, seriesKeys = [], pinnedMonthKey = null, payload = {}, x = 0, y = 0, width = 0, height = 0, fill }: {
  seriesKey?: string;
  seriesKeys?: string[];
  pinnedMonthKey?: string | null;
  payload?: Record<string, unknown>;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  fill?: string;
}) {
  // A 2px gap in the card's colour separates stacked jobs.
  if (seriesKey !== seriesKeys.find((key) => Number(payload[key] ?? 0) > 0)) height -= 2;
  if (width <= 0 || height <= 0) return null;
  // Clamp to the segment height, or a thin top slice renders the curve as a smear.
  const radius = seriesKey === topmostSeriesKey(payload, seriesKeys) ? Math.min(BAR_CAP_RADIUS, width / 2, height) : 0;
  // Only once a month is actually pinned, so the default view is never dimmed.
  const opacity = pinnedMonthKey && payload.monthKey !== pinnedMonthKey ? 0.35 : 1;
  if (!radius) return <rect x={x} y={y} width={width} height={height} fill={fill} opacity={opacity} />;

  return <path fill={fill} opacity={opacity} d={`M${x},${y + height} L${x},${y + radius} Q${x},${y} ${x + radius},${y} L${x + width - radius},${y} Q${x + width},${y} ${x + width},${y + radius} L${x + width},${y + height} Z`} />;
}

export default function HistoryBarChart({ data, series, ticks, isEarnings, coarsePointer, pinnedMonthKey, onPinIndex, average, renderTooltip }: {
  data: Record<string, string | number>[];
  series: HistoryBarSeries[];
  ticks: number[];
  isEarnings: boolean;
  coarsePointer: boolean;
  pinnedMonthKey: string | null;
  onPinIndex: (index: unknown) => void;
  /** The monthly average, drawn as a reference line behind the bars. */
  average: number;
  /** The floating breakdown for the hovered month; mouse only. */
  renderTooltip: (monthKey: string | null) => ReactNode;
}) {
  const seriesKeys = series.map((entry) => entry.key);
  return <ResponsiveContainer width="100%" height="100%">
    <BarChart data={data} margin={{ left: 0, right: 8, top: 16 }} onClick={coarsePointer ? (state: { activeTooltipIndex?: unknown }) => onPinIndex(state?.activeTooltipIndex) : undefined}>
      <CartesianGrid vertical={false} stroke="var(--border)" />
      <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} />
      {/* Round ticks from `fittedAxisTicks` (whole hours, whole dollars), with
          the domain ending on the last one. Wide enough for a four-figure
          tick like "$1,500" in the narrow right-hand column. */}
      <YAxis width={48} ticks={ticks} domain={[0, ticks[ticks.length - 1]]} interval={0} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} tickFormatter={(value) => isEarnings ? `$${Math.round(Number(value) / 100).toLocaleString("en-US")}` : `${Math.round(Number(value) / 60)}h`} />
      {!coarsePointer && <Tooltip
        cursor={{ fill: "color-mix(in srgb, var(--surface-subtle) 65%, transparent)", radius: 6, stroke: "none" }}
        wrapperStyle={{ outline: "none" }}
        content={({ active, payload }) => renderTooltip(active ? (payload?.[0]?.payload as { monthKey?: string } | undefined)?.monthKey ?? null : null)}
      />}
      {average > 0 && <ReferenceLine y={average} stroke="var(--muted-foreground)" strokeWidth={1.25} strokeDasharray="6 4" />}
      {/* `isAnimationActive` explicitly: the default 'auto' reads the OS
          reduced-motion setting, and motion is meant to play regardless. */}
      {series.map((entry) => <Bar key={entry.key} dataKey={entry.key} name={entry.name} stackId="allocation" fill={entry.color} maxBarSize={28} isAnimationActive animationDuration={500} shape={<StackedBarShape seriesKey={entry.key} seriesKeys={seriesKeys} pinnedMonthKey={coarsePointer ? pinnedMonthKey : null} />} />)}
    </BarChart>
  </ResponsiveContainer>;
}
