import { loadSnapshot } from "@/lib/data";
import { loadRefData } from "@/lib/dto";
import { buildIndex } from "@/lib/finance/index-snapshot";
import { totalsOf } from "@/lib/finance/expenses";
import { filterExpenses, parseExpenseFilter } from "@/lib/filters";
import { PageHeader } from "@/components/page-header";
import { ExpenseFilters } from "@/components/expenses/expense-filters";
import { ExpenseTable } from "@/components/expenses/expense-table";
import type { ExpenseRow } from "@/components/expenses/types";

export const metadata = { title: "Sổ chi — Quản lý chi phí xây nhà" };
export const dynamic = "force-dynamic";

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [snap, refData, sp] = await Promise.all([loadSnapshot(), loadRefData(), searchParams]);
  const idx = buildIndex(snap);
  const filter = parseExpenseFilter(sp);

  const itemGroup = (itemId: string) => idx.itemById.get(itemId)?.groupId;
  const itemLabel = (itemId: string) => {
    const i = idx.itemById.get(itemId);
    return i ? `${i.code} ${i.name}` : "";
  };

  const filtered = filterExpenses(snap.expenses, filter, itemGroup, itemLabel);
  const totals = totalsOf(filtered);

  const sorted = [...filtered].sort((a, b) => {
    const da = a.date?.getTime() ?? 0;
    const db = b.date?.getTime() ?? 0;
    if (da !== db) return db - da;
    return b.id.localeCompare(a.id);
  });

  const rows: ExpenseRow[] = sorted.map((e) => {
    const item = idx.itemById.get(e.itemId);
    const group = item ? idx.groupById.get(item.groupId) : undefined;
    const milestone = e.milestoneId ? idx.milestoneById.get(e.milestoneId) : undefined;
    const variation = e.variationId ? idx.variationById.get(e.variationId) : undefined;
    const allocated = e.allocations.length > 0;
    const planLine = e.planLineId ? idx.planLineById.get(e.planLineId) : undefined;
    return {
      id: e.id,
      date: e.date ? e.date.toISOString().slice(0, 10) : null,
      description: e.description,
      amount: e.amount === null ? null : Number(e.amount),
      status: e.status,
      isDeposit: e.isDeposit,
      isEstimate: e.isEstimate,
      kind: e.kind,
      note: e.note,
      itemId: e.itemId,
      itemCode: item?.code ?? "?",
      itemName: item?.name ?? "—",
      groupCode: group?.code ?? "?",
      vendorId: e.vendorId,
      vendorName: e.vendorId ? (idx.vendorById.get(e.vendorId)?.name ?? null) : null,
      planLineId: e.planLineId,
      planLineName: planLine?.name ?? null,
      linkedLabel: allocated
        ? "Phân bổ nhiều đích"
        : milestone
          ? milestone.name
          : variation
            ? `Phát sinh: ${variation.name}`
            : e.planLineId
              ? "Từ kế hoạch mua"
              : null,
      attachmentCount: 0,
    };
  });

  const groups = snap.groups.map((g) => ({ id: g.id, code: g.code, name: g.name }));

  return (
    <>
      <PageHeader
        title="Sổ chi"
        subtitle={`${snap.expenses.length} khoản chi trong dự án. Bấm vào một dòng để sửa, xem lịch sử thay đổi.`}
      />
      <ExpenseFilters groups={groups} vendors={refData.vendors} items={refData.items} />
      <ExpenseTable
        rows={rows}
        refData={refData}
        totals={{
          paid: Number(totals.paid),
          debt: Number(totals.debt),
          noPrice: totals.pendingPriceCount,
        }}
        totalInProject={snap.expenses.length}
      />
    </>
  );
}
