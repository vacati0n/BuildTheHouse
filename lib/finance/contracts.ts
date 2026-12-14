import type { FinIndex } from "./index-snapshot";
import { variationValue } from "./items";
import { abs, clampPositive, ratio } from "./money";
import type {
  FinContract,
  FinExpense,
  FinMilestone,
  FinVariation,
  MilestoneKind,
} from "./types";

/** Mục 5.4 — hợp đồng, mốc thanh toán, phát sinh, thất thoát. */

export interface MilestoneStats {
  milestone: FinMilestone;
  planned: bigint;
  paid: bigint;
  /** paid − planned. Dương = trả dư, âm = còn phải trả. */
  variance: bigint;
  settled: boolean;
  dueDate: Date | null;
}

export interface VariationStats {
  variation: FinVariation;
  value: bigint;
  paid: bigint;
  remaining: bigint;
  settled: boolean;
}

export interface ContractStats {
  contract: FinContract;
  vendorName: string;
  milestones: MilestoneStats[];
  variations: VariationStats[];
  baseValue: bigint;
  variationTotal: bigint;
  /** baseValue + Σ phát sinh */
  total: bigint;
  paid: bigint;
  /** total − paid; bằng 0 nếu hợp đồng đã vỡ. */
  remaining: bigint;
  /** Còn phải trả trước bàn giao (ADVANCE + HANDOVER). */
  remainingBeforeHandover: bigint;
  /** Tiền bảo hành giữ lại (RETENTION). */
  retention: bigint;
  retentionDueDate: Date | null;
  pct: number | null;
  /** Mốc chưa trả đủ, sớm nhất theo thứ tự. */
  nextMilestone: MilestoneStats | null;
  /** Các mốc bị trả dư. */
  overpaid: MilestoneStats[];
  /** Tiền đã trả cho hợp đồng vỡ, chưa trừ thu hồi. */
  lossGross: bigint;
  recovered: bigint;
  /** lossGross − recovered. 0 nếu hợp đồng không vỡ. */
  loss: bigint;
  terminated: boolean;
}

/** Số tiền của một khoản chi được tính về hợp đồng `contractId`. */
function amountTowardsContract(
  idx: FinIndex,
  e: FinExpense,
  contract: FinContract,
): bigint {
  if (e.amount === null || e.status !== "PAID") return 0n;

  if (e.allocations.length > 0) {
    let total = 0n;
    for (const a of e.allocations) {
      const m = a.milestoneId ? idx.milestoneById.get(a.milestoneId) : undefined;
      const v = a.variationId ? idx.variationById.get(a.variationId) : undefined;
      if (m?.contractId === contract.id || v?.contractId === contract.id) total += a.amount;
    }
    return total;
  }

  const m = e.milestoneId ? idx.milestoneById.get(e.milestoneId) : undefined;
  if (m) return m.contractId === contract.id ? e.amount : 0n;
  const v = e.variationId ? idx.variationById.get(e.variationId) : undefined;
  if (v) return v.contractId === contract.id ? e.amount : 0n;

  // Không gắn mốc/phát sinh nào: hợp đồng gắn thẳng vào 1 mục sẽ nhận các khoản chi của mục đó.
  // (Hợp đồng cấp nhóm chỉ nhận khoản chi có liên kết rõ ràng, để không tính trùng.)
  if (contract.itemId && e.itemId === contract.itemId) return e.amount;
  return 0n;
}

/** Các khoản chi có thể thuộc hợp đồng này. */
function candidateExpenses(idx: FinIndex, contract: FinContract): FinExpense[] {
  const seen = new Set<string>();
  const out: FinExpense[] = [];
  const add = (e: FinExpense) => {
    if (!seen.has(e.id)) {
      seen.add(e.id);
      out.push(e);
    }
  };
  if (contract.itemId) for (const e of idx.expensesByItem.get(contract.itemId) ?? []) add(e);
  for (const m of idx.milestonesByContract.get(contract.id) ?? []) {
    if (m.itemId) for (const e of idx.expensesByItem.get(m.itemId) ?? []) add(e);
  }
  for (const v of idx.variationsByContract.get(contract.id) ?? []) {
    if (v.itemId) for (const e of idx.expensesByItem.get(v.itemId) ?? []) add(e);
  }
  // Khoản chi gắn mốc/phát sinh/phân bổ ở nơi khác trong dự án.
  for (const e of idx.snap.expenses) {
    if (seen.has(e.id)) continue;
    if (e.milestoneId && idx.milestoneById.get(e.milestoneId)?.contractId === contract.id) add(e);
    else if (e.variationId && idx.variationById.get(e.variationId)?.contractId === contract.id)
      add(e);
    else if (e.allocations.length > 0) {
      for (const a of e.allocations) {
        const m = a.milestoneId ? idx.milestoneById.get(a.milestoneId) : undefined;
        const v = a.variationId ? idx.variationById.get(a.variationId) : undefined;
        if (m?.contractId === contract.id || v?.contractId === contract.id) {
          add(e);
          break;
        }
      }
    }
  }
  return out;
}

