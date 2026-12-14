import "server-only";

export type ActionResult<T = undefined> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string };

export function fail(error: unknown): ActionResult<never> {
  const message = error instanceof Error ? error.message : "Có lỗi xảy ra, thử lại nhé.";
  return { ok: false, error: message };
}

/**
 * Mục 7 — "Đúng số là ưu tiên số 1".
 *
 * Mọi trang đều `force-dynamic` (khai báo ở app/(main)/layout.tsx) nên KHÔNG có
 * bản cache nào ở phía máy chủ để phải xoá: mỗi lần render là một lần đọc lại DB.
 * Việc làm mới màn hình đang mở do `router.refresh()` lo (xem components/use-action.ts).
 *
 * Không dùng `revalidatePath("/", "layout")`: nó trả về cây RSC gốc "/" nên
 * trình duyệt bị nhảy về trang Tổng quan sau mỗi thao tác ghi.
 */
export function revalidateAll(): void {
  // Có chủ đích để trống — xem giải thích ở trên.
}
