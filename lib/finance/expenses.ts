import type { FinExpense } from "./types";

/**
 * Mục 5.1 — cấp khoản chi.
 * `amount = null` không bao giờ được cộng vào bất kỳ tổng nào.
 */

export interface ExpenseTotals {
  /** Tiền đã thực sự trả. Gồm LOSS; RECOVERY mang dấu âm nên tự trừ. */
  paid: bigint;
  /** Hàng đã lấy, đã có giá, chưa trả. */
  debt: bigint;
  /** Số khoản UNPAID chưa có giá (amount = null). */
  pendingPriceCount: number;
  /** Phần đã trả nhưng không phải thu hồi — dùng để tính thất thoát. */
  paidExcludingRecovery: bigint;
  /** Tổng tiền đã thu hồi (số dương). */
  recovered: bigint;
}

export const EMPTY_TOTALS: ExpenseTotals = {
  paid: 0n,
  debt: 0n,
  pendingPriceCount: 0,
  paidExcludingRecovery: 0n,
  recovered: 0n,
};

export function totalsOf(expenses: Iterable<FinExpense>): ExpenseTotals {
  let paid = 0n;
  let debt = 0n;
  let pendingPriceCount = 0;
  let paidExcludingRecovery = 0n;
  let recovered = 0n;

  for (const e of expenses) {
    if (e.amount === null) {
      if (e.status === "UNPAID") pendingPriceCount += 1;
      continue;
    }
    if (e.status === "PAID") {
      paid += e.amount;
      if (e.kind === "RECOVERY") recovered += e.amount < 0n ? -e.amount : e.amount;
      else paidExcludingRecovery += e.amount;
    } else {
      debt += e.amount;
    }
  }

  return { paid, debt, pendingPriceCount, paidExcludingRecovery, recovered };
}

export function addTotals(a: ExpenseTotals, b: ExpenseTotals): ExpenseTotals {
  return {
    paid: a.paid + b.paid,
    debt: a.debt + b.debt,
    pendingPriceCount: a.pendingPriceCount + b.pendingPriceCount,
    paidExcludingRecovery: a.paidExcludingRecovery + b.paidExcludingRecovery,
    recovered: a.recovered + b.recovered,
  };
}
