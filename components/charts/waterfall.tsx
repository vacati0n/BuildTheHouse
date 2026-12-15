"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ReferenceLine,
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

export interface WaterfallStep {
  name: string;
  value: number;
  /** true = cột tổng (vẽ từ 0), false = cột cộng thêm (vẽ nổi). */
  isTotal?: boolean;
}

/**
 * "Từ ngân sách tới dự báo" (mục 6.1.2).
 * Mỗi bước cộng dồn; đường kẻ ngang tại mức ngân sách.
 */
export function Waterfall({
  steps,
  budget,
  height = 280,
}: {
  steps: WaterfallStep[];
  budget: number;
  height?: number;
}) {
  let running = 0;
  const data = steps.map((s) => {
    if (s.isTotal) {
      const row = { name: s.name, base: 0, span: s.value, total: s.value, isTotal: true };
      running = s.value;
      return row;
    }
    const base = running;
    running += s.value;
    return { name: s.name, base, span: s.value, total: running, isTotal: false };
  });

  return (
    <ChartShell
      label="Biểu đồ thác nước từ đã chi tới dự báo khi hoàn thiện"
      description="Từ ngân sách tới dự báo"
      height={height}
      rows={[
        ...data.map((d) => ({ name: d.name, value: formatVnd(d.span) })),
        { name: "Ngân sách", value: formatVnd(budget) },
      ]}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 28, right: 8, bottom: 4, left: 8 }}>
          <CartesianGrid vertical={false} stroke={CHART_COLORS.border} strokeDasharray="0" />
          <XAxis
            dataKey="name"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: CHART_COLORS.muted }}
            interval={0}
          />
          <YAxis
            tickFormatter={(v: number) => formatShort(v)}
            tickLine={false}
            axisLine={false}
            width={56}
            tick={{ fontSize: 11, fill: CHART_COLORS.muted }}
          />
          <Tooltip
            cursor={{ fill: "var(--surface-2)" }}
            content={(props) => (
              <ChartTooltip {...(props as ChartTooltipProps)} formatter={(v) => formatVnd(v)} />
            )}
          />
          <ReferenceLine
            y={budget}
            stroke={CHART_COLORS.danger}
            strokeDasharray="4 4"
            label={{
              value: `Ngân sách ${formatShort(budget)}`,
              // Căn trái và nâng lên khỏi đường kẻ: đặt bên phải thì hoặc
              // tràn ra ngoài khung vẽ và bị cắt, hoặc phải chừa một máng
              // lề 90px — mà trên điện thoại máng ấy ăn mất nửa biểu đồ.
              position: "insideTopLeft",
              dy: -16,
              fontSize: 11,
              fill: CHART_COLORS.danger,
            }}
          />
          <Bar dataKey="base" stackId="w" fill="transparent" isAnimationActive={false} />
          {/* Cột vuông, không bo đầu: đây là biểu đồ của một bảng dự toán. */}
          <Bar dataKey="span" stackId="w" radius={[0, 0, 0, 0]} maxBarSize={72}>
            {data.map((d, i) => (
              <Cell
                key={i}
                fill={d.isTotal ? CHART_COLORS.accent : CHART_COLORS.accentSoft}
                stroke={d.isTotal ? "none" : CHART_COLORS.accent}
              />
            ))}
            <LabelList
              dataKey="span"
              position="top"
              formatter={(v: number) => formatShort(v)}
              style={{ fontSize: 11, fill: CHART_COLORS.ink }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartShell>
  );
}
