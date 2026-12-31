"use server";

import { z } from "zod";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { nfc, nfcOrNull } from "@/lib/text";
import { keyphrases } from "@/lib/keywords";
import { ownerAction, revalidateAll, type ActionResult } from "./shared";
import { lienKetKhiSua, locTheoHangMuc, suyRaLienKet, type TraCuuLienKet } from "./lien-ket-moc";

const AmountSchema = z
  .union([z.string(), z.number(), z.null()])
  .transform((v) => {
    if (v === null || v === "" || v === undefined) return null;
    const n = typeof v === "number" ? v : Number(String(v).replace(/[^\d-]/g, ""));
    return Number.isFinite(n) ? BigInt(Math.round(n)) : null;
  });

const ExpenseInput = z.object({
  id: z.string().optional(),
  itemId: z.string().min(1, "Chọn hạng mục"),
  vendorId: z.string().nullable().optional(),
  description: z.string().min(1, "Nhập diễn giải").transform(nfc),
  amount: AmountSchema,
  date: z
    .string()
    .nullable()
    .optional()
    .transform((v) => (v ? new Date(v) : null)),
  status: z.enum(["PAID", "UNPAID"]).default("PAID"),
  isDeposit: z.boolean().default(false),
  isEstimate: z.boolean().default(false),
  kind: z.enum(["NORMAL", "LOSS", "RECOVERY"]).default("NORMAL"),
  milestoneId: z.string().nullable().optional(),
  variationId: z.string().nullable().optional(),
  planLineId: z.string().nullable().optional(),
  note: z.string().nullable().optional().transform(nfcOrNull),
});

export type ExpenseInputShape = z.input<typeof ExpenseInput>;

/** Khoản chưa có giá luôn là chưa thanh toán; thu hồi luôn mang dấu âm. */
function normalize(data: z.output<typeof ExpenseInput>) {
  let amount = data.amount;
  let status = data.status;
  if (amount === null) status = "UNPAID";
  if (data.kind === "RECOVERY" && amount !== null && amount > 0n) amount = -amount;
  return { ...data, amount, status };
}

async function learnKeywords(description: string, itemId: string): Promise<void> {
  const phrases = keyphrases(description).slice(0, 6);
  for (const keyword of phrases) {
    // `keyword` không còn duy nhất toàn cục — nay là `@@unique([projectId, keyword])`,
    // vì hai gia chủ có quyền học cùng một từ khoá về hai hạng mục khác nhau.
    // Trong một dự án nó vẫn duy nhất, nên findFirst + update theo `id` là
    // tương đương, và không phải viết khoá ghép ra ở đây.
    const existing = await prisma.keywordRule.findFirst({ where: { keyword } });
    if (!existing) {
      await prisma.keywordRule.create({ data: { keyword, itemId, hits: 1 } });
    } else if (existing.itemId === itemId) {
      await prisma.keywordRule.update({
        where: { id: existing.id },
        data: { hits: existing.hits + 1 },
      });
    } else if (existing.hits <= 1) {
      // Từ khoá yếu và người dùng vừa chọn mục khác → học theo lựa chọn mới nhất.
      await prisma.keywordRule.update({ where: { id: existing.id }, data: { itemId, hits: 1 } });
    }
  }
}

/**
 * Tra cứu thật, chạy trên Prisma đã chốt sẵn dự án (`lib/db.ts`), nên không
 * bao giờ nhìn sang dự án của gia chủ khác.
 *
 * Bỏ qua hợp đồng đã vỡ: gắn tiền mới vào mốc của một hợp đồng bỏ trốn sẽ
 * **làm phình số thất thoát**, mà tiền mua gỗ làm lại thì đâu phải tiền trả
 * cho kẻ đã bỏ trốn.
 *
 * `take: 2` là đủ: chỉ cần biết "đúng một" hay "nhiều hơn một".
 */
const TRA_CUU_THAT: TraCuuLienKet = {
  async mocTheoHangMuc(itemId) {
    const rows = await prisma.milestone.findMany({
      where: locTheoHangMuc(itemId),
      select: { id: true },
      take: 2,
    });
    return rows.map((r) => r.id);
  },
  async phatSinhTheoHangMuc(itemId) {
    const rows = await prisma.variation.findMany({
      where: locTheoHangMuc(itemId),
      select: { id: true },
      take: 2,
    });
    return rows.map((r) => r.id);
  },
};

export async function createExpense(raw: ExpenseInputShape): Promise<ActionResult<{ id: string }>> {
  return ownerAction(async () => {
    const data = normalize(ExpenseInput.parse(raw));
    const lienKet = await suyRaLienKet(TRA_CUU_THAT, data);
    const created = await prisma.expense.create({
      data: {
        itemId: data.itemId,
        vendorId: data.vendorId ?? null,
        description: data.description,
        amount: data.amount,
        date: data.date,
        status: data.status,
        isDeposit: data.isDeposit,
        isEstimate: data.isEstimate,
        kind: data.kind,
        milestoneId: lienKet?.milestoneId ?? data.milestoneId ?? null,
        variationId: lienKet?.variationId ?? data.variationId ?? null,
        planLineId: data.planLineId ?? null,
        note: data.note ?? null,
      },
    });
    await writeAudit({
      entity: "Expense",
      entityId: created.id,
      action: "CREATE",
      summary: `Thêm "${data.description}"`,
      after: created,
    });
    await learnKeywords(data.description, data.itemId);
    revalidateAll();
    return { ok: true, data: { id: created.id } };
  });
}

