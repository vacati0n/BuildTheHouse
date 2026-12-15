import { cn } from "@/lib/cn";
import type { ReactNode } from "react";

export type Tone = "neutral" | "accent" | "warning" | "danger" | "estimate";

/**
 * Chip trạng thái. Góc vuông (bo 3px) chứ không phải viên thuốc bo tròn:
 * đây là con dấu đóng bên cạnh một dòng sổ, không phải nhãn của một ứng
 * dụng. Mỗi tone đã kiểm tương phản chữ/nền ở cả hai chế độ — xem
 * DESIGN.md.
 *
 * Tone KHÔNG được chọn cho đẹp. Bốn trạng thái, bốn tone, không có
 * trường hợp thứ năm:
 *   accent   đã chốt / đang chạy đúng kế hoạch
 *   warning  chưa trả, chưa có giá, công nợ
 *   danger   vượt ngân sách, thất thoát, hợp đồng vỡ
 *   estimate tạm tính (viền đứt nét — dấu hiệu không phụ thuộc màu)
 *   neutral  thông tin trung tính, không mang tín hiệu nào
 */
const tones: Record<Tone, string> = {
  neutral: "bg-surface-2 text-muted border-border",
  accent: "bg-accent-soft text-accent border-accent-soft",
  warning: "bg-warning-soft text-warning border-warning-soft",
  danger: "bg-danger-soft text-danger border-danger-soft",
  estimate: "bg-transparent text-muted border-rule border-dashed",
};

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: Tone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-[var(--radius-chip)] border px-1.5 py-0.5",
        "text-xs font-medium",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
