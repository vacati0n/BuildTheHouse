import type { FinIndex } from "./index-snapshot";
import type { FinExpense, FinVendor } from "./types";

/** Mục 6.5 — công nợ nhóm theo nhà cung cấp. */

export interface VendorDebt {
  vendor: FinVendor | null;
  key: string;
  label: string;
  /** Đã lấy hàng (đã trả + còn nợ), chỉ tính khoản có giá. */
  taken: bigint;
  paid: bigint;
  owed: bigint;
  pendingPriceCount: number;
  estimateTotal: bigint;
  estimateLines: FinExpense[];
  unpaidLines: FinExpense[];
  expenses: FinExpense[];
}

const NO_VENDOR = "__none__";

export function vendorDebts(idx: FinIndex): VendorDebt[] {
  const buckets = new Map<string, FinExpense[]>();
  for (const e of idx.snap.expenses) {
    const key = e.vendorId ?? NO_VENDOR;
    const list = buckets.get(key);
    if (list) list.push(e);
    else buckets.set(key, [e]);
  }

  const out: VendorDebt[] = [];
  for (const [key, expenses] of buckets) {
    let taken = 0n;
    let paid = 0n;
    let owed = 0n;
    let pendingPriceCount = 0;
    let estimateTotal = 0n;
    const estimateLines: FinExpense[] = [];
    const unpaidLines: FinExpense[] = [];

    for (const e of expenses) {
      if (e.amount === null) {
        if (e.status === "UNPAID") pendingPriceCount += 1;
        continue;
      }
      taken += e.amount;
      if (e.status === "PAID") paid += e.amount;
      else {
        owed += e.amount;
        unpaidLines.push(e);
      }
      if (e.isEstimate) {
        estimateTotal += e.amount;
        estimateLines.push(e);
      }
    }

    const vendor = key === NO_VENDOR ? null : (idx.vendorById.get(key) ?? null);
    // Chỉ hiện nhà cung cấp còn nợ, có dòng tạm tính hoặc có khoản chưa có giá.
    if (owed === 0n && pendingPriceCount === 0 && estimateTotal === 0n) continue;

    out.push({
      vendor,
      key,
      label: vendor?.name ?? "Chưa gán nhà cung cấp",
      taken,
      paid,
      owed,
      pendingPriceCount,
      estimateTotal,
      estimateLines,
      unpaidLines,
      expenses,
    });
  }

  return out.sort((a, b) => {
    if (a.owed !== b.owed) return b.owed > a.owed ? 1 : -1;
    return a.label.localeCompare(b.label, "vi");
  });
}
