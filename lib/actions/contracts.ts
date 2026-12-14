"use server";

import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireOwner } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { nfc, nfcOrNull } from "@/lib/text";
import { fail, revalidateAll, type ActionResult } from "./shared";

const Money = z.union([z.string(), z.number()]).transform((v) => {
  const n = typeof v === "number" ? v : Number(String(v).replace(/[^\d-]/g, ""));
  if (!Number.isFinite(n)) throw new Error("Số tiền không hợp lệ");
  return BigInt(Math.round(n));
});

const OptionalDate = z
  .string()
  .nullable()
  .optional()
  .transform((v) => (v ? new Date(v) : null));

/**
 * Ghi thanh toán cho một mốc — số tiền mặc định là số kế hoạch (mục 6.4).
 * Có thể phân bổ sang nhiều đích cùng lúc.
 */
const PayMilestoneInput = z.object({
  contractId: z.string().min(1),
  description: z.string().min(1).transform(nfc),
  date: OptionalDate,
  /** Phân bổ: mốc / phát sinh → số tiền. Tổng phải bằng số tiền khoản chi. */
  allocations: z
    .array(
      z.object({
        milestoneId: z.string().nullable().optional(),
        variationId: z.string().nullable().optional(),
        amount: Money,
      }),
    )
    .min(1, "Cần ít nhất một đích phân bổ"),
  /** Tổng khoản chi; nếu lớn hơn tổng phân bổ thì phần dư vẫn được ghi nhận. */
  amount: Money,
  itemId: z.string().min(1, "Chọn hạng mục ghi sổ"),
  note: z.string().nullable().optional().transform(nfcOrNull),
});

export async function payMilestone(
  raw: z.input<typeof PayMilestoneInput>,
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireOwner();
    const data = PayMilestoneInput.parse(raw);

    const contract = await prisma.contract.findUnique({
      where: { id: data.contractId },
      select: { vendorId: true, title: true, status: true },
    });
    if (!contract) throw new Error("Không tìm thấy hợp đồng");
    if (contract.status === "TERMINATED_DEFAULT")
      throw new Error("Hợp đồng đã chấm dứt — không ghi thanh toán mới được.");

    const allocTotal = data.allocations.reduce((a, x) => a + x.amount, 0n);
    if (allocTotal > data.amount)
      throw new Error("Tổng phân bổ lớn hơn số tiền của khoản chi.");

    const single = data.allocations.length === 1 && allocTotal === data.amount;

    const expense = await prisma.expense.create({
      data: {
        itemId: data.itemId,
        vendorId: contract.vendorId,
        description: data.description,
        amount: data.amount,
        date: data.date,
        status: "PAID",
        kind: "NORMAL",
        note: data.note ?? null,
        milestoneId: single ? (data.allocations[0]!.milestoneId ?? null) : null,
        variationId: single ? (data.allocations[0]!.variationId ?? null) : null,
        allocations: single
          ? undefined
          : {
              create: data.allocations.map((a) => ({
                milestoneId: a.milestoneId ?? null,
                variationId: a.variationId ?? null,
                amount: a.amount,
              })),
            },
      },
    });

    await writeAudit({
      entity: "Expense",
      entityId: expense.id,
      action: "CREATE",
      summary: `Ghi thanh toán hợp đồng "${contract.title}"`,
      after: expense,
    });
    revalidateAll();
    return { ok: true, data: { id: expense.id } };
  } catch (e) {
    return fail(e);
  }
}

