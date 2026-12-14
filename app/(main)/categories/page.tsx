import Link from "next/link";
import { loadSnapshot } from "@/lib/data";
import { buildIndex } from "@/lib/finance/index-snapshot";
import { allGroupStats } from "@/lib/finance/groups";
import { formatPct, formatShort, formatVnd } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { GroupStatusBadge, ItemStatusBadge } from "@/components/categories/status-badge";

export const metadata = { title: "Hạng mục — Quản lý chi phí xây nhà" };
export const dynamic = "force-dynamic";

export default async function CategoriesPage() {
  const snap = await loadSnapshot();
  const groups = allGroupStats(buildIndex(snap));

  const totalPlanned = groups.reduce((a, g) => a + (g.planned ?? 0n), 0n);
  const totalPaid = groups.reduce((a, g) => a + g.totals.paid, 0n);

  return (
    <>
      <PageHeader
        title="Hạng mục"
        subtitle={`9 nhóm · ${snap.items.length} mục. Dự toán ${formatVnd(totalPlanned)} · đã chi ${formatVnd(totalPaid)}.`}
      />

      <div className="space-y-6">
        {groups.map((g) => {
          const items = g.items.filter((i) => !i.item.archived);
          return (
            <Card key={g.group.id} id={`g-${g.group.code}`} className="scroll-mt-20 overflow-hidden">
              <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-border px-5 py-4">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold">
                    <span className="num text-muted">{g.group.code}.</span> {g.group.name}
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">
                    {g.planned === null ? (
                      <>Chưa đặt dự toán · đã chi {formatVnd(g.totals.paid)}</>
                    ) : (
                      <>
                        Dự toán {formatVnd(g.planned)} · đã chi {formatVnd(g.totals.paid)} ·{" "}
                        {g.remaining !== null && g.remaining < 0n ? (
                          <span className="text-danger">
                            vượt {formatVnd(-g.remaining)}
                          </span>
                        ) : (
                          <>còn {formatVnd(g.remaining ?? 0n)}</>
                        )}
                      </>
                    )}
                    {g.variationTotal > 0n ? ` · phát sinh ${formatShort(g.variationTotal)}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {g.budgetConflict ? (
                    <Badge tone="warning">Dự toán các mục vượt dự toán nhóm</Badge>
                  ) : null}
                  <GroupStatusBadge status={g.status} />
                  {g.pct !== null ? (
                    <span className="num text-xs text-muted">{formatPct(g.pct, 1)}</span>
                  ) : null}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <caption className="sr-only">
                    Các mục của nhóm {g.group.code}. {g.group.name}
                  </caption>
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted">
                      <th scope="col" className="px-5 py-2.5 font-medium">Mục</th>
                      <th scope="col" className="px-4 py-2.5 text-right font-medium">Dự toán / GT HĐ</th>
                      <th scope="col" className="px-4 py-2.5 text-right font-medium">Phát sinh</th>
                      <th scope="col" className="px-4 py-2.5 text-right font-medium">Dự kiến</th>
                      <th scope="col" className="px-4 py-2.5 text-right font-medium">Đã chi</th>
                      <th scope="col" className="px-4 py-2.5 text-right font-medium">Còn lại</th>
                      <th scope="col" className="px-4 py-2.5 text-right font-medium">%</th>
                      <th scope="col" className="px-5 py-2.5 font-medium">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((i) => (
                      <tr key={i.item.id} className="border-b border-border last:border-0">
                        <td className="px-5 py-2.5">
                          <Link
                            href={`/categories/${encodeURIComponent(i.item.code)}`}
                            className="hover:underline"
                          >
                            <span className="num text-xs text-muted">{i.item.code}</span>{" "}
                            {i.item.name}
                          </Link>
                        </td>
                        <td className="num px-4 py-2.5 text-right">
                          {i.item.budget === null ? "—" : formatVnd(i.item.budget)}
                        </td>
                        <td className="num px-4 py-2.5 text-right text-muted">
                          {i.variationTotal === null ? "—" : formatVnd(i.variationTotal)}
                        </td>
                        <td className="num px-4 py-2.5 text-right">
                          {i.planned === null ? "—" : formatVnd(i.planned)}
                        </td>
                        <td className="num px-4 py-2.5 text-right">{formatVnd(i.totals.paid)}</td>
                        <td
                          className={`num px-4 py-2.5 text-right ${
                            i.remaining !== null && i.remaining < 0n ? "text-danger" : ""
                          }`}
                        >
                          {i.remaining === null ? "—" : formatVnd(i.remaining)}
                        </td>
                        <td className="num px-4 py-2.5 text-right text-muted">
                          {formatPct(i.pct, 0)}
                        </td>
                        <td className="px-5 py-2.5">
                          <span className="flex flex-wrap gap-1">
                            <ItemStatusBadge status={i.status} />
                            {i.terminated ? <Badge tone="danger">HĐ vỡ</Badge> : null}
                            {i.totals.pendingPriceCount > 0 ? (
                              <Badge tone="warning">
                                {i.totals.pendingPriceCount} chưa có giá
                              </Badge>
                            ) : null}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
