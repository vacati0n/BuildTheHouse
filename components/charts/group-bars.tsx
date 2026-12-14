"use client";

import { useRouter } from "next/navigation";
import {
  Bar,
  BarChart,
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

export interface GroupBarRow {
  code: string;
  name: string;
  paid: number;
  /** Phần dự toán còn lại, vẽ nhạt phía sau. 0 nếu nhóm không có dự toán. */
  planRemain: number;
}

/** Chi theo nhóm hạng mục — bar ngang, đã chi (đậm) chồng trên dự kiến (nhạt). */
export function GroupBars({ rows }: { rows: GroupBarRow[] }) {
  const router = useRouter();
  const data = rows.map((r) => ({ ...r, label: `${r.code}. ${shorten(r.name)}` }));

  return (
    <ChartShell
      label="Chi theo nhóm hạng mục"
      height={Math.max(200, data.length * 38 + 24)}
      rows={data.map((d) => ({
        name: d.label,
        value: `đã chi ${formatVnd(d.paid)}${d.planRemain > 0 ? `, dự kiến còn ${formatVnd(d.planRemain)}` : ""}`,
      }))}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 0, right: 56, bottom: 0, left: 0 }}
          barCategoryGap={10}
        >
          <CartesianGrid horizontal={false} stroke={CHART_COLORS.border} />
          <XAxis type="number" hide />
          <YAxis
            type="category"
            dataKey="label"
            width={168}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: CHART_COLORS.muted }}
          />
          <Tooltip
            cursor={{ fill: "var(--surface-2)" }}
            content={(props) => <ChartTooltip {...(props as ChartTooltipProps)} formatter={(v) => formatVnd(v)} />}
          />
          <Bar
            dataKey="paid"
            name="Đã chi"
            stackId="g"
            fill={CHART_COLORS.accent}
            radius={[0, 0, 0, 0]}
            cursor="pointer"
            onClick={(d: { payload?: GroupBarRow }) => {
              if (d.payload) router.push(`/categories#g-${d.payload.code}`);
            }}
          />
          <Bar
            dataKey="planRemain"
            name="Dự kiến còn lại"
            stackId="g"
            fill={CHART_COLORS.accentSoft}
            radius={[0, 4, 4, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartShell>
  );
}

function shorten(name: string): string {
  return name.length > 26 ? name.slice(0, 25) + "…" : name;
}
