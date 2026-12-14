"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatShort, formatVnd } from "@/lib/format";
import {
  CHART_COLORS,
  ChartShell,
  ChartTooltip,
  type ChartTooltipProps,
} from "./chart-shell";

export interface CumulativePoint {
  label: string;
  value: number;
}

/** Biểu đồ tích luỹ theo thời gian cho trang chi tiết mục (mục 6.3). */
export function CumulativeChart({ points }: { points: CumulativePoint[] }) {
  return (
    <ChartShell
      label="Chi tích luỹ theo thời gian"
      height={200}
      rows={points.map((p) => ({ name: p.label, value: formatVnd(p.value) }))}
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="cum" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.22} />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke={CHART_COLORS.border} />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: CHART_COLORS.muted }}
            minTickGap={24}
          />
          <YAxis
            tickFormatter={(v: number) => formatShort(v)}
            tickLine={false}
            axisLine={false}
            width={56}
            tick={{ fontSize: 11, fill: CHART_COLORS.muted }}
          />
          <Tooltip
            content={(props) => (
              <ChartTooltip {...(props as ChartTooltipProps)} formatter={(v) => formatVnd(v)} />
            )}
          />
          <Area
            type="monotone"
            dataKey="value"
            name="Tích luỹ"
            stroke={CHART_COLORS.accent}
            strokeWidth={2}
            fill="url(#cum)"
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </ChartShell>
  );
}
