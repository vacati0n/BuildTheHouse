import Link from "next/link";
import { loadSummary } from "@/lib/data";
import { formatPct, formatShort, formatVnd } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Empty } from "@/components/ui/empty";

export const metadata = { title: "Hợp đồng — Quản lý chi phí xây nhà" };
export const dynamic = "force-dynamic";

export default async function ContractsPage() {
  const s = await loadSummary();
  const contracts = s.contracts;

  return (
    <>
      <PageHeader
        title="Nhà thầu & hợp đồng"
        subtitle={`${contracts.length} hợp đồng · còn phải trả ${formatVnd(
          contracts.reduce((a, c) => a + c.remaining, 0n),
        )}${s.loss > 0n ? ` · thất thoát ${formatVnd(s.loss)}` : ""}`}
      />

      {contracts.length === 0 ? (
        <Card>
          <Empty title="Chưa có hợp đồng nào" />
        </Card>
      ) : (
        <div className="space-y-4">
          {contracts.map((c) => (
            <Card key={c.contract.id} hover className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link
                    href={`/contracts/${c.contract.id}`}
                    className="text-base font-semibold hover:underline"
                  >
                    {c.contract.title}
                  </Link>
                  <p className="mt-0.5 text-xs text-muted">{c.vendorName}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {c.terminated ? (
                    <Badge tone="danger">Vỡ hợp đồng — thất thoát {formatShort(c.loss)}</Badge>
                  ) : c.remaining === 0n ? (
                    <Badge tone="accent">Đã trả đủ</Badge>
                  ) : null}
                  {c.overpaid.map((m) => (
                    <Badge key={m.milestone.id} tone="warning">
                      Trả dư {formatVnd(m.variance)}
                    </Badge>
                  ))}
                </div>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-4">
                <Stat label="Giá trị hợp đồng" value={formatVnd(c.total)} />
                <Stat label="Đã trả" value={formatVnd(c.paid)} />
                <Stat
                  label="Còn lại"
                  value={formatVnd(c.remaining)}
                  tone={c.remaining > 0n ? "warning" : undefined}
                />
                <Stat
                  label="Bảo hành giữ lại"
                  value={c.retention > 0n ? formatVnd(c.retention) : "—"}
                />
              </div>

              <div className="mt-4">
                <div
                  className="h-1.5 w-full overflow-hidden rounded-full bg-accent-soft"
                  role="progressbar"
                  aria-valuenow={Math.round((c.pct ?? 0) * 100)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`Tiến độ thanh toán ${c.contract.title}`}
                >
                  <div
                    className={`h-full rounded-full ${c.terminated ? "bg-danger" : "bg-accent"}`}
                    style={{ width: `${Math.min(100, Math.max(0, (c.pct ?? 0) * 100))}%` }}
                  />
                </div>
                <p className="num mt-1.5 text-xs text-muted">
                  {formatShort(c.paid)} / {formatShort(c.total)}
                  {c.pct !== null ? ` · ${formatPct(c.pct, 0)}` : ""}
                  {c.nextMilestone
                    ? ` · đợt tiếp theo: ${c.nextMilestone.milestone.name} – ${formatShort(
                        c.nextMilestone.planned - c.nextMilestone.paid,
                      )}`
                    : ""}
                </p>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "warning" }) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className={`num mt-0.5 text-sm font-medium ${tone === "warning" ? "text-warning" : ""}`}>
        {value}
      </p>
    </div>
  );
}
