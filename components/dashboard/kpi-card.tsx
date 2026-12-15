"use client";

import { useState, type ReactNode } from "react";
import { formatVnd } from "@/lib/format";
import { Drawer, BreakdownRow } from "@/components/ui/drawer";
import { Figure, Money, type MoneyState } from "@/components/ui/money";
import { cn } from "@/lib/cn";

export interface BreakdownItem {
  label: string;
  amount: number;
  hint?: string;
  href?: string;
  tone?: "ok" | "warning" | "danger";
}

const TONE_TO_STATE: Record<"ok" | "warning" | "danger", MoneyState> = {
  ok: "settled",
  warning: "unpaid",
  danger: "over",
};

/**
 * Thẻ chỉ số. Mỗi thẻ mở được hộp "Số này gồm những gì?" liệt kê từng
 * thành phần.
 *
 * Hai khổ màn, hai cách xếp:
 *  - Điện thoại: nhãn bên trái, số bên phải, cùng một đường cơ sở. Bốn
 *    thẻ xếp dọc thì bốn con số thẳng một mép phải — liếc một cái là
 *    quét được cả cột, không phải đọc từng thẻ.
 *  - Màn rộng: nhãn trên, số dưới, bốn thẻ nằm ngang.
 *
 * Số KHÔNG đếm lên khi tải nữa. Hiệu ứng ấy khiến con số hiển thị sai
 * trong non một giây, mà "đúng số là ưu tiên số 1" (mục 7 REQUIREMENTS)
 * — và trên điện thoại chậm thì nó còn giật.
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
  const total = breakdown?.reduce((a, b) => a + b.amount, 0) ?? 0;
  const state: MoneyState = tone ? TONE_TO_STATE[tone] : "settled";
  const over = (progress?.ratio ?? 0) > 1;

  return (
    <>
      {/* data-kpi/data-value: để E2E đọc đúng con số, không phụ thuộc cách
          hiển thị rút gọn. */}
      <div
        className="card flex flex-col px-4 py-3.5 md:px-5 md:py-4"
        data-kpi={label}
        data-value={value}
      >
        <div className="flex items-baseline justify-between gap-3 sm:block">
          <p className="label-tech">{label}</p>
          <Figure value={value} state={state} className="shrink-0 text-right sm:mt-2 sm:text-left" />
        </div>

        {progress ? (
          <div className="mt-3">
            <div
              className="h-1 w-full overflow-hidden rounded-full bg-surface-2"
              role="progressbar"
              aria-valuenow={Math.round(progress.ratio * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={progress.caption}
            >
              <div
                className={cn("h-full", over ? "bg-danger" : "bg-accent")}
                style={{ width: `${Math.min(100, Math.max(0, progress.ratio * 100))}%` }}
              />
            </div>
            <p className={cn("num mt-1.5 text-xs", over ? "text-danger" : "text-muted")}>
              {progress.caption}
            </p>
          </div>
        ) : null}

        {sub ? <div className="mt-1.5 text-xs text-muted">{sub}</div> : null}
        {footer ? <div className="mt-3">{footer}</div> : null}

        {breakdown && breakdown.length > 0 ? (
          <button
            onClick={() => setOpen(true)}
            /* Cao 44px trên điện thoại: đây là lối duy nhất vào phần
               giải thích con số, không được để nó thành một dòng chữ
               mảnh khó trúng ngón tay. */
            className="mt-auto inline-flex min-h-11 items-center self-start pt-2 text-left text-xs text-muted transition-colors hover:text-ink md:min-h-0 md:pt-3"
          >
            <span className="link-quiet">Số này gồm những gì?</span>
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
          {breakdownNote ? <p className="mb-3 text-xs text-muted">{breakdownNote}</p> : null}
          <div>
            {breakdown.map((b, i) => (
              <BreakdownRow
                key={i}
                label={b.label}
                hint={b.hint}
                href={b.href}
                tone={b.tone}
                value={<Money value={b.amount} state={b.tone ? TONE_TO_STATE[b.tone] : "settled"} />}
              />
            ))}
            <BreakdownRow label="Tổng" value={<Money value={total} />} strong />
          </div>
        </Drawer>
      ) : null}
    </>
  );
}
