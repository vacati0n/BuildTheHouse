"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { BACKEND_ITEM, NAV_ITEMS } from "./nav-items";
import { ThemeToggle } from "./theme-toggle";
import { LogoutButton } from "./logout-button";

export function Sidebar({
  projectName,
  showBackend,
}: {
  projectName: string;
  showBackend: boolean;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    setCollapsed(localStorage.getItem("sidebar") === "1");
  }, []);

  function toggle() {
    const v = !collapsed;
    setCollapsed(v);
    localStorage.setItem("sidebar", v ? "1" : "0");
  }

  return (
    <aside
      className={cn(
        "no-print sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-border bg-surface md:flex",
        "transition-[width] duration-200",
        collapsed ? "w-[68px]" : "w-[232px]",
      )}
    >
      <div className="flex h-16 items-center gap-2 px-4">
        <div
          aria-hidden="true"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent text-sm font-semibold text-accent-ink"
        >
          N
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight">{projectName}</p>
            <p className="text-xs text-muted">Quản lý chi phí</p>
          </div>
        )}
      </div>

      <nav aria-label="Điều hướng chính" className="flex-1 space-y-0.5 px-3 py-2">
        {(showBackend ? [...NAV_ITEMS, BACKEND_ITEM] : NAV_ITEMS).map((item) => {
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              title={collapsed ? item.label : undefined}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors duration-150",
                active
                  ? "bg-accent-soft font-medium text-accent"
                  : "text-muted hover:bg-surface-2 hover:text-ink",
                collapsed && "justify-center px-0",
              )}
            >
              <span aria-hidden="true" className="text-base leading-none">
                {item.icon}
              </span>
              {!collapsed && <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      <div
        className={cn(
          "flex items-center gap-1 border-t border-border px-3 py-3",
          collapsed && "flex-col",
        )}
      >
        <ThemeToggle compact={collapsed} />
        <LogoutButton compact={collapsed} label="Đăng xuất" />
        <button
          onClick={toggle}
          aria-label={collapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"}
          className="ml-auto inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink max-md:hidden"
        >
          <span aria-hidden="true">{collapsed ? "»" : "«"}</span>
        </button>
      </div>
    </aside>
  );
}
