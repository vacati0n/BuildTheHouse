import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { buildAuthUrl, buildRegisterUrl, newState, newVerifier, oidcEnabled } from "@/lib/oidc";

/**
 * Mở đầu một luồng OIDC: sinh state + PKCE verifier, cất vào cookie, rồi đẩy
 * sang Keycloak.
 *
 * Hai đường vào (đăng nhập và đăng ký) dùng chung đúng một hàm này là cố ý.
 * Chúng khác nhau mỗi cái địa chỉ đích; nếu chép đôi phần đặt cookie thì chỉ
 * cần một bên quên là callback từ chối với `kc=state` — người vừa đăng ký
 * xong bị đá ra mà chẳng hiểu vì sao.
 */
async function startFlow(target: "login" | "register"): Promise<NextResponse> {
  const base = process.env.APP_URL ?? "http://localhost:3000";
  if (!oidcEnabled()) return NextResponse.redirect(new URL("/login", base));

  const state = newState();
  const verifier = newVerifier();
  const store = await cookies();

  // Hai giá trị này chỉ sống tới lúc quay về. HttpOnly để script trên trang
  // không đọc được verifier — đọc được là PKCE mất tác dụng.
  const opts = {
    httpOnly: true as const,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  };
  store.set("qlxn_oidc_state", state, opts);
  store.set("qlxn_oidc_verifier", verifier, opts);

  const url =
    target === "register"
      ? buildRegisterUrl({ state, verifier })
      : buildAuthUrl({ state, verifier });
  return NextResponse.redirect(url);
}

export function startLogin(): Promise<NextResponse> {
  return startFlow("login");
}

export function startRegister(): Promise<NextResponse> {
  return startFlow("register");
}
