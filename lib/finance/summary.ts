import { buildIndex, type FinIndex } from "./index-snapshot";
import { addTotals, EMPTY_TOTALS, type ExpenseTotals } from "./expenses";
import { allGroupStats, type GroupStats } from "./groups";
import { allContractStats, type ContractStats } from "./contracts";
import { planTotals, type PlanTotals } from "./plan";
import { ratio } from "./money";
import type { Snapshot } from "./types";

/** Mục 5.5 — chỉ số tổng cho dashboard, kèm diễn giải "Số này gồm những gì?". */

export interface BreakdownPart {
  label: string;
  amount: bigint;
  hint?: string;
  href?: string;
  tone?: "ok" | "warning" | "danger";
}

export interface Summary {
  idx: FinIndex;
  groups: GroupStats[];
  contracts: ContractStats[];
  plan: PlanTotals;
  totals: ExpenseTotals;

  budget: bigint;
  spent: bigint;
  debt: bigint;
  pendingPriceCount: number;
  /** Σ max(remaining(group), 0) */
  committedRemain: bigint;
  /** spent + debt + committedRemain */
  forecastNow: bigint;
  planRemainMid: bigint;
  planRemainSaving: bigint;
  forecastDoneMid: bigint;
  forecastDoneSaving: bigint;
  /** budget − forecastNow (âm = vượt) */
  gapNow: bigint;
  gapDoneMid: bigint;
  gapDoneSaving: bigint;
  /** budget − spent */
  remainingVsBudget: bigint;
  spentPct: number | null;
  /** Thất thoát do hợp đồng vỡ, đã trừ thu hồi. */
  loss: bigint;
  lossGross: bigint;
  recovered: bigint;

  breakdown: {
    spent: BreakdownPart[];
    debt: BreakdownPart[];
    committedRemain: BreakdownPart[];
    forecastNow: BreakdownPart[];
    forecastDoneMid: BreakdownPart[];
    forecastDoneSaving: BreakdownPart[];
  };
}

export function computeSummary(snap: Snapshot): Summary {
  const idx = buildIndex(snap);
  const groups = allGroupStats(idx);
  const contracts = allContractStats(idx);
  const plan = planTotals(idx);

  let totals = EMPTY_TOTALS;
  for (const g of groups) totals = addTotals(totals, g.totals);

  const budget = snap.project.budget;
  const spent = totals.paid;
  const debt = totals.debt;

  let committedRemain = 0n;
  for (const g of groups) committedRemain += g.committedRemaining;

  const forecastNow = spent + debt + committedRemain;
  const planRemainMid = plan.mid;
  const planRemainSaving = plan.saving;
  const forecastDoneMid = forecastNow + planRemainMid;
  const forecastDoneSaving = forecastNow + planRemainSaving;

  let lossGross = 0n;
  let recovered = 0n;
  for (const c of contracts) {
    if (!c.terminated) continue;
    lossGross += c.lossGross;
    recovered += c.recovered;
  }

  const spentParts: BreakdownPart[] = groups
    .filter((g) => g.totals.paid !== 0n)
    .sort((a, b) => (b.totals.paid > a.totals.paid ? 1 : -1))
    .map((g) => ({
      label: `${g.group.code}. ${g.group.name}`,
      amount: g.totals.paid,
      href: `/categories#g-${g.group.code}`,
    }));

  const debtParts: BreakdownPart[] = buildDebtParts(idx);

  const committedParts: BreakdownPart[] = groups
    .filter((g) => g.committedRemaining > 0n)
    .sort((a, b) => (b.committedRemaining > a.committedRemaining ? 1 : -1))
    .map((g) => ({
      label: `${g.group.code}. ${g.group.name}`,
      amount: g.committedRemaining,
      hint:
        g.group.budget !== null
          ? "Dự toán nhóm trừ đi phần đã trả"
          : "Cộng phần còn lại của các mục có dự toán",
      href: `/categories#g-${g.group.code}`,
    }));

  const forecastNowParts: BreakdownPart[] = [
    { label: "Đã chi", amount: spent, href: "/expenses" },
    { label: "Công nợ (đã lấy hàng, chưa trả)", amount: debt, href: "/debts", tone: "warning" },
    {
      label: "Còn phải trả theo HĐ / dự toán",
      amount: committedRemain,
      href: "/contracts",
    },
  ];

  const forecastDoneParts = (planAmount: bigint, label: string): BreakdownPart[] => [
    ...forecastNowParts,
    {
      label,
      amount: planAmount,
      hint: `Đã gồm ${plan.contingencyPct}% dự phòng, làm tròn tới 100.000 ₫`,
      href: "/plan",
    },
  ];

  return {
    idx,
    groups,
    contracts,
    plan,
    totals,
    budget,
    spent,
    debt,
    pendingPriceCount: totals.pendingPriceCount,
    committedRemain,
    forecastNow,
    planRemainMid,
    planRemainSaving,
    forecastDoneMid,
    forecastDoneSaving,
    gapNow: budget - forecastNow,
    gapDoneMid: budget - forecastDoneMid,
    gapDoneSaving: budget - forecastDoneSaving,
    remainingVsBudget: budget - spent,
    spentPct: ratio(spent, budget),
    loss: lossGross - recovered,
    lossGross,
    recovered,
    breakdown: {
      spent: spentParts,
      debt: debtParts,
      committedRemain: committedParts,
      forecastNow: forecastNowParts,
      forecastDoneMid: forecastDoneParts(planRemainMid, "Kế hoạch mua còn lại – tầm trung"),
      forecastDoneSaving: forecastDoneParts(
        planRemainSaving,
        "Kế hoạch mua còn lại – tiết kiệm",
      ),
    },
  };
}

function buildDebtParts(idx: FinIndex): BreakdownPart[] {
  const byVendor = new Map<string, bigint>();
  let noVendor = 0n;
  for (const e of idx.snap.expenses) {
    if (e.status !== "UNPAID" || e.amount === null) continue;
    if (e.vendorId) byVendor.set(e.vendorId, (byVendor.get(e.vendorId) ?? 0n) + e.amount);
    else noVendor += e.amount;
  }
  const parts: BreakdownPart[] = [...byVendor.entries()]
    .map(([vendorId, amount]) => ({
      label: idx.vendorById.get(vendorId)?.name ?? "Nhà cung cấp",
      amount,
      href: "/debts",
      tone: "warning" as const,
    }))
    .sort((a, b) => (b.amount > a.amount ? 1 : -1));
  if (noVendor !== 0n)
    parts.push({
      label: "Chưa gán nhà cung cấp",
      amount: noVendor,
      href: "/debts",
      tone: "warning",
    });
  return parts;
}
