import type { PrismaClient } from "@prisma/client";
import type {
  ContractStatus,
  ExpenseKind,
  ExpenseStatus,
  MilestoneKind,
  PlanPhase,
  PlanStatus,
  Snapshot,
  VariationStatus,
  VendorStatus,
  VendorType,
} from "./finance/types";

/** Chỉ cần những model dùng ở đây — giúp test gọi được mà không kéo theo "server-only". */
export type PrismaLike = Pick<
  PrismaClient,
  | "project"
  | "categoryGroup"
  | "item"
  | "vendor"
  | "contract"
  | "milestone"
  | "variation"
  | "expense"
  | "planLine"
>;

/**
 * Đọc toàn bộ dữ liệu cần cho mọi chỉ số, trong 1 lượt.
 * Mục 7: KHÔNG cache số tổng — mỗi request tính lại từ DB nên số luôn đúng.
 */
export async function fetchSnapshot(prisma: PrismaLike): Promise<Snapshot> {
  const [project, groups, items, vendors, contracts, milestones, variations, expenses, planLines] =
    await Promise.all([
      prisma.project.findFirst(),
      prisma.categoryGroup.findMany({ orderBy: { sortOrder: "asc" } }),
      prisma.item.findMany({ orderBy: { sortOrder: "asc" } }),
      prisma.vendor.findMany({ orderBy: { name: "asc" } }),
      prisma.contract.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.milestone.findMany({ orderBy: { sortOrder: "asc" } }),
      prisma.variation.findMany({ orderBy: { sortOrder: "asc" } }),
      prisma.expense.findMany({
        where: { deletedAt: null },
        include: { allocations: true },
        orderBy: { createdAt: "asc" },
      }),
      prisma.planLine.findMany({ orderBy: { sortOrder: "asc" } }),
    ]);

  if (!project) throw new Error("Chưa có dự án. Chạy `npm run db:seed` trước.");

  return {
    project: {
      id: project.id,
      name: project.name,
      budget: project.budget,
      currency: project.currency,
      contingencyPct: project.contingencyPct,
      nearLimitPct: project.nearLimitPct,
    },
    groups: groups.map((g) => ({
      id: g.id,
      code: g.code,
      name: g.name,
      sortOrder: g.sortOrder,
      budget: g.budget,
    })),
    items: items.map((i) => ({
      id: i.id,
      groupId: i.groupId,
      code: i.code,
      name: i.name,
      budget: i.budget,
      note: i.note,
      archived: i.archived,
      sortOrder: i.sortOrder,
    })),
    vendors: vendors.map((v) => ({
      id: v.id,
      name: v.name,
      type: v.type as VendorType,
      status: v.status as VendorStatus,
      phone: v.phone,
      note: v.note,
    })),
    contracts: contracts.map((c) => ({
      id: c.id,
      vendorId: c.vendorId,
      itemId: c.itemId,
      groupId: c.groupId,
      title: c.title,
      baseValue: c.baseValue,
      status: c.status as ContractStatus,
      signedAt: c.signedAt,
      terminatedAt: c.terminatedAt,
      handoverAt: c.handoverAt,
      note: c.note,
    })),
    milestones: milestones.map((m) => ({
      id: m.id,
      contractId: m.contractId,
      itemId: m.itemId,
      name: m.name,
      plannedAmount: m.plannedAmount,
      kind: m.kind as MilestoneKind,
      dueDate: m.dueDate,
      sortOrder: m.sortOrder,
    })),
    variations: variations.map((v) => ({
      id: v.id,
      contractId: v.contractId,
      itemId: v.itemId,
      name: v.name,
      estimatedAmount: v.estimatedAmount,
      finalAmount: v.finalAmount,
      status: v.status as VariationStatus,
      sortOrder: v.sortOrder,
    })),
    expenses: expenses.map((e) => ({
      id: e.id,
      date: e.date,
      itemId: e.itemId,
      vendorId: e.vendorId,
      description: e.description,
      amount: e.amount,
      status: e.status as ExpenseStatus,
      isEstimate: e.isEstimate,
      isDeposit: e.isDeposit,
      kind: e.kind as ExpenseKind,
      milestoneId: e.milestoneId,
      variationId: e.variationId,
      planLineId: e.planLineId,
      note: e.note,
      allocations: e.allocations.map((a) => ({
        id: a.id,
        expenseId: a.expenseId,
        milestoneId: a.milestoneId,
        variationId: a.variationId,
        amount: a.amount,
      })),
    })),
    planLines: planLines.map((p) => ({
      id: p.id,
      phase: p.phase as PlanPhase,
      itemId: p.itemId,
      name: p.name,
      groupLabel: p.groupLabel,
      qty: p.qty,
      unit: p.unit,
      priceMid: p.priceMid,
      priceSaving: p.priceSaving,
      deferrable: p.deferrable,
      status: p.status as PlanStatus,
      note: p.note,
      sortOrder: p.sortOrder,
    })),
  };
}

