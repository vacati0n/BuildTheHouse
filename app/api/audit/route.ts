import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { readAudit } from "@/lib/audit";

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });

  const entity = req.nextUrl.searchParams.get("entity");
  const id = req.nextUrl.searchParams.get("id");
  if (!entity || !id) return NextResponse.json({ entries: [] });

  const entries = await readAudit(entity, id);
  return NextResponse.json({
    entries: entries.map((e) => ({
      id: e.id,
      action: e.action,
      summary: e.summary,
      at: e.at.toISOString(),
    })),
  });
}
