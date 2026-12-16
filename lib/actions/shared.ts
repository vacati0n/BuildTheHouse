import "server-only";
import { revalidatePath } from "next/cache";
import { requireAccount, requireOwner, type AccountHandle, type Session } from "@/lib/auth";
import { withProject } from "@/lib/db";

export type ActionResult<T = undefined> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string };

export function fail(error: unknown): ActionResult<never> {
  const message = error instanceof Error ? error.message : "Có lỗi xảy ra, thử lại nhé.";
  return { ok: false, error: message };
}

/**
 * Khung chung của mọi Server Action ghi dữ liệu: kiểm quyền, mở ngữ cảnh dự án,
 * rồi mới chạy thân hàm; lỗi nào cũng thành `{ ok: false }` cho giao diện.
 *
 * Trước đợt này, mỗi action tự viết `try { await requireOwner(); … } catch`.
 * Ba việc đó nay gom vào một chỗ, và quan trọng nhất là việc thứ hai: **mở
 * ngữ cảnh dự án**. Thiếu nó thì mọi lời gọi Prisma trong thân hàm ném lỗi
 * (`lib/project-scope.ts`), nên không có cách nào viết một action mới mà quên
 * lọc theo dự án — quên là action đó không chạy được một lần nào.
 *
 * Thân hàm nhận `session` vì vài chỗ cần biết đang phục vụ ai (trần số lượt
 * gọi trợ lý đếm theo người, chẳng hạn).
 */
export async function ownerAction<T>(
  fn: (session: Session) => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  try {
    const session = await requireOwner();
    return await withProject(session.projectId, () => fn(session));
  } catch (e) {
    // `redirect()` của Next báo hiệu bằng cách NÉM. Nuốt nó ở đây thì một cú
    // điều hướng biến thành một dòng chữ đỏ vô nghĩa trên màn hình.
    if (e instanceof Error && typeof (e as { digest?: unknown }).digest === "string") throw e;
    return fail(e);
  }
}

/**
 * Khung của những action ĐI NGANG MỌI DỰ ÁN: chọn dự án, tạo dự án mới.
 *
 * Khác `ownerAction()` đúng một chỗ, và chỗ ấy là cả vấn đề: hàm này **KHÔNG
 * mở `withProject`**. Nó không mở được — "liệt kê dự án của tôi" và "tạo dự án
 * mới" không thuộc dự án nào, mà `ownerAction` thì bắt buộc phải có một
 * `session.projectId` để mở.
 *
 * Nghĩa là thân hàm chạy NGOÀI lớp lọc. Mọi lời gọi `prisma.<model>` quen tay
 * trong đó sẽ ném `MissingProjectContextError` — và đó là điều tốt, nó nhắc
 * đúng lúc. Thân hàm chỉ được gọi những hàm trong `lib/projects.ts`, nơi từng
 * lời gọi `unscopedPrisma` đã viết rõ ai được phép và kiểm ở đâu.
 *
 * Cổng quyền ở đây là `requireAccount()`, KHÔNG phải `requireOwner()`: người
 * chưa thuộc dự án nào vẫn phải vào được (họ cần thấy màn hình "chưa có dự
 * án"), và `requireOwner()` sẽ chặn nhầm họ. Việc nào cần thêm quyền thì tự
 * kiểm `acc.role` trong thân hàm.
 */
export async function accountAction<T>(
  fn: (account: AccountHandle) => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  try {
    return await fn(await requireAccount());
  } catch (e) {
    if (e instanceof Error && typeof (e as { digest?: unknown }).digest === "string") throw e;
    return fail(e);
  }
}

/** Mọi trang có thể đổi số sau một thao tác ghi. */
const PAGES = [
  "/",
  "/du-an",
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
