import type { ReactNode } from "react";

/**
 * Bộ biểu tượng vẽ bằng SVG, nét 1,6px, hộp 24×24, luôn ăn theo
 * `currentColor`.
 *
 * Lý do có file này: trước đây menu dùng ký tự có sẵn trong font
 * (`◉`, `⏻`, `☰`, `⬡`…). Chúng lệ thuộc vào font của từng máy, không
 * cùng một trọng lượng nét, và không có ký tự nào thật sự mang nghĩa
 * "công nợ" hay "hợp đồng" — người dùng phải đoán. Icon vẽ tay thì cùng
 * một ngữ pháp nét và nói đúng thứ nó chỉ.
 *
 * Thêm icon mới: giữ hộp 24×24, chỉ dùng `stroke`, không `fill`, không
 * nét nào mảnh hơn 1,6px (dưới nắng sẽ biến mất).
 */

const P: Record<string, ReactNode> = {
  // --- Điều hướng ---------------------------------------------------
  overview: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="1.5" />
      <path d="M3 9h18" />
      <path d="M7.5 17v-4M12 17v-2M16.5 17v-5" />
    </>
  ),
  ledger: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="1.5" />
      <path d="M8 3v18" />
      <path d="M11 8h6M11 12h6M11 16h4" />
    </>
  ),
  assistant: (
    <>
      <path d="M21 5v10a1 1 0 0 1-1 1H9.5L5 20V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1z" />
      <path d="M9 9h8M9 12.5h5" />
    </>
  ),
  categories: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="1.5" />
      <path d="M3 10h18M9.5 10v9" />
    </>
  ),
  contracts: (
    <>
      <path d="M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7z" />
      <path d="M14 3v4h4" />
      <path d="M9 16.5c1.4-2 2.4 1 3.8-1s2 1 2.2 1" />
    </>
  ),
  debts: (
    <>
      <path d="M12 4.5v15M6.5 19.5h11M5 8h14" />
      <path d="M5 8l-2.5 5.5h5zM19 8l-2.5 5.5h5z" />
    </>
  ),
  plan: (
    <>
      <path d="M9 3h6a1 1 0 0 1 1 1v1H8V4a1 1 0 0 1 1-1z" />
      <path d="M8 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2" />
      <path d="M8.75 13.25l2.5 2.5 4.25-4.75" />
    </>
  ),
  reports: (
    <>
      <path d="M4 3.5v17h16" />
      <path d="M8.5 20.5v-6M13 20.5v-11M17.5 20.5v-4" />
    </>
  ),
  /* Hai người, không phải một: mục này nói về "ai được vào sổ này", nên
     hình phải có nhiều hơn một người thì mới khác được icon tài khoản. */
  members: (
    <>
      <circle cx="9.5" cy="8" r="3.3" />
      <path d="M3.5 20c0-3.2 2.7-5.2 6-5.2s6 2 6 5.2" />
      <path d="M16 5.2a3.3 3.3 0 0 1 0 5.6" />
      <path d="M17.8 14.9c1.7.7 2.7 2.2 2.7 4.1" />
    </>
  ),
  settings: (
    <>
      <path d="M3.5 7h8.5M16.5 7H20.5M3.5 12h3.5M11.5 12h9M3.5 17h10M17.5 17h3" />
      <circle cx="14" cy="7" r="2.1" />
      <circle cx="9" cy="12" r="2.1" />
      <circle cx="15.5" cy="17" r="2.1" />
    </>
  ),
  server: (
    <>
      <rect x="3" y="4" width="18" height="6.5" rx="1.5" />
      <rect x="3" y="13.5" width="18" height="6.5" rx="1.5" />
      <path d="M6.75 7.25h.01M6.75 16.75h.01" />
    </>
  ),

  // --- Chế độ hiển thị ----------------------------------------------
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4" />
    </>
  ),
  moon: <path d="M20.5 14.8A8.6 8.6 0 0 1 9.2 3.5a8.6 8.6 0 1 0 11.3 11.3z" />,
  monitor: (
    <>
      <rect x="3" y="4.5" width="18" height="12" rx="1.5" />
      <path d="M9 20.5h6M12 16.5v4" />
    </>
  ),

  // --- Thao tác -------------------------------------------------------
  power: (
    <>
      <path d="M12 3.5v8.5" />
      <path d="M7.4 7.1a7 7 0 1 0 9.2 0" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  check: <path d="M5 12.5l4.5 4.5L19 7" />,
  chevronLeft: <path d="M14.5 5.5L8 12l6.5 6.5" />,
  chevronRight: <path d="M9.5 5.5L16 12l-6.5 6.5" />,
  chevronDown: <path d="M5.5 9.5L12 16l6.5-6.5" />,
  arrowRight: <path d="M4 12h15M13 6l6 6-6 6" />,
  edit: (
    <>
      <path d="M16.5 4.5l3 3L8 19H5v-3z" />
      <path d="M14.5 6.5l3 3" />
    </>
  ),
  trash: (
    <>
      <path d="M4.5 6.5h15M9.5 6.5V4h5v2.5" />
      <path d="M6.5 6.5l.9 13a1 1 0 0 0 1 .9h7.2a1 1 0 0 0 1-.9l.9-13" />
    </>
  ),
  download: (
    <>
      <path d="M12 3.5v11M7.5 10.5L12 15l4.5-4.5" />
      <path d="M4.5 18.5v1a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-1" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.4 15.4L20.5 20.5" />
    </>
  ),
  filter: <path d="M3.5 5.5h17l-6.5 7.5v6l-4 2v-8z" />,
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="1.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  link: (
    <>
      <path d="M10.5 13.5a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7l-1.4 1.4" />
      <path d="M13.5 10.5a4 4 0 0 0-5.7 0L5 13.3a4 4 0 0 0 5.7 5.7l1.4-1.4" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,

  // --- Tín hiệu ------------------------------------------------------
  alert: (
    <>
      <path d="M12 3.8L2.8 20h18.4z" />
      <path d="M12 10v4.2M12 17.2h.01" />
    </>
  ),
  /* Ba mức cảnh báo phải khác nhau về HÌNH, không chỉ về màu: tam giác
     cho nghiêm trọng, tròn-chấm-than cho cần để ý, tròn-chữ-i cho thông
     tin. Người mù màu vẫn phân biệt được. */
  warn: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5v5.2M12 16.3h.01" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11.2v5M12 8h.01" />
    </>
  ),
};

export type IconName = keyof typeof P;

export function Icon({
  name,
  size = 20,
  className,
  strokeWidth = 1.6,
}: {
  name: IconName;
  size?: number;
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
      /* Nét không co theo kích cỡ: icon 16px và icon 24px phải nhìn cùng
         một độ đậm, nếu không menu sẽ lổn nhổn. */
      vectorEffect="non-scaling-stroke"
      shapeRendering="geometricPrecision"
    >
      {P[name]}
    </svg>
  );
}
