import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { loadRefData } from "@/lib/dto";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  return NextResponse.json(await loadRefData());
}
