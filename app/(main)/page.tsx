import Link from "next/link";
import { loadSummary } from "@/lib/data";
import { buildAlerts } from "@/lib/finance/alerts";
import { formatPct, formatShort, formatVnd } from "@/lib/format";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { KpiCard, type BreakdownItem } from "@/components/dashboard/kpi-card";
import { ForecastCard } from "@/components/dashboard/forecast-card";
import { AlertsCard } from "@/components/dashboard/alerts-card";
import { ContractsCard, type ContractTimelineRow } from "@/components/dashboard/contracts-card";
import { RecentExpenses } from "@/components/dashboard/recent-expenses";
import { Waterfall } from "@/components/charts/waterfall";
import { GroupBars } from "@/components/charts/group-bars";
import { SpendDonut } from "@/components/charts/spend-donut";
import type { BreakdownPart } from "@/lib/finance/summary";
import type { ExpenseRow } from "@/components/expenses/types";

export const metadata = { title: "Tổng quan — Quản lý chi phí xây nhà" };
export const dynamic = "force-dynamic";

const toItems = (parts: BreakdownPart[]): BreakdownItem[] =>
  parts.map((p) => ({
    label: p.label,
    amount: Number(p.amount),
    hint: p.hint,
    href: p.href,
    tone: p.tone,
  }));

