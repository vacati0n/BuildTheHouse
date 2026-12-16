"use server";

import { z } from "zod";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { nfc, nfcOrNull } from "@/lib/text";
import { loadSnapshot } from "@/lib/data";
import { buildIndex } from "@/lib/finance/index-snapshot";
import { suggestPlanLines } from "@/lib/finance/plan";
import { ownerAction, revalidateAll, type ActionResult } from "./shared";

const Money = z.union([z.string(), z.number()]).transform((v) => {
  const n = typeof v === "number" ? v : Number(String(v).replace(/[^\d-]/g, ""));
  if (!Number.isFinite(n)) throw new Error("Số tiền không hợp lệ");
  return BigInt(Math.round(n));
});

const Phase = z.enum(["NOW", "INSTALL", "MOVE_IN"]);
const Status = z.enum(["TODO", "DONE", "DEFERRED"]);

const PlanLineInput = z.object({
  id: z.string().optional(),
  phase: Phase,
  itemId: z.string().nullable().optional(),
  name: z.string().min(1, "Nhập tên món").transform(nfc),
  groupLabel: z.string().nullable().optional().transform(nfcOrNull),
  qty: z.coerce.number().int().min(1, "Số lượng phải từ 1").default(1),
  unit: z.string().min(1).default("gói").transform(nfc),
  priceMid: Money,
  priceSaving: Money,
  deferrable: z.boolean().default(false),
  status: Status.default("TODO"),
  note: z.string().nullable().optional().transform(nfcOrNull),
});

export type PlanLineInputShape = z.input<typeof PlanLineInput>;

/** Thêm mới hoặc sửa một dòng kế hoạch mua (mục 6.6). */
export async function upsertPlanLine(
  raw: PlanLineInputShape,
): Promise<ActionResult<{ id: string }>> {
  return ownerAction(async () => {
    const d = PlanLineInput.parse(raw);
    if (d.priceSaving > d.priceMid)
      throw new Error("Giá tiết kiệm không được cao hơn giá tầm trung");

    const data = {
      phase: d.phase,
      itemId: d.itemId || null,
      name: d.name,
      groupLabel: d.groupLabel ?? null,
      qty: d.qty,
      unit: d.unit,
      priceMid: d.priceMid,
      priceSaving: d.priceSaving,
      deferrable: d.deferrable,
      status: d.status,
      note: d.note ?? null,
    };

    if (d.id) {
      const before = await prisma.planLine.findUnique({ where: { id: d.id } });
      if (!before) throw new Error("Không tìm thấy dòng kế hoạch");
      const after = await prisma.planLine.update({ where: { id: d.id }, data });
      await writeAudit({
        entity: "PlanLine",
        entityId: d.id,
        action: "UPDATE",
        summary: `Sửa dòng kế hoạch "${d.name}"`,
        before,
        after,
      });
      revalidateAll();
      return { ok: true, data: { id: d.id } };
    }

    const last = await prisma.planLine.findFirst({
      where: { phase: d.phase },
      orderBy: { sortOrder: "desc" },
      select: { sortOrder: true },
    });
    const created = await prisma.planLine.create({
      data: { ...data, sortOrder: (last?.sortOrder ?? 0) + 10 },
    });
    await writeAudit({
      entity: "PlanLine",
      entityId: created.id,
      action: "CREATE",
      summary: `Thêm dòng kế hoạch "${d.name}"`,
      after: created,
    });
    revalidateAll();
    return { ok: true, data: { id: created.id } };
  });
}

/** Xoá hẳn một dòng kế hoạch. Dòng đã gắn khoản chi thì không cho xoá. */
export async function deletePlanLine(id: string): Promise<ActionResult> {
  return ownerAction(async () => {
    const line = await prisma.planLine.findUnique({
      where: { id },
      include: { expenses: { where: { deletedAt: null }, select: { id: true } } },
    });
    if (!line) throw new Error("Không tìm thấy dòng kế hoạch");
    if (line.expenses.length > 0)
      throw new Error(
        `Dòng này đang gắn ${line.expenses.length} khoản chi. Gỡ liên kết trước khi xoá.`,
      );

    // Khoản chi đã xoá mềm vẫn giữ `planLineId`, và khoá ngoại ghép dùng
    // `NoAction` chứ không `SetNull` nữa — không gỡ liên kết trước thì database
    // chặn, và người dùng nhận một dòng lỗi khoá ngoại khó hiểu. Gỡ ở đây cho
    // đúng hành vi cũ: dòng kế hoạch biến mất, khoản chi ở lại, mất liên kết.
    await prisma.$transaction(async (tx) => {
      await tx.expense.updateMany({ where: { planLineId: id }, data: { planLineId: null } });
      await tx.planLine.delete({ where: { id } });
    });
    await writeAudit({
      entity: "PlanLine",
      entityId: id,
      action: "DELETE",
      summary: `Xoá dòng kế hoạch "${line.name}"`,
      before: line,
    });
    revalidateAll();
    return { ok: true };
  });
}

