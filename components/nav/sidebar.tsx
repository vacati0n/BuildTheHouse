"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { Icon } from "@/components/ui/icon";
import { BACKEND_ITEM, NAV_ITEMS } from "./nav-items";
import { ThemeToggle } from "./theme-toggle";
import { LogoutButton } from "./logout-button";

/**
 * Thanh bên của màn rộng.
 *
 * Mục đang mở được đánh dấu bằng một vạch nhấn 2px ở mép trái cộng chữ
 * đậm lên — như kẹp giấy đánh dấu trang trong một tập hồ sơ. Không dùng
 * viên thuốc bo tròn tô nền nhấn: chín mục mà mục nào cũng có thể thành
 * một mảng màu thì màu mất hết nghĩa, trong khi cả hệ này chỉ cho màu
 * xuất hiện khi nó báo một điều gì đó về tiền.
 */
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
        collapsed ? "w-[64px]" : "w-[228px]",
      )}
    >
      <div
        className={cn(
          "flex h-14 items-center gap-2.5 border-b border-border px-3",
          collapsed && "justify-center px-0",
        )}
      >
        <span
          aria-hidden="true"
          className="grid h-7 w-7 shrink-0 place-items-center rounded-[3px] bg-accent text-xs font-semibold text-accent-ink"
        >
          {projectName.trim().charAt(0).toUpperCase() || "N"}
        </span>
        {!collapsed && (
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold leading-tight">
              {projectName}
            </span>
            <span className="label-tech block">Quản lý chi phí</span>
          </span>
        )}
      </div>

      <nav aria-label="Điều hướng chính" className="flex-1 overflow-y-auto px-2 py-2">
        <ul className="space-y-px">
          {(showBackend ? [...NAV_ITEMS, BACKEND_ITEM] : NAV_ITEMS).map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "relative flex h-9 items-center gap-2.5 rounded-[var(--radius-field)] px-2.5",
                    "text-sm transition-colors duration-150",
                    active
                      ? "bg-surface-2 font-medium text-ink"
                      : "text-muted hover:bg-surface-2 hover:text-ink",
                    collapsed && "justify-center px-0",
                  )}
                >
                  {/* Vạch đánh dấu mục đang mở. */}
                  {active ? (
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-accent"
                    />
                  ) : null}
                  <Icon
                    name={item.icon}
                    size={18}
                    className={cn("shrink-0", active && "text-accent")}
                  />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div
        className={cn(
          "flex items-center gap-0.5 border-t border-border px-2 py-2",
          collapsed && "flex-col",
        )}
      >
        {/* Luôn ở dạng icon, kể cả khi thanh bên mở rộng: nhãn chữ "Theo
            máy" + "Đăng xuất" + nút thu gọn cộng lại rộng hơn 228px nên
            trước đây chúng xuống dòng rồi bị cắt mất. Tên đầy đủ vẫn nằm
            ở `aria-label` và tooltip. */}
        <ThemeToggle compact />
        <LogoutButton compact label="Đăng xuất" />
        <button
          onClick={toggle}
          aria-label={collapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"}
          className={cn(
            "inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-field)]",
            "text-muted transition-colors hover:bg-surface-2 hover:text-ink",
            collapsed ? "mt-0.5" : "ml-auto",
          )}
        >
          <Icon name={collapsed ? "chevronRight" : "chevronLeft"} size={18} />
        </button>
      </div>
    </aside>
  );
}
