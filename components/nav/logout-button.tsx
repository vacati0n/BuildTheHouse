"use client";

import { logoutAction } from "@/lib/actions/session";
import { cn } from "@/lib/cn";

/** Đăng xuất — có cả cho chủ nhà lẫn người đang xem qua link chia sẻ. */
export function LogoutButton({ compact, label }: { compact?: boolean; label: string }) {
  return (
    <form action={logoutAction} className={cn(compact && "contents")}>
      <button
        type="submit"
        aria-label={label}
        title={label}
        className="inline-flex h-9 items-center gap-2 rounded-lg px-2 text-muted transition-colors hover:bg-surface-2 hover:text-ink"
      >
        <span aria-hidden="true">⏻</span>
        {compact ? null : <span className="text-xs">{label}</span>}
      </button>
    </form>
  );
}
