import Link from "next/link";
import { loadSnapshot } from "@/lib/data";
import { buildIndex } from "@/lib/finance/index-snapshot";
import { vendorDebts } from "@/lib/finance/debts";
import { formatVnd } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Empty } from "@/components/ui/empty";
import { DebtActions, type VendorDebtData } from "@/components/debts/debt-actions";

export const metadata = { title: "Công nợ — Quản lý chi phí xây nhà" };
export const dynamic = "force-dynamic";

export default async function DebtsPage() {
  const snap = await loadSnapshot();
  const idx = buildIndex(snap);
  const debts = vendorDebts(idx);

  const totalOwed = debts.reduce((a, d) => a + d.owed, 0n);
  const totalPending = debts.reduce((a, d) => a + d.pendingPriceCount, 0);

  return (
    <>
      <PageHeader
        title="Công nợ"
        subtitle={
          <>
            Còn nợ <span className="num">{formatVnd(totalOwed)}</span>
            {totalPending > 0 ? (
              <>
                {" · "}
                <Link href="/expenses?status=NO_PRICE" className="link-quiet hover:text-ink">
                  {totalPending} khoản chưa có giá
                </Link>
              </>
            ) : null}
          </>
        }
      />

      {debts.length === 0 ? (
        <Card>
          <Empty
            title="Không nợ ai cả"
            hint="Mọi khoản đã lấy hàng đều đã có giá và đã thanh toán."
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {debts.map((d) => {
            const data: VendorDebtData = {
              vendorId: d.vendor?.id ?? "",
              name: d.label,
              taken: Number(d.taken),
              paid: Number(d.paid),
              owed: Number(d.owed),
              estimateTotal: Number(d.estimateTotal),
              pendingPriceCount: d.pendingPriceCount,
              unpaid: d.unpaidLines.map((e) => ({
                id: e.id,
                description: e.description,
                amount: Number(e.amount ?? 0n),
              })),
            };
            return (
              <Card key={d.key}>
                <CardBody>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold">{d.label}</h2>
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                        {d.estimateTotal > 0n ? (
                          <Badge tone="warning">Có dòng tạm tính {formatVnd(d.estimateTotal)}</Badge>
                        ) : null}
                        {d.pendingPriceCount > 0 ? (
                          <Badge tone="warning">{d.pendingPriceCount} khoản chưa có giá</Badge>
                        ) : null}
                        {d.vendor?.status === "DEFAULTED" ? (
                          <Badge tone="danger">Nhà thầu bỏ trốn</Badge>
                        ) : null}
                      </p>
                    </div>
                    {d.vendor ? <DebtActions data={data} /> : null}
                  </div>

                  <dl className="mt-4 grid gap-3 sm:grid-cols-3">
                    <Stat label="Đã lấy" value={formatVnd(d.taken)} />
                    <Stat label="Đã trả" value={formatVnd(d.paid)} />
                    <Stat label="Còn nợ" value={formatVnd(d.owed)} tone="warning" />
                  </dl>

                  {d.unpaidLines.length > 0 || d.pendingPriceCount > 0 ? (
                    <ul className="mt-4 border-t border-border pt-3">
                      {d.unpaidLines.map((e) => (
                        <li
                          key={e.id}
                          className="flex items-baseline justify-between gap-4 py-1.5 text-sm"
                        >
                          <span className="min-w-0 truncate">
                            {e.description}
                            {e.isEstimate ? (
                              <Badge tone="warning" className="ml-2">
                                Tạm tính
                              </Badge>
                            ) : null}
                          </span>
                          <span className="num shrink-0 text-warning">{formatVnd(e.amount)}</span>
                        </li>
                      ))}
                      {d.expenses
                        .filter((e) => e.amount === null && e.status === "UNPAID")
                        .map((e) => (
                          <li
                            key={e.id}
                            className="flex items-baseline justify-between gap-4 py-1.5 text-sm"
                          >
                            <span className="min-w-0 truncate">{e.description}</span>
                            <Badge tone="warning">Chưa có giá</Badge>
                          </li>
                        ))}
                    </ul>
                  ) : null}
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "warning" }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`num mt-0.5 text-sm font-medium ${tone === "warning" ? "text-warning" : ""}`}>
        {value}
      </dd>
    </div>
  );
}
