import { useColorScheme } from "react-native";

/**
 * Màu của app điện thoại, chép đúng giá trị từ `app/globals.css` của bản web.
 *
 * Chép chứ không nhập khẩu, vì bên kia là CSS custom property còn React Native
 * không có CSS. Các tỷ lệ tương phản ghi trong globals.css đã được đo và đạt
 * AA — chép nguyên số là giữ được kết quả đó; tự chọn lại màu cho "hợp điện
 * thoại" là làm lại từ đầu một việc đã xong.
 *
 * Đây là món nợ đã biết: đổi màu ở web thì phải sửa cả đây. Trả nợ bằng cách
 * đưa bảng màu ra một gói dùng chung, cùng lúc với lib/format.ts — xem
 * mobile/README.md mục "Chỗ còn hở".
 */

export interface BangMau {
  bg: string;
  surface: string;
  surface2: string;
  border: string;
  ink: string;
  ink2: string;
  muted: string;
  accent: string;
  accentInk: string;
  accentSoft: string;
  danger: string;
  dangerSoft: string;
  warning: string;
  warningSoft: string;
}

const SANG: BangMau = {
  bg: "#f2f2ef",
  surface: "#ffffff",
  surface2: "#e9e9e4",
  border: "#d7d7d1",
  ink: "#17181a",
  ink2: "#3a3d41",
  muted: "#5e6266",
  accent: "#1c4f58",
  accentInk: "#ffffff",
  accentSoft: "#dce8ea",
  danger: "#9e2420",
  dangerSoft: "#f6e2df",
  warning: "#8a5208",
  warningSoft: "#f5e7d2",
};

const TOI: BangMau = {
  bg: "#101214",
  surface: "#171a1c",
  surface2: "#1f2326",
  border: "#2e3337",
  ink: "#eceef0",
  ink2: "#c3c8cc",
  muted: "#9ba2a8",
  accent: "#86c5d0",
  accentInk: "#0a2126",
  accentSoft: "#1d3940",
  danger: "#f09890",
  dangerSoft: "#3a1f1c",
  warning: "#e2af66",
  warningSoft: "#352814",
};

export function useMau(): BangMau {
  return useColorScheme() === "dark" ? TOI : SANG;
}
