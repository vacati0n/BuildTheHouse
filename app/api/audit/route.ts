import { NextResponse, type NextRequest } from "next/server";
import { getSession, withCurrentProject } from "@/lib/auth";
import { readAudit } from "@/lib/audit";

export async function GET(req: NextRequest) {
  // Chỉ chủ nhà. Nhật ký thay đổi kể lại giá cũ trước khi đính chính, khoản đã
  // bị xoá, lần chuyển hạng mục — những thứ màn hình chỉ-xem cố ý không hiện.
  // Mã của từng khoản chi thì có sẵn trong payload gửi xuống trình duyệt, nên
  // người cầm link chia sẻ chỉ cần mở DevTools là đọc được hết lịch sử.
  const session = await getSession();
  if (session?.role !== "owner") {
    return NextResponse.json({ error: "Không có quyền" }, { status: 403 });
  }

  const entity = req.nextUrl.searchParams.get("entity");
  const id = req.nextUrl.searchParams.get("id");
  if (!entity || !id) return NextResponse.json({ entries: [] });

  const entries = await withCurrentProject(() => readAudit(entity, id));
  return NextResponse.json({
    entries: entries.map((e) => ({
      id: e.id,
      action: e.action,
      summary: e.summary,
      at: e.at.toISOString(),
    })),
  });
}