/** Quyết toán phát sinh: thay số ước tính bằng số chốt. */
export async function settleVariation(
  variationId: string,
  finalAmount: string | number,
): Promise<ActionResult> {
  try {
    await requireOwner();
    const amount = Money.parse(finalAmount);
    const before = await prisma.variation.findUnique({ where: { id: variationId } });
    if (!before) throw new Error("Không tìm thấy phát sinh");
    const after = await prisma.variation.update({
      where: { id: variationId },
      data: { finalAmount: amount, status: "SETTLED" },
    });
    await writeAudit({
      entity: "Variation",
      entityId: variationId,
      action: "UPDATE",
      summary: `Quyết toán "${after.name}": ước tính ${before.estimatedAmount} → chốt ${amount}`,
      before,
      after,
    });
    revalidateAll();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/**
 * Đánh dấu hợp đồng vỡ / thầu bỏ trốn (mục 6.4).
 * Kèm checklist: ngày trình báo, bằng chứng, và tạo mục "làm lại" nếu cần.
 */
const DefaultInput = z.object({
  contractId: z.string().min(1),
  terminatedAt: OptionalDate,
  reportedAt: OptionalDate,
  evidence: z.string().nullable().optional().transform(nfcOrNull),
  note: z.string().nullable().optional().transform(nfcOrNull),
  /** Tạo mục làm lại trong cùng nhóm với mục của hợp đồng. */
  redoItemName: z.string().nullable().optional().transform(nfcOrNull),
  redoBudget: z.union([z.string(), z.number(), z.null()]).optional(),
});

export async function markContractDefaulted(
  raw: z.input<typeof DefaultInput>,
): Promise<ActionResult> {
  try {
    await requireOwner();
    const data = DefaultInput.parse(raw);
    const before = await prisma.contract.findUnique({
      where: { id: data.contractId },
      include: { item: true },
    });
    if (!before) throw new Error("Không tìm thấy hợp đồng");

    const after = await prisma.contract.update({
      where: { id: data.contractId },
      data: {
        status: "TERMINATED_DEFAULT",
        terminatedAt: data.terminatedAt ?? new Date(),
        reportedAt: data.reportedAt,
        evidence: data.evidence ?? null,
        note: data.note ?? before.note,
      },
    });
    await prisma.vendor.update({
      where: { id: before.vendorId },
      data: { status: "DEFAULTED" },
    });

    if (data.redoItemName && before.item) {
      const last = await prisma.item.findFirst({
        orderBy: { sortOrder: "desc" },
        select: { sortOrder: true },
      });
      const siblings = await prisma.item.count({ where: { groupId: before.item.groupId } });
      const groupCode = before.item.code.split(".")[0] ?? "9";
      const budget =
        data.redoBudget === null || data.redoBudget === undefined || data.redoBudget === ""
          ? null
          : Money.parse(data.redoBudget);
      const redo = await prisma.item.create({
        data: {
          groupId: before.item.groupId,
          code: `${groupCode}.${siblings + 1}`,
          name: data.redoItemName,
          budget,
          note: `Làm lại phần của hợp đồng vỡ: ${before.title}`,
          sortOrder: (last?.sortOrder ?? 0) + 1,
        },
      });
      await writeAudit({
        entity: "Item",
        entityId: redo.id,
        action: "CREATE",
        summary: `Tạo mục làm lại cho hợp đồng vỡ "${before.title}"`,
        after: redo,
      });
    }

    await writeAudit({
      entity: "Contract",
      entityId: data.contractId,
      action: "UPDATE",
      summary: `Đánh dấu vỡ hợp đồng / thầu bỏ trốn: "${before.title}"`,
      before,
      after,
    });
    revalidateAll();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Ghi nhận thu hồi từ hợp đồng vỡ — lưu số âm để giảm Đã chi và Thất thoát. */
export async function recordRecovery(
  contractId: string,
  amount: string | number,
  description: string,
): Promise<ActionResult> {
  try {
    await requireOwner();
    const value = Money.parse(amount);
    if (value <= 0n) throw new Error("Số tiền thu hồi phải lớn hơn 0");

    const contract = await prisma.contract.findUnique({
      where: { id: contractId },
      select: { itemId: true, vendorId: true, title: true },
    });
    if (!contract?.itemId)
      throw new Error("Hợp đồng chưa gắn hạng mục nên không ghi thu hồi được.");

    const expense = await prisma.expense.create({
      data: {
        itemId: contract.itemId,
        vendorId: contract.vendorId,
        description: nfc(description || `Thu hồi từ ${contract.title}`),
        amount: -value,
        status: "PAID",
        kind: "RECOVERY",
        date: new Date(),
      },
    });
    await writeAudit({
      entity: "Expense",
      entityId: expense.id,
      action: "CREATE",
      summary: `Thu hồi ${value} từ hợp đồng vỡ "${contract.title}"`,
      after: expense,
    });
    revalidateAll();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Ghi ngày bàn giao để tính hạn bảo hành (bàn giao + 12 tháng). */
export async function setHandoverDate(contractId: string, date: string | null): Promise<ActionResult> {
  try {
    await requireOwner();
    const after = await prisma.contract.update({
      where: { id: contractId },
      data: { handoverAt: date ? new Date(date) : null },
    });
    await writeAudit({
      entity: "Contract",
      entityId: contractId,
      action: "UPDATE",
      summary: date ? `Ghi ngày bàn giao ${date}` : "Xoá ngày bàn giao",
      after,
    });
    revalidateAll();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
