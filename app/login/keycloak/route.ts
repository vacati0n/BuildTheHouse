import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { buildAuthUrl, newState, newVerifier, oidcEnabled } from "@/lib/oidc";

/** Bắt đầu đăng nhập: sinh state + PKCE verifier rồi đẩy sang Keycloak. */
export async function GET() {
  if (!oidcEnabled()) {
    return NextResponse.redirect(new URL("/login", process.env.APP_URL ?? "http://localhost:3000"));
  }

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

  return NextResponse.redirect(buildAuthUrl({ state, verifier }));
}
