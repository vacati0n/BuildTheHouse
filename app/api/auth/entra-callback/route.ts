import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { startSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { appUrl, entraEnabled, exchangeEntraCode, readEntraClaims } from "@/lib/entra";
import { mapEntraAppRoles } from "@/lib/entra-roles";
import { createEntraSession } from "@/lib/entra-session";

/**
 * BẢN MẪU — Entra trả người dùng về đây kèm mã. Đổi mã lấy token rồi mở phiên.
 *
 * Cùng hình dạng với `app/api/auth/callback/route.ts` của Keycloak, cố ý: đó
 * là để thấy rõ phần nào KHÔNG đổi khi chuyển nhà cung cấp. Câu trả lời là
 * gần hết — kiểm state, đổi mã, chặn người không có vai trò, mở cookie phiên
 * đều y nguyên. Thứ đổi là tên claim và chỗ đọc nó, đúng một dòng.
 */
function back(reason: string): NextResponse {
  return NextResponse.redirect(new URL(`/login?entra=${reason}`, appUrl()));
}

export async function GET(req: NextRequest) {
  if (!entraEnabled()) return back("off");

  const store = await cookies();
  const expectedState = store.get("qlxn_entra_state")?.value;
  const verifier = store.get("qlxn_entra_verifier")?.value;
  store.delete("qlxn_entra_state");
  store.delete("qlxn_entra_verifier");

  const params = req.nextUrl.searchParams;
  if (params.get("error")) {
    // `error_description` của Entra dài và nói nhiều hơn cần thiết về tài
    // khoản. Vào nhật ký, không ra trình duyệt.
    console.error(
      `[entra] từ chối: ${params.get("error")} — ${params.get("error_description") ?? ""}`,
    );
    return back("tuchoi");
  }

  const code = params.get("code");
  const state = params.get("state");
  if (!code || !state || !expectedState || state !== expectedState || !verifier) {
    return back("state");
  }

  let tokens;
  try {
    tokens = await exchangeEntraCode(code, verifier);
  } catch (err) {
    console.error("[entra] đổi mã lấy token hỏng:", err);
    return back("token");
  }

  const { sid, username } = await createEntraSession(tokens);

  // ĐÂY LÀ DÒNG KHÁC KEYCLOAK. Bên kia: readClaims(accessToken).roles đọc
  // `realm_access.roles`. Bên này: readEntraClaims(idToken).roles đọc claim
  // `roles` phẳng. Phần ánh xạ sang owner/viewer thì giống hệt.
  const { roles } = readEntraClaims(tokens.idToken);
  const role = mapEntraAppRoles(roles);

  if (!role) {
    await prisma.authSession.deleteMany({ where: { id: sid } });
    console.warn(
      `[entra] ${username} không có app role owner/viewer, từ chối vào. ` +
        `Vai trò nhận được: [${roles.join(", ") || "rỗng"}]`,
    );
    return back("vaitro");
  }

  await startSession({ role, sid, user: username });
  return NextResponse.redirect(new URL("/", appUrl()));
}
