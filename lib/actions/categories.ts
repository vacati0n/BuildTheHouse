"use server";

import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireOwner } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { nfc, nfcOrNull } from "@/lib/text";
import { fail, revalidateAll, type ActionResult } from "./shared";

const Money = z
  .union([z.string(), z.number(), z.null()])
  .transform((v) => {
    if (v === null || v === "" || v === undefined) return null;
    const n = typeof v === "number" ? v : Number(String(v).replace(/[^\d-]/g, ""));
    return Number.isFinite(n) && n !== 0 ? BigInt(Math.round(n)) : n === 0 ? 0n : null;
  });

export async function setGroupBudget(groupId: string, budget: string | number | null): Promise<ActionResult> {
  try {
    await requireOwner();
    const value = Money.parse(budget);
    const before = await prisma.categoryGroup.findUnique({ where: { id: groupId } });
    const after = await prisma.categoryGroup.update({ where: { id: groupId }, data: { budget: value } });
    await writeAudit({
      entity: "CategoryGroup",
      entityId: groupId,
      action: "UPDATE",
      summary: `Đặt dự toán nhóm ${after.code}`,
      before,
      after,
    });
    revalidateAll();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

const ItemInput = z.object({
  id: z.string().optional(),
  groupId: z.string().min(1),
  code: z.string().min(1, "Nhập mã mục").transform(nfc),
  name: z.string().min(1, "Nhập tên mục").transform(nfc),
  budget: Money,
  note: z.string().nullable().optional().transform(nfcOrNull),
});

export async function upsertItem(raw: z.input<typeof ItemInput>): Promise<ActionResult> {
  try {
    await requireOwner();
    const data = ItemInput.parse(raw);
    if (data.id) {
      const before = await prisma.item.findUnique({ where: { id: data.id } });
      const after = await prisma.item.update({
        where: { id: data.id },
        data: { code: data.code, name: data.name, budget: data.budget, note: data.note ?? null, groupId: data.groupId },
      });
      await writeAudit({
        entity: "Item",
        entityId: data.id,
        action: "UPDATE",
        summary: `Sửa mục ${after.code} ${after.name}`,
        before,
        after,
      });
    } else {
      const last = await prisma.item.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
      const created = await prisma.item.create({
        data: {
          groupId: data.groupId,
          code: data.code,
          name: data.name,
          budget: data.budget,
          note: data.note ?? null,
          sortOrder: (last?.sortOrder ?? 0) + 1,
        },
      });
      await writeAudit({
        entity: "Item",
        entityId: created.id,
        action: "CREATE",
        summary: `Thêm mục ${created.code} ${created.name}`,
        after: created,
      });
    }
    revalidateAll();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function setItemArchived(itemId: string, archived: boolean): Promise<ActionResult> {
  try {
    await requireOwner();
    const after = await prisma.item.update({ where: { id: itemId }, data: { archived } });
    await writeAudit({
      entity: "Item",
      entityId: itemId,
      action: "UPDATE",
      summary: archived ? `Lưu trữ mục ${after.code}` : `Bỏ lưu trữ mục ${after.code}`,
      after,
    });
    revalidateAll();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
