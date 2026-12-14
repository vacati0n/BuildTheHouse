"use client";

import type { ReactNode } from "react";

/**
 * Biểu đồ luôn kèm bảng số liệu ẩn cho trình đọc màn hình (mục 7 — accessibility).
 */
function stripTabIndex(node: HTMLDivElement | null): void {
  if (!node) return;
  const strip = () =>
    node
      .querySelectorAll<HTMLElement>("[tabindex]")
      .forEach((el) => el.setAttribute("tabindex", "-1"));
  strip();
  // Recharts vẽ lại khi đổi kích thước, nên phải theo dõi tiếp.
  new MutationObserver(strip).observe(node, { childList: true, subtree: true });
}

export function ChartShell({
  label,
  description,
  rows,
  children,
  height = 240,
}: {
  label: string;
  description?: string;
  rows: { name: string; value: string }[];
  children: ReactNode;
  height?: number;
}) {
  return (
    <figure className="m-0">
      {/* Trình đọc màn hình chỉ cần nhãn + bảng số ở dưới; ruột SVG của Recharts
          sinh ra hàng loạt <path role="img"> không tên nên phải ẩn khỏi cây a11y. */}
      <div role="img" aria-label={label} style={{ height }}>
        {/* Recharts tự gắn tabindex=0 lên khung SVG; aria-hidden mà bên trong
            vẫn focus được là lỗi a11y, nên gỡ tabindex ngay khi vẽ xong. */}
        <div aria-hidden="true" style={{ height: "100%" }} ref={stripTabIndex}>
          {children}
        </div>
      </div>
      <figcaption className="sr-only-table">
        <table>
          <caption>{description ?? label}</caption>
          <thead>
            <tr>
              <th scope="col">Hạng mục</th>
              <th scope="col">Giá trị</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name}>
                <th scope="row">{r.name}</th>
                <td>{r.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </figcaption>
    </figure>
  );
}

export const CHART_COLORS = {
  accent: "var(--accent)",
  accentSoft: "var(--accent-soft)",
  muted: "var(--muted)",
  border: "var(--border)",
  danger: "var(--danger)",
  warning: "var(--warning)",
  ink: "var(--ink)",
  surface: "var(--surface)",
};

interface TooltipPayload {
  name?: unknown;
  value?: unknown;
  payload?: unknown;
}

export interface ChartTooltipProps {
  active?: boolean;
  payload?: TooltipPayload[];
  label?: unknown;
  formatter: (v: number) => string;
}

export function ChartTooltip({ active, payload, label, formatter }: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-sm">
      {label !== undefined && label !== null ? (
        <p className="mb-1 font-medium">{String(label)}</p>
      ) : null}
      {payload.map((p, i) => (
        <p key={i} className="num flex items-center justify-between gap-4">
          <span className="text-muted">{p.name === undefined ? "" : String(p.name)}</span>
          <span>{formatter(Number(p.value ?? 0))}</span>
        </p>
      ))}
    </div>
  );
}
