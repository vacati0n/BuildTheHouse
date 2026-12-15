import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { mapRealmRoles, startSession } from "@/lib/auth";
import { exchangeCode, oidcEnabled } from "@/lib/oidc";
import { createAuthSession } from "@/lib/oidc-session";
import { prisma } from "@/lib/db";

function back(reason: string): NextResponse {
  const base = process.env.APP_URL ?? "http://localhost:3000";
  return NextResponse.redirect(new URL(`/login?kc=${reason}`, base));
}

/** Keycloak trả người dùng về đây kèm mã. Đổi mã lấy token rồi mở phiên. */
export async function GET(req: NextRequest) {
  if (!oidcEnabled()) return back("off");

  const store = await cookies();
  const expectedState = store.get("qlxn_oidc_state")?.value;
  const verifier = store.get("qlxn_oidc_verifier")?.value;
  store.delete("qlxn_oidc_state");
  store.delete("qlxn_oidc_verifier");

  const params = req.nextUrl.searchParams;
  if (params.get("error")) {
    console.error("[oidc] Keycloak từ chối:", params.get("error"));
    return back("tuchoi");
  }

  const code = params.get("code");
  const state = params.get("state");
  // Thiếu state, hoặc state không khớp cái mình vừa phát, nghĩa là request này
  // không bắt đầu từ đây — đó đúng là hình dạng của một cuộc tấn công CSRF.
  if (!code || !state || !expectedState || state !== expectedState || !verifier) {
    return back("state");
  }

  let tokens;
  try {
    tokens = await exchangeCode(code, verifier);
  } catch (err) {
    console.error("[oidc] đổi mã lấy token hỏng:", err);
    return back("token");
  }

  const { sid, username, roles } = await createAuthSession(tokens);
  const role = mapRealmRoles(roles);
  if (!role) {
    // Tài khoản có thật nhưng không có vai trò nào của app này.
    await prisma.authSession.deleteMany({ where: { id: sid } });
    console.warn(`[oidc] ${username} không có vai trò owner/viewer, từ chối vào`);
    return back("vaitro");
  }

  await startSession({ role, sid, user: username });
  return NextResponse.redirect(new URL("/", process.env.APP_URL ?? "http://localhost:3000"));
}
