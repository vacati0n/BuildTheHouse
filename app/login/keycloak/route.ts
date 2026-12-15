import { startLogin } from "@/lib/oidc-start";

/** Bắt đầu đăng nhập: sinh state + PKCE verifier rồi đẩy sang Keycloak. */
export async function GET() {
  return startLogin();
}