/**
 * Đổi trạng thái: TODO (còn tính vào dự báo) / DONE (đã mua, loại khỏi dự báo) /
 * DEFERRED (hoãn, cũng loại khỏi dự báo). Mục 5.5 chỉ cộng dòng TODO.
 */
export async function setPlanLineStatus(input: {
  id: string;
  status: "TODO" | "DONE" | "DEFERRED";
}): Promise<ActionResult> {
  return ownerAction(async () => {
    const status = Status.parse(input.status);
    const before = await prisma.planLine.findUnique({ where: { id: input.id } });
    if (!before) throw new Error("Không tìm thấy dòng kế hoạch");

    const after = await prisma.planLine.update({ where: { id: input.id }, data: { status } });
    await writeAudit({
      entity: "PlanLine",
      entityId: input.id,
      action: "UPDATE",
      summary: `"${before.name}": ${STATUS_WORD[before.status] ?? before.status} → ${
        STATUS_WORD[status] ?? status
      }`,
      before,
      after,
    });
    revalidateAll();
    return { ok: true };
  });
}

const STATUS_WORD: Record<string, string> = {
  TODO: "chưa mua",
  DONE: "đã mua",
  DEFERRED: "hoãn",
};

/** Kéo thả: chuyển dòng sang đợt khác và/hoặc đổi thứ tự trong đợt. */
export async function movePlanLine(input: {
  id: string;
  phase: "NOW" | "INSTALL" | "MOVE_IN";
  /** Id của dòng mà nó được thả lên TRƯỚC; bỏ trống = thả xuống cuối đợt. */
  beforeId?: string | null;
}): Promise<ActionResult> {
  return ownerAction(async () => {
    const phase = Phase.parse(input.phase);
    const line = await prisma.planLine.findUnique({ where: { id: input.id } });
    if (!line) throw new Error("Không tìm thấy dòng kế hoạch");

    const siblings = (
      await prisma.planLine.findMany({
        where: { phase },
        orderBy: { sortOrder: "asc" },
        select: { id: true },
      })
    ).filter((s) => s.id !== input.id);

    const at = input.beforeId ? siblings.findIndex((s) => s.id === input.beforeId) : -1;
    const ordered = [...siblings];
    ordered.splice(at >= 0 ? at : ordered.length, 0, { id: input.id });

    await prisma.$transaction([
      prisma.planLine.update({ where: { id: input.id }, data: { phase } }),
      ...ordered.map((s, i) =>
        prisma.planLine.update({ where: { id: s.id }, data: { sortOrder: (i + 1) * 10 } }),
      ),
    ]);

    if (line.phase !== phase) {
      await writeAudit({
        entity: "PlanLine",
        entityId: input.id,
        action: "UPDATE",
        summary: `Chuyển "${line.name}" sang đợt ${PHASE_WORD[phase] ?? phase}`,
        before: line,
      });
    }
    revalidateAll();
    return { ok: true };
  });
}

const PHASE_WORD: Record<string, string> = {
  NOW: "Ngay bây giờ",
  INSTALL: "Lắp thiết bị",
  MOVE_IN: "Trước khi dọn vào",
};

/**
 * Mục 5.6 — chống tính trùng.
 * "Đánh dấu đã mua": tạo khoản chi GẮN với dòng kế hoạch rồi chuyển dòng sang
 * DONE, nên số tiền chỉ nằm ở "Đã chi" chứ không còn trong "Kế hoạch mua".
 */
export async function markPlanLinePurchased(input: {
  planLineId: string;
  itemId: string;
  amount: string | number;
  description?: string;
  vendorId?: string | null;
  date?: string | null;
  status?: "PAID" | "UNPAID";
  note?: string | null;
}): Promise<ActionResult<{ expenseId: string }>> {
  return ownerAction(async () => {
    const line = await prisma.planLine.findUnique({ where: { id: input.planLineId } });
    if (!line) throw new Error("Không tìm thấy dòng kế hoạch");
    if (!input.itemId) throw new Error("Chọn hạng mục để ghi khoản chi");
    const amount = Money.parse(input.amount);
    if (amount <= 0n) throw new Error("Số tiền phải lớn hơn 0");

    const expense = await prisma.$transaction(async (tx) => {
      const created = await tx.expense.create({
        data: {
          itemId: input.itemId,
          vendorId: input.vendorId || null,
          planLineId: line.id,
          description: nfc(input.description?.trim() || line.name),
          amount,
          status: input.status ?? "PAID",
          date: input.date ? new Date(input.date) : new Date(),
          note: nfcOrNull(input.note),
        },
      });
      await tx.planLine.update({ where: { id: line.id }, data: { status: "DONE" } });
      return created;
    });

    await writeAudit({
      entity: "Expense",
      entityId: expense.id,
      action: "CREATE",
      summary: `Mua xong "${line.name}" — ${amount.toString()} ₫ (gắn dòng kế hoạch)`,
      after: expense,
    });
    await writeAudit({
      entity: "PlanLine",
      entityId: line.id,
      action: "UPDATE",
      summary: `"${line.name}" đã mua — loại khỏi dự báo kế hoạch`,
      before: line,
    });

    revalidateAll();
    return { ok: true, data: { expenseId: expense.id } };
  });
}

