import { NextResponse, type NextRequest } from "next/server";
import { prisma, unscopedPrisma, withProject } from "@/lib/db";
import { startSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * Mở link chia sẻ: xác thực token rồi bắt đầu phiên "chỉ xem".
 *
 * Đây là Route Handler chứ không phải page: Next.js chỉ cho đặt cookie trong
 * Route Handler hoặc Server Action, nên nếu viết thành page thì lúc chạy sẽ
 * lỗi "Cookies can only be modified in a Server Action or Route Handler".
 */
export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ token: string }> },
): Promise<NextResponse> {
  const { token } = await ctx.params;
  // Tra token LÀ cách tìm ra dự án, nên lời gọi này cố ý không lọc theo dự án.
  // Đây là một trong đúng hai chỗ như thế trong cả cây mã; chỗ kia ở lib/auth.ts.
  const link = await unscopedPrisma.shareLink.findUnique({ where: { token } });

  if (!link || link.revokedAt) {
    return new NextResponse(EXPIRED_HTML, {
      status: 404,
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  // Từ đây đã biết dự án, nên mọi thứ còn lại chạy trong ngữ cảnh của nó.
  await withProject(link.projectId, () =>
    prisma.shareLink.update({ where: { id: link.id }, data: { lastSeen: new Date() } }),
  );
  await startSession({ role: "viewer", token });

  return NextResponse.redirect(new URL("/", req.nextUrl.origin));
}

const EXPIRED_HTML = `<!doctype html>
<html lang="vi"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Link không còn hiệu lực</title>
<style>
body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:24px;
background:#FAFAF8;color:#1C1B19;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
.box{max-width:400px;text-align:center;background:#fff;border:1px solid #E8E6E1;
border-radius:14px;padding:32px 24px}
h1{font-size:18px;margin:0 0 8px}p{margin:0;color:#7A766F;font-size:14px}
@media (prefers-color-scheme:dark){body{background:#121211;color:#F2F1EE}
.box{background:#1A1A18;border-color:#2A2926}p{color:#9C988F}}
</style></head>
<body><div class="box">
<h1>Link không còn hiệu lực</h1>
<p>Link chia sẻ này đã bị thu hồi hoặc không tồn tại. Hãy xin chủ nhà link mới.</p>
</div></body></html>`;
