"use server";

import { z } from "zod";
import { prisma } from "@/lib/db";
import { newShareToken, requireOwner } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { nfc } from "@/lib/text";
import { fail, revalidateAll, type ActionResult } from "./shared";

const Money = z.union([z.string(), z.number()]).transform((v) => {
  const n = typeof v === "number" ? v : Number(String(v).replace(/[^\d]/g, ""));
  if (!Number.isFinite(n)) throw new Error("Số tiền không hợp lệ");
  return BigInt(Math.round(n));
});

/** Sửa thông tin dự án: tên, ngân sách, % dự phòng, ngưỡng cảnh báo. */
export async function updateProject(input: {
  name?: string;
  budget?: string | number;
  contingencyPct?: number;
  nearLimitPct?: number;
}): Promise<ActionResult> {
  try {
    await requireOwner();
    const before = await prisma.project.findFirst();
    if (!before) throw new Error("Chưa có dự án");

    const data: {
      name?: string;
      budget?: bigint;
      contingencyPct?: number;
      nearLimitPct?: number;
    } = {};
    if (input.name !== undefined) {
      const name = nfc(input.name.trim());
      if (!name) throw new Error("Tên dự án không được để trống");
      data.name = name;
    }
    if (input.budget !== undefined) {
      const budget = Money.parse(input.budget);
      if (budget <= 0n) throw new Error("Ngân sách phải lớn hơn 0");
      data.budget = budget;
    }
    if (input.contingencyPct !== undefined) {
      const pct = Math.round(input.contingencyPct);
      if (pct < 0 || pct > 100) throw new Error("% dự phòng phải từ 0 đến 100");
      data.contingencyPct = pct;
    }
    if (input.nearLimitPct !== undefined) {
      const pct = Math.round(input.nearLimitPct);
      if (pct < 50 || pct > 100) throw new Error("Ngưỡng cảnh báo phải từ 50 đến 100");
      data.nearLimitPct = pct;
    }

    const after = await prisma.project.update({ where: { id: before.id }, data });
    await writeAudit({
      entity: "Project",
      entityId: before.id,
      action: "UPDATE",
      summary: "Sửa thông tin dự án",
      before,
      after,
    });
    revalidateAll();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Tạo link chia sẻ chỉ xem (mục 6.8). Trả về token để ghép thành URL. */
export async function createShareLink(label?: string): Promise<ActionResult<{ token: string }>> {
  try {
    await requireOwner();
    const token = newShareToken();
    const link = await prisma.shareLink.create({
      data: { token, label: nfc(label?.trim() || "Link chia sẻ") },
    });
    await writeAudit({
      entity: "ShareLink",
      entityId: link.id,
      action: "CREATE",
      summary: `Tạo link chia sẻ "${link.label}"`,
    });
    revalidateAll();
    return { ok: true, data: { token } };
  } catch (e) {
    return fail(e);
  }
}

/** Thu hồi: người đang mở link cũng mất quyền ngay ở request kế tiếp. */
export async function revokeShareLink(id: string): Promise<ActionResult> {
  try {
    await requireOwner();
    const before = await prisma.shareLink.findUnique({ where: { id } });
    if (!before) throw new Error("Không tìm thấy link");
    if (before.revokedAt) return { ok: true };

    await prisma.shareLink.update({ where: { id }, data: { revokedAt: new Date() } });
    await writeAudit({
      entity: "ShareLink",
      entityId: id,
      action: "UPDATE",
      summary: `Thu hồi link chia sẻ "${before.label}"`,
      before,
    });
    revalidateAll();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
