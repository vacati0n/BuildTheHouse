import "server-only";

/**
 * CORS cho `/api/mobile/*`, **chỉ khi chạy máy lập trình**.
 *
 * App điện thoại thật không cần dòng nào ở đây: `fetch` của React Native gọi
 * thẳng qua mạng, không có khái niệm origin nên không có preflight. CORS chỉ
 * cần cho đúng một trường hợp — chạy thử bằng `npx expo start --web`, lúc đó
 * app nằm ở `localhost:3102` còn máy chủ ở `localhost:3001`, hai origin khác
 * nhau và trình duyệt chặn.
 *
 * Vì sao chặn ở production thay vì để mở cho tiện: `/api/mobile/*` đọc token
 * từ header `Authorization` chứ không từ cookie, nên mở CORS không tạo ra lỗ
 * CSRF. Nhưng nó mở đường cho một trang web bất kỳ đọc sổ chi nếu người dùng
 * lỡ dán token vào đó, và quan trọng hơn: không ai cần nó. Một quyền không ai
 * dùng mà vẫn bật là một quyền chờ ngày bị dùng sai.
 *
 * Chỉ cho `localhost`/`127.0.0.1` ở cổng bất kỳ — đủ cho Metro đổi cổng,
 * không đủ cho một trang trên Internet.
 */

const CHO_PHEP = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

export function corsHeaders(req: Request): Record<string, string> {
  if (process.env.NODE_ENV === "production") return {};
  const origin = req.headers.get("origin");
  if (!origin || !CHO_PHEP.test(origin)) return {};
  return {
    // Trả đúng origin đã hỏi chứ không trả "*": nếu sau này có ai thêm
    // `credentials: "include"` thì "*" sẽ bị trình duyệt từ chối, và lỗi đó
    // rất khó đoán ra nguyên nhân.
    "Access-Control-Allow-Origin": origin,
    Vary: "Origin",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "600",
  };
}

/** Trả lời preflight. POST kèm `Authorization` luôn sinh ra một lượt OPTIONS. */
export function preflight(req: Request): Response {
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}
