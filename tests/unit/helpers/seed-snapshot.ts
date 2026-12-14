/**
 * Dựng Snapshot trực tiếp từ seed-data.json — không cần DB.
 * Giữ đúng quy đổi của prisma/seed.ts để kiểm thử số liệu mục 9.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FinExpense, FinMilestone, FinVariation, Snapshot } from "@/lib/finance/types";

type Raw = {
  project: { name: string; budget: number; currency: string };
  groups: { code: string; name: string; budget: number | null }[];
  items: {
    code: string;
    group: string;
    name: string;
    budget: number | null;
    variation: number | null;
    note: string | null;
  }[];
  direct_payments: { item: string; description: string; amount: number; status: string }[];
  expenses: {
    item: string;
    description: string;
    amount: number | null;
    vendor: string | null;
    note: string | null;
    status: string;
  }[];
  purchase_plan: {
    phase: string;
    group: string;
    name: string;
    qty: number;
    unit: string;
    price_mid: number;
    price_saving: number;
    deferrable: boolean;
    status: string;
    note: string | null;
  }[];
  expected_kpis: Record<string, number>;
};

// Dữ liệu nguồn ở dạng NFD — chuẩn hoá về NFC đúng như prisma/seed.ts.
export const raw = JSON.parse(
  readFileSync(join(process.cwd(), "seed-data.json"), "utf8").normalize("NFC"),
) as Raw;

export const MAIN_CONTRACT_ID = "c-main";
export const WOOD_CONTRACT_ID = "c-wood";
export const PANEL_CONTRACT_ID = "c-panel";

let n = 0;
const nextId = (p: string) => `${p}-${n++}`;

export function buildSeedSnapshot(): Snapshot {
  n = 0;
  const groups = raw.groups.map((g, i) => ({
    id: `g${g.code}`,
    code: g.code,
    name: g.name,
    sortOrder: i,
    budget: g.budget === null ? null : BigInt(g.budget),
  }));

  const items = raw.items.map((it, i) => ({
    id: `i${it.code}`,
    groupId: `g${it.group}`,
    code: it.code,
    name: it.name,
    budget: it.budget === null ? null : BigInt(it.budget),
    note: it.note,
    archived: false,
    sortOrder: i,
  }));

  const vendorNames = new Set<string>();
  for (const e of raw.expenses) if (e.vendor) vendorNames.add(e.vendor);

  const vendors = [
    { id: "v-main", name: "Thầu chính", type: "CONTRACTOR" as const, status: "ACTIVE" as const, phone: null, note: null },
    { id: "v-panel", name: "Thầu gỗ CN", type: "CONTRACTOR" as const, status: "ACTIVE" as const, phone: null, note: null },
    { id: "v-wood", name: "Thầu gỗ tự nhiên", type: "CONTRACTOR" as const, status: "DEFAULTED" as const, phone: null, note: null },
    ...[...vendorNames].map((name) => ({
      id: `v-${name}`,
      name,
      type: "SUPPLIER" as const,
      status: "ACTIVE" as const,
      phone: null,
      note: null,
    })),
  ];

  const contracts = [
    {
      id: MAIN_CONTRACT_ID,
      vendorId: "v-main",
      itemId: null,
      groupId: "g2",
      title: "HĐ trọn gói phần thô + NC hoàn thiện",
      baseValue: 1_610_000_000n,
      status: "ACTIVE" as const,
      signedAt: null,
      terminatedAt: null,
      handoverAt: null,
      note: null,
    },
    {
      id: PANEL_CONTRACT_ID,
      vendorId: "v-panel",
      itemId: "i7.1",
      groupId: null,
      title: "HĐ nội thất gỗ công nghiệp",
      baseValue: 147_951_330n,
      status: "ACTIVE" as const,
      signedAt: null,
      terminatedAt: null,
      handoverAt: null,
      note: null,
    },
    {
      id: WOOD_CONTRACT_ID,
      vendorId: "v-wood",
      itemId: "i7.2",
      groupId: null,
      title: "HĐ nội thất gỗ tự nhiên",
      baseValue: 150_000_000n,
      status: "TERMINATED_DEFAULT" as const,
      signedAt: null,
      terminatedAt: new Date("2026-12-01T00:00:00Z"),
      handoverAt: null,
      note: null,
    },
  ];

  const milestones: FinMilestone[] = [];
  const variations: FinVariation[] = [];
  let order = 0;
  for (const it of raw.items.filter((i) => i.group === "2")) {
    if (it.budget !== null) {
      milestones.push({
        id: `m${it.code}`,
        contractId: MAIN_CONTRACT_ID,
        itemId: `i${it.code}`,
        name: it.name,
        plannedAmount: BigInt(it.budget),
        kind: it.name.startsWith("Bàn giao")
          ? "HANDOVER"
          : it.name.startsWith("Bảo hành")
            ? "RETENTION"
            : "ADVANCE",
        dueDate: null,
        sortOrder: order++,
      });
    }
    if (it.variation !== null) {
      variations.push({
        id: `var${it.code}`,
        contractId: MAIN_CONTRACT_ID,
        itemId: `i${it.code}`,
        name: it.name,
        estimatedAmount: BigInt(it.variation),
        finalAmount: null,
        status: "ESTIMATED",
        sortOrder: order++,
      });
    }
  }

  const expenses: FinExpense[] = [];
  for (const p of raw.direct_payments) {
    const isStage2 = p.item === "2.2";
    const hasMilestone = milestones.some((m) => m.id === `m${p.item}`);
    const hasVariation = variations.some((v) => v.id === `var${p.item}`);
    const id = nextId("e");
    expenses.push({
      id,
      date: null,
      itemId: `i${p.item}`,
      vendorId: p.item.startsWith("2.") ? "v-main" : null,
      description: p.description,
      amount: BigInt(p.amount),
      status: "PAID",
      isEstimate: false,
      isDeposit: false,
      kind: "NORMAL",
      milestoneId: !isStage2 && hasMilestone ? `m${p.item}` : null,
      variationId: !isStage2 && hasVariation ? `var${p.item}` : null,
      planLineId: null,
      note: null,
      allocations: isStage2
        ? [
            {
              id: nextId("a"),
              expenseId: id,
              milestoneId: "m2.2",
              variationId: null,
              amount: 162_000_000n,
            },
            {
              id: nextId("a"),
              expenseId: id,
              milestoneId: null,
              variationId: "var2.13",
              amount: 30_000_000n,
            },
          ]
        : [],
    });
  }

  for (const e of raw.expenses) {
    expenses.push({
      id: nextId("e"),
      date: null,
      itemId: `i${e.item}`,
      vendorId: e.vendor ? `v-${e.vendor}` : null,
      description: e.description,
      amount: e.amount === null ? null : BigInt(e.amount),
      status: e.status === "unpaid" ? "UNPAID" : "PAID",
      isEstimate: /tạm\s*tính/i.test(e.description),
      isDeposit: /\bcọc\b/i.test(e.description),
      kind: "NORMAL",
      milestoneId: null,
      variationId: null,
      planLineId: null,
      note: e.note,
      allocations: [],
    });
  }

  const planLines = raw.purchase_plan.map((p, i) => ({
    id: `p${i}`,
    phase: p.phase.includes("ĐỢT 1")
      ? ("NOW" as const)
      : p.phase.includes("ĐỢT 2")
        ? ("INSTALL" as const)
        : ("MOVE_IN" as const),
    itemId: null,
    name: p.name,
    groupLabel: p.group,
    qty: p.qty,
    unit: p.unit,
    priceMid: BigInt(p.price_mid),
    priceSaving: BigInt(p.price_saving),
    deferrable: p.deferrable,
    status:
      p.status === "done"
        ? ("DONE" as const)
        : p.status === "deferred"
          ? ("DEFERRED" as const)
          : ("TODO" as const),
    note: p.note,
    sortOrder: i,
  }));

  return {
    project: {
      id: "proj",
      name: raw.project.name,
      budget: BigInt(raw.project.budget),
      currency: raw.project.currency,
      contingencyPct: 5,
      nearLimitPct: 90,
    },
    groups,
    items,
    vendors,
    contracts,
    milestones,
    variations,
    expenses,
    planLines,
  };
}
