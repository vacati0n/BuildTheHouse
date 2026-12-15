export type NavItem = { href: string; label: string; short: string; icon: string };

/** Thứ tự ưu tiên: dùng cho sidebar (desktop) và tab bar (mobile, 5 mục đầu). */
export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Tổng quan", short: "Tổng quan", icon: "◧" },
  { href: "/expenses", label: "Sổ chi", short: "Sổ chi", icon: "☰" },
  { href: "/chat", label: "Trợ lý ghi chi", short: "Trợ lý", icon: "◍" },
  { href: "/categories", label: "Hạng mục", short: "Hạng mục", icon: "◳" },
  { href: "/contracts", label: "Hợp đồng", short: "Hợp đồng", icon: "⬡" },
  { href: "/debts", label: "Công nợ", short: "Công nợ", icon: "⬒" },
  { href: "/plan", label: "Kế hoạch mua", short: "Kế hoạch", icon: "⬓" },
  { href: "/reports", label: "Báo cáo & dữ liệu", short: "Báo cáo", icon: "⌸" },
  { href: "/settings", label: "Cài đặt", short: "Cài đặt", icon: "⚙" },
];

/**
 * Chỉ hiện khi đã cấu hình BACKEND_URL. Không nhét vào NAV_ITEMS vì mục này
 * có điều kiện, mà NAV_ITEMS thì dùng cả ở tab bar của điện thoại.
 */
export const BACKEND_ITEM: NavItem = {
  href: "/backend",
  label: "Backend .NET",
  short: "Backend",
  icon: "◉",
};

export const MOBILE_TABS = ["/", "/expenses", "/chat", "/debts", "/plan"];