/** Gắn một khoản chi ĐÃ CÓ vào dòng kế hoạch (và đánh dấu dòng đó đã mua). */
export async function linkExpenseToPlanLine(input: {
  expenseId: string;
  planLineId: string;
  markDone?: boolean;
}): Promise<ActionResult> {
  return ownerAction(async () => {
    const [expense, line] = await Promise.all([
      prisma.expense.findUnique({ where: { id: input.expenseId } }),
      prisma.planLine.findUnique({ where: { id: input.planLineId } }),
    ]);
    if (!expense) throw new Error("Không tìm thấy khoản chi");
    if (!line) throw new Error("Không tìm thấy dòng kế hoạch");

    await prisma.$transaction(async (tx) => {
      await tx.expense.update({
        where: { id: expense.id },
        data: { planLineId: line.id },
      });
      if (input.markDone !== false) {
        await tx.planLine.update({ where: { id: line.id }, data: { status: "DONE" } });
      }
    });

    await writeAudit({
      entity: "PlanLine",
      entityId: line.id,
      action: "UPDATE",
      summary: `Gắn khoản chi "${expense.description}" vào "${line.name}"${
        input.markDone === false ? "" : " — loại khỏi dự báo kế hoạch"
      }`,
      before: line,
    });
    revalidateAll();
    return { ok: true };
  });
}

/** Gỡ liên kết — dòng kế hoạch quay lại TODO và được tính vào dự báo trở lại. */
export async function unlinkExpenseFromPlanLine(expenseId: string): Promise<ActionResult> {
  return ownerAction(async () => {
    const expense = await prisma.expense.findUnique({ where: { id: expenseId } });
    if (!expense?.planLineId) throw new Error("Khoản chi này không gắn dòng kế hoạch nào");
    const planLineId = expense.planLineId;

    await prisma.$transaction(async (tx) => {
      await tx.expense.update({ where: { id: expenseId }, data: { planLineId: null } });
      const left = await tx.expense.count({ where: { planLineId, deletedAt: null } });
      if (left === 0) await tx.planLine.update({ where: { id: planLineId }, data: { status: "TODO" } });
    });

    await writeAudit({
      entity: "Expense",
      entityId: expenseId,
      action: "UPDATE",
      summary: `Gỡ liên kết kế hoạch của "${expense.description}"`,
      before: expense,
    });
    revalidateAll();
    return { ok: true };
  });
}

export interface PlanSuggestion {
  expenseId: string;
  expenseDescription: string;
  amount: number | null;
  planLineId: string;
  planLineName: string;
  planLinePhase: string;
  planLineMid: number;
  score: number;
}

/**
 * Mục 5.6 — sau khi nhập khoản chi, gợi ý dòng kế hoạch TODO khớp tên/hạng mục
 * để người dùng xác nhận "đã mua" thay vì để số bị tính hai lần.
 */
export async function suggestPlanForExpenses(
  expenseIds: string[],
): Promise<ActionResult<PlanSuggestion[]>> {
  return ownerAction(async () => {
    if (expenseIds.length === 0) return { ok: true, data: [] };

    const snap = await loadSnapshot();
    const idx = buildIndex(snap);

    const out: PlanSuggestion[] = [];
    const taken = new Set<string>();
    for (const id of expenseIds) {
      const e = idx.expenseById.get(id);
      if (!e || e.planLineId) continue;
      const hits = suggestPlanLines(idx, { description: e.description, itemId: e.itemId }, 1);
      const best = hits[0];
      if (!best || best.score < 2 || taken.has(best.line.id)) continue;
      taken.add(best.line.id);
      out.push({
        expenseId: e.id,
        expenseDescription: e.description,
        amount: e.amount === null ? null : Number(e.amount),
        planLineId: best.line.id,
        planLineName: best.line.name,
        planLinePhase: PHASE_WORD[best.line.phase] ?? best.line.phase,
        planLineMid: Number(BigInt(best.line.qty) * best.line.priceMid),
        score: best.score,
      });
    }
    return { ok: true, data: out };
  });
}
