"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Drawer "Số này gồm những gì?" — phải trên desktop, bottom sheet trên mobile.
 * Khoá focus, đóng bằng Esc hoặc click nền.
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

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== "Tab") return;
      const nodes = panelRef.current?.querySelectorAll<HTMLElement>(
        'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])',
      );
      if (!nodes || nodes.length === 0) return;
      const first = nodes[0]!;
      const last = nodes[nodes.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex" role="presentation">
      <div
        className="absolute inset-0 bg-black/20 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={cn(
          "relative ml-auto flex h-full w-full flex-col overflow-hidden border-border bg-surface",
          "max-sm:mt-auto max-sm:h-[85vh] max-sm:rounded-t-2xl max-sm:border-t",
          "sm:border-l",
          wide ? "sm:w-[620px]" : "sm:w-[460px]",
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold">{title}</h2>
            {subtitle ? <div className="mt-0.5 text-xs text-muted">{subtitle}</div> : null}
          </div>
          <button
            onClick={onClose}
            aria-label="Đóng"
            className="-mr-1 rounded-lg px-2 py-1 text-muted transition-colors hover:bg-surface-2 hover:text-ink"
          >
            ✕
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

/** Một dòng thành phần trong drawer giải thích con số. */
export function BreakdownRow({
  label,
  value,
  hint,
  tone,
  strong,
  href,
}: {
  label: string;
  value: string;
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
        "flex items-baseline justify-between gap-4 border-b border-border py-2.5 last:border-0",
        strong && "font-semibold",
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
