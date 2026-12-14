import { loadSnapshot } from "@/lib/data";
import { loadRefData } from "@/lib/dto";
import { buildIndex } from "@/lib/finance/index-snapshot";
import { planTotals } from "@/lib/finance/plan";
import { formatVnd } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { PlanBoard, type PlanBoardData, type PlanLineData } from "@/components/plan/plan-board";

export const metadata = { title: "Kế hoạch mua — Quản lý chi phí xây nhà" };
export const dynamic = "force-dynamic";

export default async function PlanPage() {
  const [snap, ref] = await Promise.all([loadSnapshot(), loadRefData()]);
  const idx = buildIndex(snap);
  const totals = planTotals(idx);

  const data: PlanBoardData = {
    contingencyPct: totals.contingencyPct,
    midRaw: Number(totals.midRaw),
    savingRaw: Number(totals.savingRaw),
    mid: Number(totals.mid),
    saving: Number(totals.saving),
    todoCount: totals.todoCount,
    doneCount: totals.doneCount,
    deferredCount: totals.deferredCount,
    phases: totals.phases.map((p) => ({
      phase: p.phase,
      label: p.label,
      midRaw: Number(p.midRaw),
      savingRaw: Number(p.savingRaw),
      mid: Number(p.mid),
      saving: Number(p.saving),
      lines: p.lines.map(
        (l): PlanLineData => ({
          id: l.line.id,
          phase: l.line.phase,
          name: l.line.name,
          itemId: l.line.itemId,
          groupLabel: l.line.groupLabel,
          qty: l.line.qty,
          unit: l.line.unit,
          priceMid: Number(l.line.priceMid),
          priceSaving: Number(l.line.priceSaving),
          deferrable: l.line.deferrable,
          status: l.line.status,
          note: l.line.note,
          mid: Number(l.mid),
          saving: Number(l.saving),
          spent: Number(l.spent),
          linkedExpenseCount: l.linkedExpenseCount,
          counted: l.counted,
        }),
      ),
    })),
  };

  return (
    <>
      <PageHeader
        title="Kế hoạch mua"
        subtitle={
          <>
            Còn phải mua <span className="num">{formatVnd(totals.mid)}</span> (tầm trung) hoặc{" "}
            <span className="num">{formatVnd(totals.saving)}</span> (tiết kiệm) — đã cộng{" "}
            {totals.contingencyPct}% dự phòng.
          </>
        }
      />
      <PlanBoard data={data} items={ref.items} vendors={ref.vendors} />
    </>
  );
}
