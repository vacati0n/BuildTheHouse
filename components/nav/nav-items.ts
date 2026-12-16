import type { IconName } from "@/components/ui/icon";

export type NavItem = { href: string; label: string; short: string; icon: IconName };

/**
 * Thứ tự ưu tiên: dùng cho sidebar (desktop) và tab bar (mobile, 5 mục đầu).
 *
 * `icon` là tên trong bộ `components/ui/icon.tsx`, không còn là ký tự
 * trong font. Ký tự kiểu `◉` `⬡` `⌸` lệ thuộc font từng máy, nét mỏng
 * dày lộn xộn, và chẳng ký tự nào nói được "công nợ" hay "hợp đồng".
 */
export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Tổng quan", short: "Tổng quan", icon: "overview" },
  { href: "/expenses", label: "Sổ chi", short: "Sổ chi", icon: "ledger" },
  { href: "/chat", label: "Trợ lý ghi chi", short: "Trợ lý", icon: "assistant" },
  { href: "/categories", label: "Hạng mục", short: "Hạng mục", icon: "categories" },
  { href: "/contracts", label: "Hợp đồng", short: "Hợp đồng", icon: "contracts" },
  { href: "/debts", label: "Công nợ", short: "Công nợ", icon: "debts" },
  { href: "/plan", label: "Kế hoạch mua", short: "Kế hoạch", icon: "plan" },
  { href: "/reports", label: "Báo cáo & dữ liệu", short: "Báo cáo", icon: "reports" },
  // Đặt ngay trên "Cài đặt", không chen vào giữa các mục sổ sách: đây là việc
  // của chủ nhà chứ không phải việc hằng ngày ngoài công trường. `MOBILE_TABS`
  // vẫn đúng 5 mục đầu nên thanh tab của điện thoại không đổi một chút nào.
  { href: "/du-an", label: "Dự án & thành viên", short: "Dự án", icon: "members" },
  { href: "/settings", label: "Cài đặt", short: "Cài đặt", icon: "settings" },
];

/**
 * Chỉ hiện khi đã cấu hình BACKEND_URL. Không nhét vào NAV_ITEMS vì mục này
 * có điều kiện, mà NAV_ITEMS thì dùng cả ở tab bar của điện thoại.
 */
export const BACKEND_ITEM: NavItem = {
  href: "/backend",
  label: "Backend .NET",
  short: "Backend",
  icon: "server",
};

export const MOBILE_TABS = ["/", "/expenses", "/chat", "/debts", "/plan"];
