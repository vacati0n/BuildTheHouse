import type { FinIndex } from "./index-snapshot";
import { addTotals, EMPTY_TOTALS, type ExpenseTotals } from "./expenses";
import { itemStats, variationValue, type ItemStats } from "./items";
import { clampPositive, ratio } from "./money";
import type { FinGroup } from "./types";

export type GroupStatus = "NOT_SPENT" | "WITHIN" | "NEAR_LIMIT" | "OVER" | "NO_BUDGET";

export const GROUP_STATUS_LABEL: Record<GroupStatus, string> = {
  NOT_SPENT: "Chưa chi",
  WITHIN: "Trong dự toán",
  NEAR_LIMIT: "Sắp hết",
  OVER: "Vượt dự toán",
  NO_BUDGET: "Chưa có dự toán",
};

export interface GroupStats {
  group: FinGroup;
  items: ItemStats[];
  totals: ExpenseTotals;
  /** Mục 5.3 */
  planned: bigint | null;
  remaining: bigint | null;
  /** Phần cộng vào "Còn phải trả theo HĐ / dự toán" — đã kẹp ≥ 0. */
  committedRemaining: bigint;
  variationTotal: bigint;
  pct: number | null;
  status: GroupStatus;
  /** true khi dự toán đặt ở cả cấp nhóm lẫn cấp mục (cảnh báo trùng). */
  budgetConflict: boolean;
}

export function groupStats(idx: FinIndex, group: FinGroup): GroupStats {
  const items = (idx.itemsByGroup.get(group.id) ?? []).map((i) => itemStats(idx, i));

  let totals = EMPTY_TOTALS;
  for (const s of items) totals = addTotals(totals, s.totals);

  let variationTotal = 0n;
  for (const s of items) variationTotal += s.variationTotal ?? 0n;
  // Phát sinh gắn thẳng vào hợp đồng cấp nhóm (không gắn mục nào).
  for (const c of idx.contractsByGroup.get(group.id) ?? []) {
    for (const v of idx.variationsByContract.get(c.id) ?? []) {
      if (!v.itemId) variationTotal += variationValue(v);
    }
  }

  let planned: bigint | null;
  let remaining: bigint | null;
  let committedRemaining: bigint;

  if (group.budget !== null) {
    // Dự toán đặt ở cấp nhóm.
    planned = group.budget + variationTotal;
    remaining = planned - totals.paid;
    committedRemaining = clampPositive(remaining);
  } else {
    // Cộng từ các mục; mục không có dự toán không làm âm số còn lại.
    let sumPlanned = 0n;
    let sumRemaining = 0n;
    let any = false;
    for (const s of items) {
      if (s.planned === null) continue;
      any = true;
      sumPlanned += s.planned;
      sumRemaining += s.committedRemaining ?? 0n;
    }
    planned = any ? sumPlanned : null;
    remaining = any ? sumRemaining : null;
    committedRemaining = clampPositive(remaining ?? 0n);
  }

  // Chỉ cảnh báo khi dự toán các mục VƯỢT dự toán nhóm — khi đó một trong hai số sai.
  // (Nhóm 2: các mục 2.1–2.12 cộng đúng bằng dự toán nhóm → không cảnh báo.)
  let itemBudgetSum = 0n;
  for (const s of items) itemBudgetSum += s.item.budget ?? 0n;
  const budgetConflict = group.budget !== null && itemBudgetSum > group.budget;

  const pct = planned === null ? null : ratio(totals.paid, planned);
  const nearPct = idx.snap.project.nearLimitPct / 100;

  let status: GroupStatus;
  if (planned === null) status = "NO_BUDGET";
  else if (totals.paid === 0n) status = "NOT_SPENT";
  else if (totals.paid > planned) status = "OVER";
  else if (pct !== null && pct >= nearPct) status = "NEAR_LIMIT";
  else status = "WITHIN";

  return {
    group,
    items,
    totals,
    planned,
    remaining,
    committedRemaining,
    variationTotal,
    pct,
    status,
    budgetConflict,
  };
}

export function allGroupStats(idx: FinIndex): GroupStats[] {
  return [...idx.snap.groups]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code, "vi"))
    .map((g) => groupStats(idx, g));
}
