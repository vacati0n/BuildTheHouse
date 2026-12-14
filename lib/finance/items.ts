import type { FinIndex } from "./index-snapshot";
import { totalsOf, type ExpenseTotals } from "./expenses";
import type { FinItem, FinVariation } from "./types";
import { ratio } from "./money";

export type ItemStatus =
  | "NO_BUDGET" // không có dự toán → chỉ hiện "Đã chi X"
  | "NOT_SPENT" // paid = 0
  | "IN_PROGRESS" // 0 < paid < planned
  | "COMPLETE" // paid = planned
  | "OVER"; // paid > planned

export const ITEM_STATUS_LABEL: Record<ItemStatus, string> = {
  NO_BUDGET: "Chưa có dự toán",
  NOT_SPENT: "Chưa chi",
  IN_PROGRESS: "Đang chi",
  COMPLETE: "Đã chi đủ",
  OVER: "Vượt dự toán",
};

export interface ItemStats {
  item: FinItem;
  totals: ExpenseTotals;
  /** Giá trị phát sinh gắn vào mục (final nếu đã quyết toán, nếu chưa thì estimated). */
  variationTotal: bigint | null;
  /** Mục 5.2: item.budget + Σ phát sinh; null nếu cả hai trống. */
  planned: bigint | null;
  /** planned − paid, chỉ khi planned có giá trị. */
  remaining: bigint | null;
  /** remaining dùng để cộng lên nhóm — hợp đồng đã vỡ thì bằng 0 (mục 5.4). */
  committedRemaining: bigint | null;
  pct: number | null;
  status: ItemStatus;
  terminated: boolean;
}

/** Giá trị tính của một phát sinh: quyết toán nếu đã SETTLED, nếu chưa thì ước tính. */
export function variationValue(v: FinVariation): bigint {
  return v.status === "SETTLED" && v.finalAmount !== null ? v.finalAmount : v.estimatedAmount;
}

export function itemStats(idx: FinIndex, item: FinItem): ItemStats {
  const totals = totalsOf(idx.expensesByItem.get(item.id) ?? []);
  const variations = idx.variationsByItem.get(item.id) ?? [];

  let variationTotal: bigint | null = null;
  if (variations.length > 0) {
    variationTotal = 0n;
    for (const v of variations) variationTotal += variationValue(v);
  }

  let planned: bigint | null = null;
  if (item.budget !== null || variationTotal !== null) {
    planned = (item.budget ?? 0n) + (variationTotal ?? 0n);
  }

  const remaining = planned === null ? null : planned - totals.paid;
  const terminated = idx.terminatedItemIds.has(item.id);
  // Mục 5.4: hợp đồng vỡ thì phần còn phải trả = 0, tiền đã trả tính là thất thoát.
  const committedRemaining = remaining === null ? null : terminated ? 0n : remaining;

  let status: ItemStatus;
  if (planned === null) status = "NO_BUDGET";
  else if (totals.paid === 0n) status = "NOT_SPENT";
  else if (totals.paid < planned) status = "IN_PROGRESS";
  else if (totals.paid === planned) status = "COMPLETE";
  else status = "OVER";

  return {
    item,
    totals,
    variationTotal,
    planned,
    remaining,
    committedRemaining,
    pct: planned === null ? null : ratio(totals.paid, planned),
    status,
    terminated,
  };
}

export function allItemStats(idx: FinIndex): ItemStats[] {
  return idx.snap.items.map((i) => itemStats(idx, i));
}
