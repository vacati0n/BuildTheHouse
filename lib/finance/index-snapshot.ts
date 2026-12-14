import type {
  FinContract,
  FinExpense,
  FinGroup,
  FinItem,
  FinMilestone,
  FinPlanLine,
  FinVariation,
  FinVendor,
  Snapshot,
} from "./types";

/**
 * Chỉ mục dựng 1 lần cho mỗi Snapshot — mọi hàm tính toán đều O(n).
 * Dashboard với 5.000 khoản chi chỉ duyệt dữ liệu vài lần.
 */
export interface FinIndex {
  snap: Snapshot;
  groupById: Map<string, FinGroup>;
  itemById: Map<string, FinItem>;
  vendorById: Map<string, FinVendor>;
  contractById: Map<string, FinContract>;
  milestoneById: Map<string, FinMilestone>;
  variationById: Map<string, FinVariation>;
  expenseById: Map<string, FinExpense>;
  planLineById: Map<string, FinPlanLine>;
  itemsByGroup: Map<string, FinItem[]>;
  expensesByItem: Map<string, FinExpense[]>;
  expensesByVendor: Map<string, FinExpense[]>;
  milestonesByContract: Map<string, FinMilestone[]>;
  variationsByContract: Map<string, FinVariation[]>;
  variationsByItem: Map<string, FinVariation[]>;
  contractByItem: Map<string, FinContract>;
  contractsByGroup: Map<string, FinContract[]>;
  /** itemId của các mục thuộc hợp đồng đã vỡ (TERMINATED_DEFAULT). */
  terminatedItemIds: Set<string>;
  expensesByPlanLine: Map<string, FinExpense[]>;
  /** Tiền đã trả quy về từng mốc / phát sinh — dựng 1 lần, tránh quét lại toàn bộ sổ chi. */
  paidByMilestone: Map<string, bigint>;
  paidByVariation: Map<string, bigint>;
}

function push<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

export function buildIndex(snap: Snapshot): FinIndex {
  const groupById = new Map(snap.groups.map((g) => [g.id, g]));
  const itemById = new Map(snap.items.map((i) => [i.id, i]));
  const vendorById = new Map(snap.vendors.map((v) => [v.id, v]));
  const contractById = new Map(snap.contracts.map((c) => [c.id, c]));
  const milestoneById = new Map(snap.milestones.map((m) => [m.id, m]));
  const variationById = new Map(snap.variations.map((v) => [v.id, v]));

  const itemsByGroup = new Map<string, FinItem[]>();
  for (const it of snap.items) push(itemsByGroup, it.groupId, it);

  const expensesByItem = new Map<string, FinExpense[]>();
  const expensesByVendor = new Map<string, FinExpense[]>();
  const expensesByPlanLine = new Map<string, FinExpense[]>();
  const expenseById = new Map<string, FinExpense>();
  const planLineById = new Map(snap.planLines.map((l) => [l.id, l]));
  for (const e of snap.expenses) {
    expenseById.set(e.id, e);
    push(expensesByItem, e.itemId, e);
    if (e.vendorId) push(expensesByVendor, e.vendorId, e);
    if (e.planLineId) push(expensesByPlanLine, e.planLineId, e);
  }

  const milestonesByContract = new Map<string, FinMilestone[]>();
  for (const m of snap.milestones) push(milestonesByContract, m.contractId, m);
  for (const list of milestonesByContract.values())
    list.sort((a, b) => a.sortOrder - b.sortOrder);

  const variationsByContract = new Map<string, FinVariation[]>();
  const variationsByItem = new Map<string, FinVariation[]>();
  for (const v of snap.variations) {
    push(variationsByContract, v.contractId, v);
    if (v.itemId) push(variationsByItem, v.itemId, v);
  }

  const contractByItem = new Map<string, FinContract>();
  const contractsByGroup = new Map<string, FinContract[]>();
  const terminatedItemIds = new Set<string>();
  for (const c of snap.contracts) {
    if (c.itemId) contractByItem.set(c.itemId, c);
    if (c.groupId) push(contractsByGroup, c.groupId, c);
    if (c.status === "TERMINATED_DEFAULT" && c.itemId) terminatedItemIds.add(c.itemId);
  }

  // Tiền đã trả quy về mốc / phát sinh (ưu tiên allocation, nếu không có thì milestoneId/variationId).
  const paidByMilestone = new Map<string, bigint>();
  const paidByVariation = new Map<string, bigint>();
  const bump = (map: Map<string, bigint>, key: string, amount: bigint) => {
    map.set(key, (map.get(key) ?? 0n) + amount);
  };
  for (const e of snap.expenses) {
    if (e.amount === null || e.status !== "PAID") continue;
    if (e.allocations.length > 0) {
      for (const a of e.allocations) {
        if (a.milestoneId) bump(paidByMilestone, a.milestoneId, a.amount);
        if (a.variationId) bump(paidByVariation, a.variationId, a.amount);
      }
    } else if (e.milestoneId) {
      bump(paidByMilestone, e.milestoneId, e.amount);
    } else if (e.variationId) {
      bump(paidByVariation, e.variationId, e.amount);
    }
  }

  return {
    snap,
    groupById,
    itemById,
    vendorById,
    contractById,
    milestoneById,
    variationById,
    expenseById,
    planLineById,
    itemsByGroup,
    expensesByItem,
    expensesByVendor,
    milestonesByContract,
    variationsByContract,
    variationsByItem,
    contractByItem,
    contractsByGroup,
    terminatedItemIds,
    expensesByPlanLine,
    paidByMilestone,
    paidByVariation,
  };
}
