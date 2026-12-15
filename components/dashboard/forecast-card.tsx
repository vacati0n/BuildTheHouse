"use client";

import { useState } from "react";
import { KpiCard, type BreakdownItem } from "./kpi-card";
import { Segmented } from "@/components/ui/segmented";
import { Money } from "@/components/ui/money";
import { formatShort } from "@/lib/format";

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
        // Luôn có CHỮ "Vượt"/"Dư" đi kèm, không bắt người đọc suy ra từ
        // màu — người mù màu và bản in đen trắng vẫn phải hiểu đúng.
        gap < 0 ? (
          <span className="font-medium text-danger">
            Vượt <Money value={-gap} short state="over" />
          </span>
        ) : (
          <span className="font-medium text-accent">
            Dư <Money value={gap} short />
          </span>
        )
      }
      footer={
        <Segmented
          label="Mức giá dự báo"
          value={level}
          onChange={setLevel}
          options={[
            // Không tô màu riêng cho số trong nút: ô đang chọn có nền nhấn,
            // tô `muted` lên đó chỉ còn 1,39:1.
            { value: "mid", label: "Tầm trung", trailing: <span className="num">{formatShort(mid)}</span> },
            { value: "saving", label: "Tiết kiệm", trailing: <span className="num">{formatShort(saving)}</span> },
          ]}
        />
      }
    />
  );
}
