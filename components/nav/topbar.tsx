"use client";

import Link from "next/link";
import { ThemeToggle } from "./theme-toggle";
import { LogoutButton } from "./logout-button";

/**
 * Thanh trên của điện thoại. Nền đặc (không nhoè) để chữ không lẫn vào
 * nội dung cuộn bên dưới, và chừa phần tai thỏ bằng `safe-area-inset-top`.
 *
 * Có nút Đăng xuất ở đây vì nút ấy trước chỉ nằm trong thanh bên — mà
 * thanh bên thì ẩn hẳn dưới `md`, nên trên điện thoại không có đường nào
 * thoát ra. Thanh bên và thanh này không bao giờ cùng hiện, nên chỉ có
 * đúng một nút "Đăng xuất" sống trong cây tiếp cận ở mỗi khổ màn.
 */
export function TopBar({ projectName, readOnly }: { projectName: string; readOnly?: boolean }) {
  return (
    <header
      className="no-print sticky top-0 z-20 border-b border-border bg-surface md:hidden"
      style={{ paddingTop: "env(safe-area-inset-top)" }}
    >
      {/* 52px — đủ chỗ cho vùng chạm 44px của các nút bên phải. */}
      <div className="flex h-13 items-center gap-2 px-3">
        <Link href="/" className="flex min-h-11 min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className="grid h-6 w-6 shrink-0 place-items-center rounded-[3px] bg-accent text-[11px] font-semibold text-accent-ink"
          >
            {projectName.trim().charAt(0).toUpperCase() || "N"}
          </span>
          <span className="truncate text-sm font-semibold">{projectName}</span>
        </Link>
        <div className="ml-auto flex items-center gap-0.5">
          {readOnly ? (
            <span className="shrink-0 rounded-[var(--radius-chip)] border border-border bg-surface-2 px-1.5 py-0.5 text-xs whitespace-nowrap text-muted">
              Chỉ xem
            </span>
          ) : null}
          <ThemeToggle compact />
          <LogoutButton compact label="Đăng xuất" />
        </div>
      </div>
    </header>
  );
}
