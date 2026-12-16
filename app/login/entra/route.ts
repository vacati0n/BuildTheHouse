import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { appUrl, buildEntraAuthUrl, entraEnabled, newState, newVerifier } from "@/lib/entra";

/**
 * BẢN MẪU — mở đầu luồng đăng nhập Entra External ID.
 *
 * Đường dẫn `/login/entra` cố tình khác `/login/keycloak`, và cặp cookie dưới
 * đây cố tình khác `qlxn_oidc_*`. Hai luồng phải chạy song song được trên cùng
 * một máy, cùng một trình duyệt, để so sánh — dùng chung cookie thì bắt đầu
 * luồng này sẽ lặng lẽ đạp lên state của luồng kia, và cái bị đạp sẽ hỏng ở
 * bước callback với lý do trông như CSRF.
 *
 * Không có đường đăng ký riêng, khác Keycloak: Entra External ID để nút "Tạo
 * tài khoản" ngay trên trang đăng nhập do Microsoft dựng, trong user flow
 * "Sign up and sign in". Xem ghi chú 3 ở đầu `lib/entra.ts`.
 */
export async function GET() {
  const base = appUrl();
  if (!entraEnabled()) {
    return NextResponse.redirect(new URL("/login?entra=off", base));
  }

  const state = newState();
  const verifier = newVerifier();
  const store = await cookies();

  const opts = {
    httpOnly: true as const,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  };
  store.set("qlxn_entra_state", state, opts);
  store.set("qlxn_entra_verifier", verifier, opts);

  return NextResponse.redirect(buildEntraAuthUrl({ state, verifier }));
}
