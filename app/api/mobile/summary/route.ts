import { NextResponse } from "next/server";
import { callerFromRequest } from "@/lib/mobile-auth";
import { loadSummary } from "@/lib/data";
import { toMobileSummary } from "@/lib/mobile-dto";
import { corsHeaders, preflight } from "@/lib/mobile-cors";
import { oidcEnabled } from "@/lib/oidc";

/**
 * Số liệu Tổng quan cho app điện thoại.
 *
 * Vì sao app điện thoại không tự tính: README đặt ra một quy tắc —
 * "mọi con số hiển thị đều đi ra từ `lib/finance/`". Chép công thức sang
 * React Native là tạo ra bản thứ hai của quy tắc tính tiền, và bản thứ hai
 * thì sẽ lệch bản thứ nhất, chỉ là chưa biết lệch lúc nào. Nên điện thoại
 * nhận số đã tính xong, và 188 bài kiểm thử đang canh `lib/finance/` cũng
 * canh luôn cho màn hình điện thoại.
 *
 * Route này KHÔNG đọc cookie. Nó chỉ nhận `Authorization: Bearer` — xem
 * `lib/mobile-auth.ts` để biết vì sao đường này phải kiểm chữ ký còn đường
 * web thì không. Phần ánh xạ sang JSON nằm ở `lib/mobile-dto.ts` để kiểm
 * được bằng unit test.
 */

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return preflight(req);
}

export async function GET(req: Request) {
  const cors = corsHeaders(req);
  // Chế độ mật khẩu không có Keycloak thì cũng không có token để kiểm. Nói
  // thẳng là máy chủ đang ở chế độ khác, đừng để app điện thoại hiểu nhầm
  // thành "token của tôi sai" rồi bắt người ta đăng nhập lại vô ích.
  if (!oidcEnabled()) {
    return NextResponse.json(
      { loi: "Máy chủ đang chạy chế độ mật khẩu, chưa bật Keycloak" },
      { status: 503, headers: cors },
    );
  }

  const caller = await callerFromRequest(req);
  if (!caller) {
    return NextResponse.json(
      { loi: "Token không hợp lệ hoặc đã hết hạn" },
      { status: 401, headers: cors },
    );
  }

  return NextResponse.json(toMobileSummary(await loadSummary(), caller), { headers: cors });
}
