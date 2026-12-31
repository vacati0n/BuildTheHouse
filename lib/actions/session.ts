"use server";

import { redirect } from "next/navigation";
import { endSession, getSession } from "@/lib/auth";
import { sessionRefreshToken } from "@/lib/auth-session";
import { dangXuat, identityEnabled } from "@/lib/identity";

/**
 * Đăng xuất.
 *
 * Hai việc, theo đúng thứ tự này:
 *
 * 1. Lấy refresh token RA TRƯỚC. `endSession()` xoá dòng AuthSession, mà token
 *    nằm trong đó; đảo thứ tự thì app quên token còn Identity vẫn giữ nguyên
 *    chuỗi sống tới ngày hết hạn (14 ngày) — một bản sao lọt ra ngoài trong
 *    khoảng đó vẫn đổi được token mới.
 * 2. Xoá phiên phía app, rồi mới báo cho Identity đóng chuỗi. Báo sau chứ
 *    không báo trước: lời gọi ấy có thể hỏng vì mạng, và đăng xuất thì không
 *    bao giờ được phép hỏng.
 *
 * Khác Keycloak ở chỗ không còn cú chuyển hướng nào: Identity không giữ phiên
 * trình duyệt, nên không có "phiên bên kia" để thoát.
 */
export async function logoutAction(): Promise<void> {
  const session = await getSession();
  const refreshToken =
    session?.sid && identityEnabled() ? await sessionRefreshToken(session.sid) : null;

  await endSession();

  // `dangXuat` tự nuốt mọi lỗi — xem ghi chú ở `lib/identity.ts`.
  if (refreshToken) await dangXuat(refreshToken);

  redirect("/login");
}
