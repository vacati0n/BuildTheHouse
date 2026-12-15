"use client";

import { cn } from "@/lib/cn";
import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "icon";

const variants: Record<Variant, string> = {
  primary: "bg-accent text-accent-ink border border-accent hover:opacity-90",
  secondary: "bg-surface text-ink border border-border hover:border-rule hover:bg-surface-2",
  ghost: "bg-transparent text-muted border border-transparent hover:bg-surface-2 hover:text-ink",
  // Viền đỏ trên nền giấy thay vì khối đỏ đặc: hành động nguy hiểm phải
  // nhìn thấy được, nhưng không được hút mắt hơn con số trên trang.
  danger: "bg-surface text-danger border border-danger hover:bg-danger-soft",
};

/**
 * Cao 44px trên điện thoại (đúng vùng chạm tối thiểu), rút xuống 36px từ
 * `md` trở lên — ngoài công trường bấm một tay thì cần to, tối về ngồi
 * máy soát sổ thì cần dày thông tin. Cùng một nút, hai hoàn cảnh.
 *
 * `sm` chỉ dùng cho thanh công cụ trên màn rộng; đừng đặt `sm` làm nút
 * chính của một màn hình điện thoại.
 */
const sizes: Record<Size, string> = {
  sm: "h-9 px-3 text-xs rounded-[var(--radius-field)] md:h-8",
  md: "h-11 px-4 text-sm rounded-[var(--radius-field)] md:h-9",
  icon: "h-11 w-11 justify-center rounded-[var(--radius-field)] md:h-9 md:w-9",
};

export function Button({
  variant = "secondary",
  size = "md",
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return (
    <button
      className={cn(
        "inline-flex shrink-0 items-center gap-2 font-medium transition-colors duration-150",
        "disabled:opacity-50 disabled:pointer-events-none",
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    />
  );
}