export async function updateExpense(raw: ExpenseInputShape): Promise<ActionResult> {
  return ownerAction(async () => {
    const data = normalize(ExpenseInput.parse(raw));
    if (!data.id) throw new Error("Thiếu id khoản chi");
    const before = await prisma.expense.findUnique({ where: { id: data.id } });
    if (!before) throw new Error("Không tìm thấy khoản chi");

    const after = await prisma.expense.update({
      where: { id: data.id },
      data: {
        itemId: data.itemId,
        vendorId: data.vendorId ?? null,
        description: data.description,
        amount: data.amount,
        date: data.date,
        status: data.status,
        isDeposit: data.isDeposit,
        isEstimate: data.isEstimate,
        kind: data.kind,
        // KHÔNG `?? null` ở ba khoá liên kết: form sửa khoản chi không có ô
        // nào cho chúng, nên `?? null` biến mỗi lần sửa diễn giải thành một
        // lần xoá liên kết mốc. Xem `lien-ket-moc.ts`.
        ...lienKetKhiSua(data),
        note: data.note ?? null,
      },
    });

    await writeAudit({
      entity: "Expense",
      entityId: data.id,
      action: "UPDATE",
      summary: describeChange(before, after),
      before,
      after,
    });
    if (before.itemId !== after.itemId) await learnKeywords(data.description, data.itemId);
    revalidateAll();
    return { ok: true };
  });
}

function describeChange(
  before: { amount: bigint | null; itemId: string; description: string; status: string },
  after: { amount: bigint | null; itemId: string; description: string; status: string },
): string {
  const parts: string[] = [];
  const fmt = (v: bigint | null) =>
    v === null ? "chưa có giá" : new Intl.NumberFormat("vi-VN").format(v) + " ₫";
  if (before.amount !== after.amount) parts.push(`số tiền ${fmt(before.amount)} → ${fmt(after.amount)}`);
  if (before.itemId !== after.itemId) parts.push("đổi hạng mục");
  if (before.description !== after.description) parts.push("sửa diễn giải");
  if (before.status !== after.status) parts.push(`trạng thái ${before.status} → ${after.status}`);
  return parts.length ? parts.join(", ") : "cập nhật";
}

/** Xoá mềm — vẫn xem lại được trong lịch sử. */
export async function deleteExpense(id: string): Promise<ActionResult> {
  return ownerAction(async () => {
    const before = await prisma.expense.findUnique({ where: { id } });
    if (!before) throw new Error("Không tìm thấy khoản chi");
    await prisma.expense.update({ where: { id }, data: { deletedAt: new Date() } });
    await writeAudit({
      entity: "Expense",
      entityId: id,
      action: "DELETE",
      summary: `Xoá "${before.description}"`,
      before,
    });
    revalidateAll();
    return { ok: true };
  });
}

export async function restoreExpense(id: string): Promise<ActionResult> {
  return ownerAction(async () => {
    await prisma.expense.update({ where: { id }, data: { deletedAt: null } });
    await writeAudit({ entity: "Expense", entityId: id, action: "RESTORE", summary: "Khôi phục" });
    revalidateAll();
    return { ok: true };
  });
}

/** Chuyển hạng mục 1 click (mục 6.2). */
export async function moveExpenseToItem(id: string, itemId: string): Promise<ActionResult> {
  return ownerAction(async () => {
    const before = await prisma.expense.findUnique({ where: { id } });
    if (!before) throw new Error("Không tìm thấy khoản chi");
    const [fromItem, toItem] = await Promise.all([
      prisma.item.findUnique({ where: { id: before.itemId }, select: { code: true, name: true } }),
      prisma.item.findUnique({ where: { id: itemId }, select: { code: true, name: true } }),
    ]);
    const after = await prisma.expense.update({ where: { id }, data: { itemId } });
    await writeAudit({
      entity: "Expense",
      entityId: id,
      action: "UPDATE",
      summary: `Chuyển hạng mục ${fromItem?.code ?? "?"} → ${toItem?.code ?? "?"} ${toItem?.name ?? ""}`.trim(),
      before,
      after,
    });
    await learnKeywords(before.description, itemId);
    revalidateAll();
    return { ok: true };
  });
}

/** Lưu cả đợt nhập nhanh trong 1 giao dịch. */
export async function createExpensesBatch(
  rows: ExpenseInputShape[],
): Promise<ActionResult<{ count: number; total: string; ids: string[] }>> {
  return ownerAction(async () => {
    if (rows.length === 0) throw new Error("Chưa có dòng nào để lưu");
    const parsed = rows.map((r) => normalize(ExpenseInput.parse(r)));

    const created = await prisma.$transaction(
      parsed.map((data) =>
        prisma.expense.create({
          data: {
            itemId: data.itemId,
            vendorId: data.vendorId ?? null,
            description: data.description,
            amount: data.amount,
            date: data.date,
            status: data.status,
            isDeposit: data.isDeposit,
            isEstimate: data.isEstimate,
            kind: data.kind,
            planLineId: data.planLineId ?? null,
            note: data.note ?? null,
          },
        }),
      ),
    );

    let total = 0n;
    for (const [i, row] of created.entries()) {
      total += row.amount ?? 0n;
      await writeAudit({
        entity: "Expense",
        entityId: row.id,
        action: "CREATE",
        summary: `Nhập nhanh: "${row.description}"`,
        after: row,
      });
      const data = parsed[i]!;
      await learnKeywords(data.description, data.itemId);
    }

    revalidateAll();
    return {
      ok: true,
      data: { count: created.length, total: total.toString(), ids: created.map((c) => c.id) },
    };
  });
}
