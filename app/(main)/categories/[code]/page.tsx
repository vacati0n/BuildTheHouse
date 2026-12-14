import Link from "next/link";
import { notFound } from "next/navigation";
import { loadSnapshot } from "@/lib/data";
import { buildIndex } from "@/lib/finance/index-snapshot";
import { itemStats } from "@/lib/finance/items";
import { formatDate, formatPct, formatVnd } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Empty } from "@/components/ui/empty";
import { ItemStatusBadge } from "@/components/categories/status-badge";
import { CumulativeChart } from "@/components/charts/cumulative";

export const dynamic = "force-dynamic";

export default async function ItemPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const snap = await loadSnapshot();
  const idx = buildIndex(snap);
  const item = snap.items.find((i) => i.code === decodeURIComponent(code));
  if (!item) notFound();

  const stats = itemStats(idx, item);
  const group = idx.groupById.get(item.groupId);
  const expenses = [...(idx.expensesByItem.get(item.id) ?? [])].sort((a, b) => {
    const da = a.date?.getTime() ?? 0;
    const db = b.date?.getTime() ?? 0;
    return da - db;
  });

  // Tích luỹ theo thứ tự ghi nhận (seed không có ngày → dùng thứ tự nhập).
  let running = 0;
  const points = expenses
    .filter((e) => e.amount !== null && e.status === "PAID")
    .map((e, i) => {
      running += Number(e.amount);
      return { label: e.date ? formatDate(e.date) : `#${i + 1}`, value: running };
    });

  const variations = idx.variationsByItem.get(item.id) ?? [];

  return (
    <>
      <PageHeader
        title={`${item.code} ${item.name}`}
        subtitle={
          <>
            <Link href="/categories" className="link-quiet hover:text-ink">
              {group?.code}. {group?.name}
            </Link>
            {item.note ? ` · ${item.note}` : ""}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardBody className="space-y-3">
            <Row label="Dự toán / giá trị HĐ" value={item.budget === null ? "—" : formatVnd(item.budget)} />
            <Row
              label="Phát sinh"
              value={stats.variationTotal === null ? "—" : formatVnd(stats.variationTotal)}
            />
            <Row label="Dự kiến" value={stats.planned === null ? "—" : formatVnd(stats.planned)} strong />
            <Row label="Đã chi" value={formatVnd(stats.totals.paid)} strong />
            <Row
              label="Còn lại"
              value={stats.remaining === null ? "—" : formatVnd(stats.remaining)}
              tone={stats.remaining !== null && stats.remaining < 0n ? "danger" : undefined}
            />
            {stats.totals.debt > 0n ? (
              <Row label="Công nợ" value={formatVnd(stats.totals.debt)} tone="warning" />
            ) : null}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <ItemStatusBadge status={stats.status} />
              {stats.pct !== null ? (
                <span className="num text-xs text-muted">{formatPct(stats.pct, 1)} dự toán</span>
              ) : null}
              {stats.terminated ? <Badge tone="danger">Hợp đồng vỡ</Badge> : null}
            </div>
          </CardBody>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="Chi tích luỹ" subtitle="Theo thứ tự ghi nhận khoản chi" />
          <CardBody className="pt-0">
            {points.length === 0 ? (
              <Empty title="Chưa có khoản chi nào cho mục này" />
            ) : (
              <CumulativeChart points={points} />
            )}
          </CardBody>
        </Card>
      </div>

      {variations.length > 0 ? (
        <Card className="mt-6">
          <CardHeader title="Phát sinh" />
          <CardBody className="pt-0">
            <ul className="divide-y divide-[var(--border)]">
              {variations.map((v) => (
                <li key={v.id} className="flex items-baseline justify-between gap-4 py-2.5">
                  <span className="text-sm">{v.name}</span>
                  <span className="flex items-center gap-2">
                    <Badge tone={v.status === "SETTLED" ? "accent" : "neutral"}>
                      {v.status === "SETTLED" ? "Đã quyết toán" : "Ước tính"}
                    </Badge>
                    <span className="num text-sm">
                      {formatVnd(v.status === "SETTLED" && v.finalAmount !== null ? v.finalAmount : v.estimatedAmount)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      ) : null}

      <Card className="mt-6 overflow-hidden">
        <CardHeader
          title="Khoản chi của mục này"
          subtitle={`${expenses.length} khoản`}
          action={
            <Link
              href={`/expenses?itemId=${item.id}`}
              className="link-quiet text-xs text-muted hover:text-ink"
            >
              Mở trong sổ chi
            </Link>
          }
        />
        {expenses.length === 0 ? (
          <Empty title="Chưa có khoản chi nào" hint="Bấm nút + để thêm khoản chi cho mục này." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Khoản chi của mục {item.code}</caption>
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted">
                  <th scope="col" className="px-5 py-2.5 font-medium">Ngày</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Diễn giải</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">Số tiền</th>
                  <th scope="col" className="px-5 py-2.5 font-medium">
                    <span className="sr-only">Trạng thái</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {expenses.map((e) => (
                  <tr key={e.id} className="border-b border-border last:border-0">
                    <td className="num px-5 py-2.5 text-xs text-muted">{formatDate(e.date)}</td>
                    <td className="px-4 py-2.5">{e.description}</td>
                    <td
                      className={`num px-4 py-2.5 text-right ${
                        e.amount === null || e.status === "UNPAID" ? "text-warning" : ""
                      }`}
                    >
                      {e.amount === null ? "Chưa có giá" : formatVnd(e.amount)}
                    </td>
                    <td className="px-5 py-2.5">
                      <span className="flex flex-wrap gap-1">
                        {e.status === "UNPAID" && e.amount !== null ? (
                          <Badge tone="warning">Chưa TT</Badge>
                        ) : null}
                        {e.isDeposit ? <Badge tone="accent">Cọc</Badge> : null}
                        {e.isEstimate ? <Badge tone="warning">Tạm tính</Badge> : null}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

function Row({
  label,
  value,
  strong,
  tone,
}: {
  label: string;
  value: string;
  strong?: boolean;
  tone?: "danger" | "warning";
}) {
  const color = tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "";
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className="text-sm text-muted">{label}</span>
      <span className={`num text-sm ${strong ? "font-semibold" : ""} ${color}`}>{value}</span>
    </div>
  );
}
