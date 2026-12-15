import "server-only";
import { revalidatePath } from "next/cache";

export type ActionResult<T = undefined> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string };

export function fail(error: unknown): ActionResult<never> {
  const message = error instanceof Error ? error.message : "Có lỗi xảy ra, thử lại nhé.";
  return { ok: false, error: message };
}

/** Mọi trang có thể đổi số sau một thao tác ghi. */
const PAGES = [
  "/",
  "/expenses",
  "/chat",
  "/categories",
  "/contracts",
  "/debts",
  "/plan",
  "/reports",
  "/reports/print",
  "/settings",
] as const;

const DYNAMIC_PAGES = ["/categories/[code]", "/contracts/[id]"] as const;

/**
 * Mục 7 — "Đúng số là ưu tiên số 1": sau mỗi thao tác ghi, màn hình phải thấy
 * số mới ngay.
 *
 * Gọi `revalidatePath` cho TỪNG trang, không dùng `revalidatePath("/", "layout")`.
 * Dạng "layout" trả về cây RSC gốc "/" nên trình duyệt bị nhảy về trang Tổng quan
 * sau mỗi thao tác ghi. Gọi theo từng đường dẫn thì phản hồi của Server Action
 * mang theo cây mới của đúng trang người dùng đang mở, không điều hướng đi đâu cả.
 *
 * Vì sao không chỉ dựa vào `router.refresh()` ở phía client: lệnh đó phát đi ngay
 * sau khi Server Action trả về, và có lúc bị bỏ qua giữa chừng, để lại số cũ trên
 * màn hình. Đánh dấu ở phía máy chủ là cách chắc chắn; `router.refresh()` giữ lại
 * như lớp dự phòng (xem components/use-action.ts).
 */
export function revalidateAll(): void {
  for (const path of PAGES) revalidatePath(path);
  for (const path of DYNAMIC_PAGES) revalidatePath(path, "page");
}
