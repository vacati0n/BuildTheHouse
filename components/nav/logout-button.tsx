"use client";

import { logoutAction } from "@/lib/actions/session";
import { cn } from "@/lib/cn";
import { Icon } from "@/components/ui/icon";

/** Đăng xuất — có cả cho chủ nhà lẫn người đang xem qua link chia sẻ. */
export function LogoutButton({ compact, label }: { compact?: boolean; label: string }) {
  return (
    <form action={logoutAction} className={cn(compact && "contents")}>
      <button
        type="submit"
        aria-label={label}
        title={label}
        className={cn(
          "inline-flex items-center gap-2 rounded-[var(--radius-field)] text-muted",
          "transition-colors hover:bg-surface-2 hover:text-ink",
          compact ? "h-11 w-11 justify-center md:h-9 md:w-9" : "h-11 px-2.5 md:h-9",
        )}
      >
        <Icon name="power" size={18} />
        {compact ? null : <span className="text-xs">{label}</span>}
      </button>
    </form>
  );
}
