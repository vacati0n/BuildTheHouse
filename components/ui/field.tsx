"use client";

import { cn } from "@/lib/cn";
import type {
  InputHTMLAttributes,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
  ReactNode,
} from "react";

/**
 * Ô nhập.
 *
 * Cỡ chữ 16px trên điện thoại là bắt buộc, không phải ý thích: iOS Safari
 * tự phóng to cả trang khi người ta chạm vào một ô có chữ nhỏ hơn 16px,
 * rồi để nguyên như thế — đang đứng ngoài công trường nhập một khoản chi
 * mà trang nhảy cỡ là hỏng nhịp. Từ `md` trở lên rút về 14px cho dày.
 *
 * Cao 44px trên điện thoại (vùng chạm tối thiểu), 40px trên màn rộng.
 */
const base =
  "w-full rounded-[var(--radius-field)] border border-border bg-surface text-ink " +
  "placeholder:text-muted transition-colors duration-150 " +
  "focus:border-accent disabled:opacity-60 " +
  "text-base md:text-sm";

export function Input({
  className,
  numeric,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { numeric?: boolean }) {
  return (
    <input
      className={cn(base, "h-11 px-3 md:h-10", numeric && "num text-right", className)}
      {...rest}
    />
  );
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(base, "px-3 py-2.5 leading-6", className)} {...rest} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(base, "h-11 pl-3 pr-8 md:h-10", className)} {...rest}>
      {children}
    </select>
  );
}

export function Label({
  htmlFor,
  children,
  className,
}: {
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label htmlFor={htmlFor} className={cn("label-tech mb-1.5 block", className)}>
      {children}
    </label>
  );
}

/** Câu giải thích dưới ô nhập. Dùng với `aria-describedby`. */
export function Hint({
  id,
  children,
  className,
}: {
  id?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <p id={id} className={cn("mt-1.5 text-xs text-muted", className)}>
      {children}
    </p>
  );
}

/** Báo lỗi của một ô. Luôn kèm chữ, không chỉ tô đỏ viền. */
export function FieldError({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="mt-1.5 text-xs font-medium text-danger">
      {children}
    </p>
  );
}
