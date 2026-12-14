import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { loadSnapshot } from "@/lib/data";
import { buildWorkbook } from "@/lib/excel/export";

export const dynamic = "force-dynamic";

/** Tải file Excel 4 tab (mục 6.7). Người xem qua link chia sẻ cũng tải được. */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });

  const snap = await loadSnapshot();
  const buffer = await buildWorkbook(snap);
  const stamp = new Date().toISOString().slice(0, 10);

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="quan-ly-chi-phi-${stamp}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
