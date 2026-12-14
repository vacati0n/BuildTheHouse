"use server";

import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireOwner } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { nfc } from "@/lib/text";
import { fail, revalidateAll, type ActionResult } from "./shared";

const Money = z.union([z.string(), z.number()]).transform((v) => {
  const n = typeof v === "number" ? v : Number(String(v).replace(/[^\d-]/g, ""));
  if (!Number.isFinite(n)) throw new Error("Số tiền không hợp lệ");
  return BigInt(Math.round(n));
});

/**
 * Chốt sổ một nhà cung cấp (mục 6.5).
 * Nhập TỔNG THẬT đã lấy hàng → hệ thống THAY dòng tạm tính bằng phần chênh lệch,
 * không cộng thêm (mục 5.6 — chống tính trùng).
 */
export async function closeVendorBook(input: {
  vendorId: string;
  realTotal: string | number;
  itemId?: string | null;
}): Promise<ActionResult<{ owed: string; replaced: number }>> {
  try {
    await requireOwner();
    const realTotal = Money.parse(input.realTotal);

    const vendor = await prisma.vendor.findUnique({ where: { id: input.vendorId } });
    if (!vendor) throw new Error("Không tìm thấy nhà cung cấp");

    const expenses = await prisma.expense.findMany({
      where: { vendorId: input.vendorId, deletedAt: null },
    });

    const paid = expenses
      .filter((e) => e.status === "PAID" && e.amount !== null)
      .reduce((a, e) => a + e.amount!, 0n);

    // Các dòng tạm tính và dòng chưa có giá sẽ được thay bằng một dòng chốt.
    const toReplace = expenses.filter(
      (e) => e.status === "UNPAID" && (e.isEstimate || e.amount === null),
    );
    const firmUnpaid = expenses
      .filter((e) => e.status === "UNPAID" && !e.isEstimate && e.amount !== null)
      .reduce((a, e) => a + e.amount!, 0n);

    const balance = realTotal - paid - firmUnpaid;
    if (balance < 0n)
      throw new Error(
        `Tổng chốt ${realTotal} nhỏ hơn số đã trả và đã chốt (${paid + firmUnpaid}). Kiểm tra lại số.`,
      );

    const itemId =
      input.itemId ??
      toReplace[0]?.itemId ??
      expenses[0]?.itemId ??
      null;
    if (!itemId) throw new Error("Chưa biết ghi vào hạng mục nào");

    await prisma.$transaction(async (tx) => {
      for (const e of toReplace) {
        await tx.expense.update({ where: { id: e.id }, data: { deletedAt: new Date() } });
      }
      if (balance > 0n) {
        await tx.expense.create({
          data: {
            itemId,
            vendorId: input.vendorId,
            description: nfc(`Chốt sổ ${vendor.name}`),
            amount: balance,
            status: "UNPAID",
            isEstimate: false,
            date: new Date(),
            note: nfc(
              `Chốt tổng ${realTotal.toString()} ₫. Thay cho ${toReplace.length} dòng tạm tính/chưa có giá.`,
            ),
          },
        });
      }
    });

    for (const e of toReplace) {
      await writeAudit({
        entity: "Expense",
        entityId: e.id,
        action: "DELETE",
        summary: `Chốt sổ ${vendor.name}: thay dòng tạm tính "${e.description}"`,
        before: e,
      });
    }
    await writeAudit({
      entity: "Vendor",
      entityId: input.vendorId,
      action: "UPDATE",
      summary: `Chốt sổ: tổng thật ${realTotal.toString()} ₫, còn nợ ${(realTotal - paid).toString()} ₫`,
    });

    revalidateAll();
    return { ok: true, data: { owed: (realTotal - paid).toString(), replaced: toReplace.length } };
  } catch (e) {
    return fail(e);
  }
}

/** Thanh toán một phần hoặc toàn bộ công nợ của nhà cung cấp. */
export async function payVendorDebt(input: {
  vendorId: string;
  amount: string | number;
  /** Nếu trả hết một khoản cụ thể thì chuyển khoản đó sang PAID. */
  expenseId?: string | null;
  description?: string;
}): Promise<ActionResult> {
  try {
    await requireOwner();
    const amount = Money.parse(input.amount);
    if (amount <= 0n) throw new Error("Số tiền phải lớn hơn 0");

    const vendor = await prisma.vendor.findUnique({ where: { id: input.vendorId } });
    if (!vendor) throw new Error("Không tìm thấy nhà cung cấp");

    if (input.expenseId) {
      const e = await prisma.expense.findUnique({ where: { id: input.expenseId } });
      if (!e) throw new Error("Không tìm thấy khoản nợ");
      if (e.amount !== null && amount >= e.amount) {
        // Trả đủ khoản này.
        const after = await prisma.expense.update({
          where: { id: e.id },
          data: { status: "PAID", date: e.date ?? new Date() },
        });
        await writeAudit({
          entity: "Expense",
          entityId: e.id,
          action: "UPDATE",
          summary: `Thanh toán "${e.description}"`,
          before: e,
          after,
        });
        revalidateAll();
        return { ok: true };
      }
      // Trả một phần: giảm khoản nợ, ghi khoản đã trả riêng.
      await prisma.$transaction([
        prisma.expense.update({
          where: { id: e.id },
          data: { amount: (e.amount ?? 0n) - amount },
        }),
        prisma.expense.create({
          data: {
            itemId: e.itemId,
            vendorId: input.vendorId,
            description: nfc(input.description || `Trả một phần: ${e.description}`),
            amount,
            status: "PAID",
            date: new Date(),
          },
        }),
      ]);
      await writeAudit({
        entity: "Expense",
        entityId: e.id,
        action: "UPDATE",
        summary: `Trả một phần ${amount.toString()} ₫`,
        before: e,
      });
      revalidateAll();
      return { ok: true };
    }

    // Không chọn khoản cụ thể: trả dần từ khoản nợ cũ nhất.
    const debts = await prisma.expense.findMany({
      where: { vendorId: input.vendorId, status: "UNPAID", deletedAt: null, NOT: { amount: null } },
      orderBy: { createdAt: "asc" },
    });
    let left = amount;
    for (const d of debts) {
      if (left <= 0n) break;
      const owed = d.amount ?? 0n;
      if (owed <= left) {
        await prisma.expense.update({
          where: { id: d.id },
          data: { status: "PAID", date: d.date ?? new Date() },
        });
        left -= owed;
      } else {
        await prisma.$transaction([
          prisma.expense.update({ where: { id: d.id }, data: { amount: owed - left } }),
          prisma.expense.create({
            data: {
              itemId: d.itemId,
              vendorId: input.vendorId,
              description: nfc(`Trả một phần: ${d.description}`),
              amount: left,
              status: "PAID",
              date: new Date(),
            },
          }),
        ]);
        left = 0n;
      }
    }
    await writeAudit({
      entity: "Vendor",
      entityId: input.vendorId,
      action: "UPDATE",
      summary: `Thanh toán ${amount.toString()} ₫ cho ${vendor.name}`,
    });
    revalidateAll();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
