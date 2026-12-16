import { NextResponse } from "next/server";
import { endSession, getSession } from "@/lib/auth";
import { appUrl, buildEntraLogoutUrl, entraEnabled } from "@/lib/entra";
import { entraSessionIdToken } from "@/lib/entra-session";

/**
 * BẢN MẪU — đăng xuất khỏi Entra External ID.
 *
 * Hai việc, theo đúng thứ tự này:
 *
 * 1. Lấy id_token RA TRƯỚC khi xoá phiên. `endSession()` xoá dòng AuthSession,
 *    mà id_token nằm trong đó; đảo thứ tự thì còn lại một cú chuyển hướng
 *    không có `id_token_hint`, và Microsoft sẽ hiện trang "chọn tài khoản để
 *    thoát" — người dùng tưởng đã thoát rồi, hoá ra chưa.
 * 2. Xoá phiên phía app, rồi mới đẩy sang Entra để thoát phiên trình duyệt ở
 *    bên đó. Chỉ xoá cookie mà không gọi sang Entra thì lần sau bấm "đăng
 *    nhập" sẽ vào thẳng, không hỏi gì — trên máy dùng chung đó là lỗ hổng.
 */
export async function GET() {
  const base = appUrl();
  const session = await getSession();
  const idToken = session?.sid ? await entraSessionIdToken(session.sid) : null;

  await endSession();

  if (!entraEnabled() || !idToken) {
    return NextResponse.redirect(new URL("/login", base));
  }
  return NextResponse.redirect(buildEntraLogoutUrl(idToken));
}
