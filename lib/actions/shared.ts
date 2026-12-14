import "server-only";
import { revalidatePath } from "next/cache";

export type ActionResult<T = undefined> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string };

export function fail(error: unknown): ActionResult<never> {
  const message = error instanceof Error ? error.message : "Có lỗi xảy ra, thử lại nhé.";
  return { ok: false, error: message };
}

/**
 * Mục 7: sau mỗi thao tác ghi, mọi màn hình phải thấy số mới ngay.
 * Làm mới toàn bộ cây route thay vì cache số tổng ở client.
 */
export function revalidateAll(): void {
  revalidatePath("/", "layout");
}
