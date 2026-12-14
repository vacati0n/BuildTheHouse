import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { backupToJson, exportBackup } from "@/lib/backup";

export const dynamic = "force-dynamic";

/** Tải bản sao lưu JSON đầy đủ. Chỉ chủ nhà — file này chứa toàn bộ dữ liệu. */
export async function GET() {
  const session = await getSession();
  if (session?.role !== "owner")
    return NextResponse.json(
      { error: "Chỉ chủ nhà tải được bản sao lưu" },
      { status: 403 },
    );

  const backup = await exportBackup();
  const stamp = backup.exportedAt.slice(0, 10);

  return new NextResponse(backupToJson(backup), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="sao-luu-${stamp}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