export default async function DashboardPage() {
  const s = await loadSummary();
  const alerts = buildAlerts(s);
  const idx = s.idx;

  // --- Biểu đồ thác nước ---------------------------------------------------
  const waterfall = [
    { name: "Đã chi", value: Number(s.spent), isTotal: true },
    { name: "+ Công nợ", value: Number(s.debt) },
    { name: "+ Còn phải trả HĐ", value: Number(s.committedRemain) },
    { name: "+ Kế hoạch mua", value: Number(s.planRemainMid) },
    { name: "Dự báo", value: Number(s.forecastDoneMid), isTotal: true },
  ];

  // --- Chi theo nhóm -------------------------------------------------------
  const groupRows = s.groups
    .filter((g) => g.totals.paid > 0n || g.committedRemaining > 0n)
    .sort((a, b) => Number(b.totals.paid + b.committedRemaining - a.totals.paid - a.committedRemaining))
    .map((g) => ({
      code: g.group.code,
      name: g.group.name,
      paid: Number(g.totals.paid),
      planRemain: Number(g.committedRemaining),
    }));

  // --- Cơ cấu chi: tối đa 6 lát + "Khác" -----------------------------------
  const spendByGroup = s.groups
    .filter((g) => g.totals.paid > 0n)
    .map((g) => ({ name: `${g.group.code}. ${g.group.name}`, value: Number(g.totals.paid) }))
    .sort((a, b) => b.value - a.value);
  const top = spendByGroup.slice(0, 6);
  const restTotal = spendByGroup.slice(6).reduce((a, b) => a + b.value, 0);
  const slices = restTotal > 0 ? [...top, { name: "Khác", value: restTotal }] : top;

  // --- Hợp đồng ------------------------------------------------------------
  const contractRows: ContractTimelineRow[] = s.contracts
    .filter((c) => c.contract.status !== "COMPLETED")
    .map((c) => ({
      id: c.contract.id,
      title: c.contract.title,
      vendorName: c.vendorName,
      total: Number(c.total),
      paid: Number(c.paid),
      pct: c.pct,
      terminated: c.terminated,
      nextLabel: c.nextMilestone?.milestone.name ?? null,
      nextAmount: c.nextMilestone ? Number(c.nextMilestone.planned - c.nextMilestone.paid) : null,
      retention: Number(c.retention),
      retentionDue: c.retentionDueDate ? c.retentionDueDate.toISOString() : null,
      overpaid: c.overpaid.map((m) => ({
        name: m.milestone.name,
        variance: Number(m.variance),
      })),
      milestones: c.milestones.map((m) => ({
        name: m.milestone.name,
        done: m.paid >= m.planned,
        kind: m.milestone.kind,
      })),
    }));

  // --- Khoản chi gần đây ---------------------------------------------------
  const recent: ExpenseRow[] = [...idx.snap.expenses]
    .sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0) || b.id.localeCompare(a.id))
    .slice(0, 8)
    .map((e) => {
      const item = idx.itemById.get(e.itemId);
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
        groupCode: "",
        vendorId: e.vendorId,
        vendorName: null,
        planLineId: e.planLineId,
        planLineName: e.planLineId
          ? (idx.planLineById.get(e.planLineId)?.name ?? null)
          : null,
        linkedLabel: null,
        attachmentCount: 0,
      };
    });

  const budget = Number(s.budget);
  const spentTotal = Number(s.spent);

  return (
    <>
      {/* Đầu trang: tên dự án + một dòng ngữ cảnh. Không có khối "hero",
          không khẩu hiệu căn giữa — đây là công cụ nội bộ, mở ra là để
          đọc số chứ không phải để được chào đón. */}
      <div className="mb-5 border-b border-border pb-4">
        <h1 className="text-xl font-semibold">{idx.snap.project.name}</h1>
        <p className="mt-1 text-sm text-muted">
          Ngân sách <span className="num text-ink-2">{formatVnd(budget)}</span> · cập nhật trực
          tiếp từ sổ chi
        </p>
      </div>

      {/* 1 — Hàng KPI */}
      <section
        aria-label="Chỉ số chính"
        className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4"
      >
        <KpiCard
          label="Ngân sách"
          value={budget}
          progress={{
            ratio: s.spentPct ?? 0,
            caption: `Đã dùng ${((s.spentPct ?? 0) * 100).toFixed(2).replace(".", ",")}%`,
          }}
          sub={
            s.loss > 0n ? (
              <>Trong đó thất thoát {formatShort(Number(s.loss))}</>
            ) : undefined
          }
        />

        <KpiCard
          label="Đã chi"
          value={Number(s.spent)}
          sub={
            s.remainingVsBudget >= 0n ? (
              <>còn lại {formatShort(Number(s.remainingVsBudget))} so với ngân sách</>
            ) : (
              <span className="text-danger">
                vượt ngân sách {formatShort(Number(-s.remainingVsBudget))}
              </span>
            )
          }
          breakdown={toItems(s.breakdown.spent)}
          breakdownTitle="Đã chi gồm những gì?"
          breakdownNote="Tiền đã thực sự trả, kể cả tiền mất do thầu bỏ trốn. Khoản chưa có giá không được tính."
        />

        <KpiCard
          label="Công nợ"
          value={Number(s.debt)}
          tone={s.debt > 0n ? "warning" : undefined}
          sub={
            s.pendingPriceCount > 0 ? (
              // Vùng chạm 44px trên điện thoại: đây là lối tắt tới danh
              // sách khoản chưa có giá, không phải một dòng chữ để đọc.
              <Link
                href="/expenses?status=NO_PRICE"
                className="inline-flex min-h-11 items-center hover:text-ink md:min-h-0"
              >
                <span className="link-quiet">{s.pendingPriceCount} khoản chưa có giá</span>
              </Link>
            ) : (
              <>Không có khoản nào chưa có giá</>
            )
          }
          breakdown={toItems(s.breakdown.debt)}
          breakdownTitle="Công nợ gồm những gì?"
          breakdownNote="Hàng đã lấy, đã có giá nhưng chưa trả tiền, gom theo nhà cung cấp."
        />

        <ForecastCard
          mid={Number(s.forecastDoneMid)}
          saving={Number(s.forecastDoneSaving)}
          gapMid={Number(s.gapDoneMid)}
          gapSaving={Number(s.gapDoneSaving)}
          breakdownMid={toItems(s.breakdown.forecastDoneMid)}
          breakdownSaving={toItems(s.breakdown.forecastDoneSaving)}
        />
      </section>

      {/* 2 — Thác nước + 3 KPI phụ */}
      <section className="mt-4 grid gap-4 sm:mt-5 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Từ ngân sách tới dự báo"
            subtitle="Mức giá tầm trung. Đường đứt nét là ngân sách."
          />
          <CardBody className="pt-2">
            <Waterfall steps={waterfall} budget={budget} />
          </CardBody>
        </Card>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
          <KpiCard
            label="Còn phải trả theo HĐ / dự toán"
            value={Number(s.committedRemain)}
            sub="Phần chưa trả của các hợp đồng và dự toán đã cam kết"
            breakdown={toItems(s.breakdown.committedRemain)}
            breakdownTitle="Còn phải trả theo HĐ / dự toán gồm những gì?"
            breakdownNote="Cộng phần còn lại của từng nhóm hạng mục, đã kẹp về 0 với nhóm đã chi vượt. Hợp đồng bị vỡ không còn phần phải trả."
          />
          <KpiCard
            label="Dự báo tổng chi"
            value={Number(s.forecastNow)}
            tone={s.gapNow < 0n ? "danger" : undefined}
            sub={
              s.gapNow < 0n ? (
                <span className="text-danger">Vượt {formatShort(Number(-s.gapNow))}</span>
              ) : (
                <>Dư {formatShort(Number(s.gapNow))}</>
              )
            }
            breakdown={toItems(s.breakdown.forecastNow)}
            breakdownTitle="Dự báo tổng chi gồm những gì?"
            breakdownNote="Chưa gồm kế hoạch mua còn lại."
          />
        </div>
      </section>

      {/* 3 & 4 — Chi theo nhóm + cơ cấu chi */}
      <section className="mt-4 grid gap-4 sm:mt-5 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Chi theo nhóm hạng mục"
            subtitle="Đậm = đã chi, nhạt = dự kiến còn phải chi. Bấm vào thanh để mở nhóm."
          />
          <CardBody className="pt-2">
            <GroupBars rows={groupRows} />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Cơ cấu chi" subtitle="Tỷ trọng đã chi theo nhóm" />
          <CardBody className="pt-0">
            <SpendDonut slices={slices} total={Number(s.spent)} />
            {/* Chú giải xếp như một bảng con: ô màu, tên nhóm, rồi hai cột
                số căn phải. Tỷ trọng đứng cạnh số tiền nên đọc được "cơ
                cấu" mà không phải tự chia trong đầu. */}
            <ul className="mt-2">
              {slices.map((sl, i) => (
                <li
                  key={sl.name}
                  className="flex items-baseline gap-2 border-b border-border py-1.5 text-xs last:border-0"
                >
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 translate-y-px rounded-[1px]"
                    style={{
                      background: `color-mix(in srgb, var(--accent) ${["100%", "82%", "66%", "52%", "40%", "30%", "22%"][i]}, var(--surface))`,
                    }}
                  />
                  <span className="min-w-0 flex-1 truncate text-muted">{sl.name}</span>
                  <span className="num w-12 shrink-0 text-right text-muted">
                    {formatPct(spentTotal > 0 ? sl.value / spentTotal : null, 0)}
                  </span>
                  <span className="num w-16 shrink-0 text-right">{formatShort(sl.value)}</span>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      </section>

      {/* 5 & 6 — Hợp đồng + cần chú ý */}
      <section className="mt-4 grid gap-4 sm:mt-5 xl:grid-cols-2">
        <ContractsCard rows={contractRows} />
        <AlertsCard alerts={alerts} />
      </section>

      {/* 7 — Khoản chi gần đây */}
      <section className="mt-4 sm:mt-5">
        <RecentExpenses rows={recent} />
      </section>
    </>
  );
}
