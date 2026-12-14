"use client";

import { useState } from "react";
import { KpiCard, type BreakdownItem } from "./kpi-card";
import { formatShort } from "@/lib/format";
import { cn } from "@/lib/cn";

/**
 * Thẻ "Dự báo khi hoàn thiện" với công tắc chọn mức giá (mục 6.1.1).
 */
export function ForecastCard({
  mid,
  saving,
  gapMid,
  gapSaving,
  breakdownMid,
  breakdownSaving,
}: {
  mid: number;
  saving: number;
  gapMid: number;
  gapSaving: number;
  breakdownMid: BreakdownItem[];
  breakdownSaving: BreakdownItem[];
}) {
  const [level, setLevel] = useState<"mid" | "saving">("mid");
  const isMid = level === "mid";
  const value = isMid ? mid : saving;
  const gap = isMid ? gapMid : gapSaving;

  return (
    <KpiCard
      label="Dự báo khi hoàn thiện"
      value={value}
      tone={gap < 0 ? "danger" : undefined}
      breakdownTitle={`Dự báo khi hoàn thiện — ${isMid ? "tầm trung" : "tiết kiệm"}`}
      breakdown={isMid ? breakdownMid : breakdownSaving}
      breakdownNote="Đã chi + công nợ + còn phải trả theo hợp đồng + kế hoạch mua còn lại (kèm dự phòng)."
      sub={
        gap < 0 ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 font-medium text-danger">
            Vượt {formatShort(-gap)}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 font-medium text-accent">
            Dư {formatShort(gap)}
          </span>
        )
      }
      footer={
        <div
          role="group"
          aria-label="Mức giá dự báo"
          className="inline-flex rounded-lg border border-border p-0.5"
        >
          {(
            [
              ["mid", "Tầm trung", mid],
              ["saving", "Tiết kiệm", saving],
            ] as const
          ).map(([key, text, amount]) => (
            <button
              key={key}
              onClick={() => setLevel(key)}
              aria-pressed={level === key}
              className={cn(
                "rounded-[6px] px-2.5 py-1 text-xs transition-colors",
                level === key ? "bg-accent text-accent-ink" : "text-muted hover:text-ink",
              )}
            >
              {text}
              {/* Không tô màu riêng: thừa hưởng màu chữ của chính nút, vì nút
                  đang chọn có nền nhấn — tô muted lên đó chỉ còn 1,39:1. */}
              <span className="num ml-1.5">{formatShort(amount)}</span>
            </button>
          ))}
        </div>
      }
    />
  );
}
