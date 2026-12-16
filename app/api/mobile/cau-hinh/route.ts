import { NextResponse } from "next/server";
import { corsHeaders, preflight } from "@/lib/mobile-cors";
import { keycloakConfig } from "@/lib/oidc";

/**
 * App điện thoại hỏi máy chủ xem phải đăng nhập ở đâu.
 *
 * Nếu không có route này thì `issuer` và `clientId` phải ghi cứng trong bản
 * build của app — mà app điện thoại thì không sửa được từ xa như sửa `.env`
 * trên máy chủ. Đổi tên realm hay dời Keycloak sang máy khác sẽ thành "phải
 * build lại rồi cài lại app". Hỏi máy chủ thì chỉ cần người dùng nhập đúng
 * địa chỉ máy chủ một lần.
 *
 * Hai giá trị này không phải bí mật: chúng nằm sẵn trong URL đăng nhập mà ai
 * mở app web cũng thấy. `xaynha-web` là public client, cố ý không có secret.
 */

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return preflight(req);
}

export async function GET(req: Request) {
  const cfg = keycloakConfig();
  return NextResponse.json(
    {
      ten: "Quản lý chi phí xây nhà",
      // Phiên bản của *giao kèo* giữa máy chủ và app điện thoại, không phải
      // phiên bản app. Đổi hình dạng JSON của /api/mobile/* thì tăng số này
      // để app cũ biết mình đã lạc hậu thay vì hiện số sai.
      giaoKeo: 1,
      keycloak: cfg ? { issuer: cfg.issuer, clientId: cfg.clientId } : null,
      // `false` nghĩa là máy chủ đang chạy chế độ `OWNER_PASSWORD`. App điện
      // thoại không có đường đăng nhập bằng mật khẩu đó, nên nó phải nói cho
      // người dùng biết ngay ở màn hình đầu chứ không để họ bấm rồi mới hỏng.
      dangNhapKeycloak: cfg !== null,
    },
    { headers: corsHeaders(req) },
  );
}
