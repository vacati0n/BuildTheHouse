"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { formatPct, formatVnd } from "@/lib/format";
import {
  CHART_COLORS,
  ChartShell,
  ChartTooltip,
  type ChartTooltipProps,
} from "./chart-shell";

export interface DonutSlice {
  name: string;
  value: number;
}

/**
 * Cơ cấu chi — đơn sắc theo accent, tối đa 6 lát + "Khác" (mục 6.1.4, mục 8).
 */
export function SpendDonut({ slices, total }: { slices: DonutSlice[]; total: number }) {
  const shades = ["100%", "82%", "66%", "52%", "40%", "30%", "22%"];

  return (
    <ChartShell
      label="Cơ cấu chi theo nhóm hạng mục"
      height={236}
      rows={slices.map((s) => ({
        name: s.name,
        value: `${formatVnd(s.value)} (${formatPct(total ? s.value / total : null)})`,
      }))}
    >
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={slices}
            dataKey="value"
            nameKey="name"
            innerRadius="56%"
            outerRadius="86%"
            paddingAngle={1}
            stroke={CHART_COLORS.surface}
            strokeWidth={2}
            isAnimationActive={false}
          >
            {slices.map((_, i) => (
              <Cell
                key={i}
                fill={`color-mix(in srgb, var(--accent) ${shades[i] ?? "18%"}, var(--surface))`}
              />
            ))}
          </Pie>
          <Tooltip content={(props) => <ChartTooltip {...(props as ChartTooltipProps)} formatter={(v) => formatVnd(v)} />} />
        </PieChart>
      </ResponsiveContainer>
    </ChartShell>
  );
}
