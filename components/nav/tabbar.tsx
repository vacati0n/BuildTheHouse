"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { Icon } from "@/components/ui/icon";
import { MOBILE_TABS, NAV_ITEMS } from "./nav-items";

/**
 * Thanh tab dưới của điện thoại.
 *
 * Nền ĐẶC, không làm nhoè nền phía sau: dưới nắng, lớp mờ làm chữ nhãn
 * 11px lẫn vào nội dung đang cuộn bên dưới.
 *
 * Mỗi tab cao 56px và rộng 1/5 màn — ở 320px vẫn là 64×56, vượt vùng
 * chạm tối thiểu 44×44. Mục đang mở đánh dấu bằng vạch nhấn ở mép TRÊN
 * (chỗ mắt nhìn tới) chứ không tô nền cả ô.
 */
export function TabBar() {
  const pathname = usePathname();
  const tabs = MOBILE_TABS.map((h) => NAV_ITEMS.find((i) => i.href === h)!).filter(Boolean);

  return (
    <nav
      aria-label="Điều hướng"
      className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="grid grid-cols-5">
        {tabs.map((item) => {
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex h-14 flex-col items-center justify-center gap-1 px-0.5",
                  "text-[11px] leading-none transition-colors",
                  active ? "font-medium text-accent" : "text-muted",
                )}
              >
                {active ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-3 top-0 h-0.5 rounded-b-full bg-accent"
                  />
                ) : null}
                <Icon name={item.icon} size={20} />
                <span className="w-full truncate text-center">{item.short}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
