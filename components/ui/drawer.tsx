"use client";

import { useRef, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Icon } from "./icon";
import { useModalKeys } from "./use-modal-keys";

/**
 * Hộp thoại giải thích "Số này gồm những gì?".
 *
 * Trên màn rộng: tấm trượt bên phải, để con số gốc vẫn còn trong tầm mắt
 * mà đối chiếu. Trên điện thoại: bottom sheet — ngón cái với tới được
 * mép dưới, mép trên thì không.
 *
 * Nền mờ là một lớp đen phẳng, KHÔNG làm nhoè nền phía sau: nhoè là mánh
 * trang trí, lại còn ăn GPU trên máy yếu.
 */
export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  const panelRef = useRef<HTMLDivElement>(null);

  useModalKeys(open, panelRef, onClose);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex" role="presentation">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={cn(
          "relative ml-auto flex h-full w-full flex-col overflow-hidden border-border bg-surface",
          // Bottom sheet ôm vừa nội dung, chỉ cao tối đa 88vh rồi mới cuộn —
          // một bảng ba dòng không nên chiếm gần hết màn hình.
          "max-sm:mt-auto max-sm:h-auto max-sm:max-h-[88vh] max-sm:rounded-t-[10px] max-sm:border-t",
          "sm:border-l",
          wide ? "sm:w-[620px]" : "sm:w-[460px]",
        )}
      >
        {/* Tay nắm: dấu hiệu quen thuộc "kéo xuống để đóng" của bottom sheet. */}
        <div aria-hidden="true" className="mx-auto mt-2 h-1 w-9 rounded-full bg-rule sm:hidden" />

        <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3 md:px-5">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">{title}</h2>
            {subtitle ? <div className="mt-0.5 text-xs text-muted">{subtitle}</div> : null}
          </div>
          <button
            onClick={onClose}
            aria-label="Đóng"
            className="-mr-1.5 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-field)] text-muted transition-colors hover:bg-surface-2 hover:text-ink md:h-9 md:w-9"
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        <div
          className="flex-1 overflow-y-auto px-4 py-4 md:px-5"
          style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

/**
 * Một dòng thành phần trong hộp giải thích.
 *
 * Đây chính là cái bảng mà người ta mở ra để cộng tay lại xem có khớp
 * không — nên nhãn bên trái, số bên phải, mọi hàng đơn vị thẳng một mép,
 * và dòng tổng có nét đậm phía trên.
 */
export function BreakdownRow({
  label,
  value,
  hint,
  tone,
  strong,
  href,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: "ok" | "warning" | "danger";
  strong?: boolean;
  href?: string;
}) {
  const color =
    tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "text-ink";
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-4 py-2.5",
        strong ? "rule-total mt-1 font-semibold" : "border-b border-border last:border-0",
      )}
    >
      <div className="min-w-0">
        {href ? (
          <a href={href} className="link-quiet text-sm">
            {label}
          </a>
        ) : (
          <span className="text-sm">{label}</span>
        )}
        {hint ? <p className="mt-0.5 text-xs text-muted">{hint}</p> : null}
      </div>
      <span className={cn("num shrink-0 text-sm", color)}>{value}</span>
    </div>
  );
}
