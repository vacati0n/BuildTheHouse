import { startRegister } from "@/lib/oidc-start";

/**
 * Bắt đầu tự đăng ký: y hệt đường đăng nhập, chỉ khác là Keycloak mở form
 * đăng ký trước. Vẫn đặt đúng cặp cookie `state` + `verifier`, vì đăng ký
 * xong Keycloak trả người dùng về `/api/auth/callback` của chính luồng này.
 */
export async function GET() {
  return startRegister();
}
