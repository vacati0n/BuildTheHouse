"use client";

import { cn } from "@/lib/cn";
import type { ReactNode } from "react";

/**
 * Công tắc chọn một trong vài chế độ (mức giá dự báo, bộ lọc trạng thái…).
 *
 * Trên điện thoại trải hết bề ngang và cao 44px — ngoài công trường bấm
 * một tay thì mục tiêu nhỏ là hỏng. Trên màn rộng co lại vừa nội dung.
 *
 * Ô đang chọn tô nền nhấn; chữ trên nó KHÔNG được tô `muted` (trên nền
 * nhấn chỉ còn 1,39:1) — cứ để thừa hưởng `--accent-ink`.
 */
export function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
  inline,
  className,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; trailing?: ReactNode }[];
  /** Co vừa nội dung từ `sm` trở lên. Mặc định trải hết bề ngang ô chứa
      — an toàn hơn, vì một nhãn dài trong ô hẹp sẽ đẩy cả trang cuộn
      ngang nếu để `w-auto`. */
  inline?: boolean;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "inline-flex w-full rounded-[var(--radius-field)] border border-border p-0.5",
        inline && "sm:w-auto",
        className,
      )}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            aria-pressed={on}
            className={cn(
              "inline-flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center",
              "rounded-[2px] px-2 py-1 text-xs font-medium transition-colors duration-150 sm:min-h-8",
              inline && "sm:flex-none sm:px-3",
              on ? "bg-accent text-accent-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
            )}
          >
            {/* Giá trị kèm theo xuống dòng dưới nhãn thay vì nằm ngang:
                hai ô cạnh nhau trong một thẻ hẹp thì nằm ngang là cụt chữ,
                mà cụt mất chữ số thì còn tệ hơn cụt chữ. */}
            <span className="max-w-full truncate leading-tight">{o.label}</span>
            {o.trailing ? (
              <span className="max-w-full truncate leading-tight">{o.trailing}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