const MONTHS_RETENTION = 12;

export function contractStats(idx: FinIndex, contract: FinContract): ContractStats {
  const rawMilestones = idx.milestonesByContract.get(contract.id) ?? [];
  const rawVariations = idx.variationsByContract.get(contract.id) ?? [];

  const milestones: MilestoneStats[] = rawMilestones.map((m) => {
    const paid = idx.paidByMilestone.get(m.id) ?? 0n;
    return {
      milestone: m,
      planned: m.plannedAmount,
      paid,
      variance: paid - m.plannedAmount,
      settled: paid >= m.plannedAmount && m.plannedAmount > 0n,
      dueDate: m.dueDate,
    };
  });

  const variations: VariationStats[] = rawVariations.map((v) => {
    const value = variationValue(v);
    const paid = idx.paidByVariation.get(v.id) ?? 0n;
    return {
      variation: v,
      value,
      paid,
      remaining: value - paid,
      settled: v.status === "SETTLED",
    };
  });

  let variationTotal = 0n;
  for (const v of variations) variationTotal += v.value;

  const total = contract.baseValue + variationTotal;

  let paid = 0n;
  let paidExcludingRecovery = 0n;
  let recovered = 0n;
  for (const e of candidateExpenses(idx, contract)) {
    const amt = amountTowardsContract(idx, e, contract);
    if (amt === 0n) continue;
    paid += amt;
    if (e.kind === "RECOVERY") recovered += abs(amt);
    else paidExcludingRecovery += amt;
  }

  const terminated = contract.status === "TERMINATED_DEFAULT";
  const remaining = terminated ? 0n : total - paid;

  // Cộng dồn theo nhóm mốc rồi mới kẹp ≥ 0: trả dư ở một đợt sẽ bù cho đợt sau,
  // nhờ vậy (trước bàn giao + bảo hành giữ lại) luôn bằng đúng phần còn lại của hợp đồng.
  const kindRemaining = (kinds: MilestoneKind[]): bigint => {
    let planned = 0n;
    let paid = 0n;
    for (const m of milestones) {
      if (!kinds.includes(m.milestone.kind)) continue;
      planned += m.planned;
      paid += m.paid;
    }
    return clampPositive(planned - paid);
  };

  const retention = terminated ? 0n : kindRemaining(["RETENTION"]);
  let remainingBeforeHandover = terminated
    ? 0n
    : kindRemaining(["ADVANCE", "HANDOVER"]) +
      variations.reduce((acc, v) => acc + clampPositive(v.remaining), 0n);

  // Nếu không khai báo mốc nào, phần còn lại trước bàn giao = toàn bộ phần còn lại.
  if (!terminated && milestones.length === 0) remainingBeforeHandover = clampPositive(remaining);

  const retentionMilestone = milestones.find((m) => m.milestone.kind === "RETENTION");
  let retentionDueDate: Date | null = retentionMilestone?.dueDate ?? null;
  if (!retentionDueDate && contract.handoverAt) {
    const d = new Date(contract.handoverAt);
    d.setMonth(d.getMonth() + MONTHS_RETENTION);
    retentionDueDate = d;
  }

  const nextMilestone =
    milestones.find((m) => m.paid < m.planned && m.milestone.kind !== "RETENTION") ??
    milestones.find((m) => m.paid < m.planned) ??
    null;

  const lossGross = terminated ? paidExcludingRecovery : 0n;

  return {
    contract,
    vendorName: idx.vendorById.get(contract.vendorId)?.name ?? "—",
    milestones,
    variations,
    baseValue: contract.baseValue,
    variationTotal,
    total,
    paid,
    remaining,
    remainingBeforeHandover,
    retention,
    retentionDueDate,
    pct: ratio(paid, total),
    nextMilestone,
    overpaid: milestones.filter((m) => m.variance > 0n),
    lossGross,
    recovered: terminated ? recovered : 0n,
    loss: terminated ? lossGross - recovered : 0n,
    terminated,
  };
}

export function allContractStats(idx: FinIndex): ContractStats[] {
  return idx.snap.contracts.map((c) => contractStats(idx, c));
}
