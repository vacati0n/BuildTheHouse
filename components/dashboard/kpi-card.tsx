"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { formatShort, formatVnd } from "@/lib/format";
import { Drawer, BreakdownRow } from "@/components/ui/drawer";
import { cn } from "@/lib/cn";

export interface BreakdownItem {
  label: string;
  amount: number;
  hint?: string;
  href?: string;
  tone?: "ok" | "warning" | "danger";
}

/**
 * Thẻ KPI (mục 6.1.1). Mỗi thẻ mở được drawer "Số này gồm những gì?"
 * liệt kê từng thành phần của con số.
 */
export function KpiCard({
  label,
  value,
  sub,
  tone,
  progress,
  breakdown,
  breakdownTitle,
  breakdownNote,
  footer,
}: {
  label: string;
  value: number;
  sub?: ReactNode;
  tone?: "ok" | "warning" | "danger";
  progress?: { ratio: number; caption: string };
  breakdown?: BreakdownItem[];
  breakdownTitle?: string;
  breakdownNote?: ReactNode;
  footer?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const display = useCountUp(value);
  const total = breakdown?.reduce((a, b) => a + b.amount, 0) ?? 0;

  const valueColor =
    tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "text-ink";

  return (
    <>
      {/* data-kpi/data-value: để E2E đọc đúng con số, không phụ thuộc cách
          hiển thị rút gọn hay hiệu ứng đếm lên. */}
      <div className="card card-hover flex flex-col p-5" data-kpi={label} data-value={value}>
        <p className="text-xs font-medium text-muted">{label}</p>
        {/* Mục 8: thẻ KPI dùng số rút gọn; số đầy đủ nằm ở tooltip và cho trình đọc màn hình. */}
        <p
          className={cn(
            "num mt-2 text-xl font-semibold leading-none sm:text-[2.5rem] sm:leading-[2.75rem]",
            valueColor,
          )}
          title={formatVnd(value)}
        >
          <span aria-hidden="true">{formatShort(display)}</span>
          <span className="sr-only">{formatVnd(value)}</span>
        </p>

        {progress ? (
          <div className="mt-3">
            <div
              className="h-1.5 w-full overflow-hidden rounded-full bg-accent-soft"
              role="progressbar"
              aria-valuenow={Math.round(progress.ratio * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={progress.caption}
            >
              <div
                className={cn(
                  "h-full rounded-full transition-[width] duration-500",
                  progress.ratio > 1 ? "bg-danger" : "bg-accent",
                )}
                style={{ width: `${Math.min(100, Math.max(0, progress.ratio * 100))}%` }}
              />
            </div>
            <p className="num mt-1.5 text-xs text-muted">{progress.caption}</p>
          </div>
        ) : null}

        {sub ? <div className="mt-2 text-xs text-muted">{sub}</div> : null}
        {footer ? <div className="mt-3">{footer}</div> : null}

        {breakdown && breakdown.length > 0 ? (
          <button
            onClick={() => setOpen(true)}
            className="link-quiet mt-auto pt-3 text-left text-xs text-muted transition-colors hover:text-ink"
          >
            Số này gồm những gì?
          </button>
        ) : null}
      </div>

      {breakdown ? (
        <Drawer
          open={open}
          onClose={() => setOpen(false)}
          title={breakdownTitle ?? label}
          subtitle={`Tổng ${formatVnd(total)}`}
        >
          {breakdownNote ? (
            <p className="mb-3 text-xs text-muted">{breakdownNote}</p>
          ) : null}
          <div>
            {breakdown.map((b, i) => (
              <BreakdownRow
                key={i}
                label={b.label}
                hint={b.hint}
                href={b.href}
                tone={b.tone}
                value={formatVnd(b.amount)}
              />
            ))}
            <BreakdownRow label="Tổng" value={formatVnd(total)} strong />
          </div>
        </Drawer>
      ) : null}
    </>
  );
}

/** Số KPI đếm lên nhẹ khi tải (mục 8 — vi tương tác). */
function useCountUp(target: number, duration = 650): number {
  const [value, setValue] = useState(target);
  const started = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setValue(target);
      return;
    }
    if (started.current) {
      setValue(target);
      return;
    }
    started.current = true;
    const from = 0;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(from + (target - from) * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);

  return value;
}
