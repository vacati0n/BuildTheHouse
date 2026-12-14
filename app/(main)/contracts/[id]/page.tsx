import Link from "next/link";
import { notFound } from "next/navigation";
import { loadSnapshot } from "@/lib/data";
import { buildIndex } from "@/lib/finance/index-snapshot";
import { contractStats } from "@/lib/finance/contracts";
import { MILESTONE_KIND_LABEL } from "@/lib/finance/types";
import { formatDate, formatPct, formatVnd } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Empty } from "@/components/ui/empty";
import {
  ContractActions,
  type ContractActionData,
} from "@/components/contracts/contract-actions";

export const dynamic = "force-dynamic";

export default async function ContractPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snap = await loadSnapshot();
  const idx = buildIndex(snap);
  const contract = snap.contracts.find((c) => c.id === id);
  if (!contract) notFound();

  const c = contractStats(idx, contract);

  // Hạng mục gợi ý để ghi sổ khoản thanh toán.
  const itemOptions = snap.items
    .filter((i) => {
      if (contract.itemId) return i.id === contract.itemId || i.groupId === idx.itemById.get(contract.itemId)?.groupId;
      if (contract.groupId) return i.groupId === contract.groupId;
      return true;
    })
    .map((i) => ({ id: i.id, code: i.code, name: i.name }));

  const actionData: ContractActionData = {
    contractId: contract.id,
    terminated: c.terminated,
    itemOptions: itemOptions.length > 0 ? itemOptions : snap.items.map((i) => ({ id: i.id, code: i.code, name: i.name })),
    defaultItemId: c.nextMilestone?.milestone.itemId ?? contract.itemId,
    milestones: c.milestones.map((m) => ({
      id: m.milestone.id,
      name: m.milestone.name,
      planned: Number(m.planned),
      paid: Number(m.paid),
      kind: m.milestone.kind,
    })),
    variations: c.variations.map((v) => ({
      id: v.variation.id,
      name: v.variation.name,
      value: Number(v.value),
      paid: Number(v.paid),
      settled: v.settled,
    })),
  };

  return (
    <>
      <PageHeader
        title={contract.title}
        subtitle={
          <>
            {c.vendorName}
            {contract.signedAt ? ` · ký ${formatDate(contract.signedAt)}` : ""}
            {c.terminated && contract.terminatedAt
              ? ` · chấm dứt ${formatDate(contract.terminatedAt)}`
              : ""}
            {" · "}
            <Link href="/contracts" className="link-quiet hover:text-ink">
              Tất cả hợp đồng
            </Link>
          </>
        }
        action={<ContractActions data={actionData} />}
      />

      {c.terminated ? (
        <Card className="mb-6 border-[var(--danger)]">
          <CardBody>
            <p className="text-sm font-medium text-danger">
              Hợp đồng đã chấm dứt do nhà thầu bỏ trốn / vỡ hợp đồng.
            </p>
            <p className="mt-1 text-sm">
              Thất thoát <span className="num font-semibold">{formatVnd(c.loss)}</span>
              {c.recovered > 0n ? (
                <>
                  {" "}
                  (đã trả {formatVnd(c.lossGross)}, thu hồi {formatVnd(c.recovered)})
                </>
              ) : null}
              . Phần còn phải trả theo hợp đồng được tính bằng 0.
            </p>
            {contract.note ? <p className="mt-2 text-xs text-muted">{contract.note}</p> : null}
          </CardBody>
        </Card>
      ) : null}

      <section className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Giá trị hợp đồng" value={formatVnd(c.total)} hint={`Gốc ${formatVnd(c.baseValue)}${c.variationTotal > 0n ? ` + phát sinh ${formatVnd(c.variationTotal)}` : ""}`} />
        <Metric label="Đã trả" value={formatVnd(c.paid)} hint={c.pct !== null ? formatPct(c.pct, 1) : undefined} />
        <Metric
          label="Còn phải trả trước bàn giao"
          value={formatVnd(c.remainingBeforeHandover)}
          hint={c.nextMilestone ? `Đợt tiếp theo: ${c.nextMilestone.milestone.name}` : undefined}
        />
        <Metric
          label="Bảo hành giữ lại"
          value={c.retention > 0n ? formatVnd(c.retention) : "—"}
          hint={
            c.retentionDueDate
              ? `Đến hạn ${formatDate(c.retentionDueDate)}`
              : "Đến hạn = ngày bàn giao + 12 tháng"
          }
        />
      </section>

      <Card className="mt-6 overflow-hidden">
        <CardHeader title="Mốc thanh toán" subtitle={`${c.milestones.length} mốc`} />
        {c.milestones.length === 0 ? (
          <Empty title="Hợp đồng này chưa chia mốc" hint="Các khoản chi của hạng mục được tính thẳng vào hợp đồng." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Mốc thanh toán của {contract.title}</caption>
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted">
                  <th scope="col" className="px-5 py-2.5 font-medium">Mốc</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Loại</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">Kế hoạch</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">Đã trả</th>
                  <th scope="col" className="px-5 py-2.5 text-right font-medium">Chênh lệch</th>
                </tr>
              </thead>
              <tbody>
                {c.milestones.map((m) => (
                  <tr key={m.milestone.id} className="border-b border-border last:border-0">
                    <td className="px-5 py-2.5">
                      <span className="flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className={`h-2.5 w-2.5 shrink-0 rounded-full border ${
                            m.paid >= m.planned ? "border-accent bg-accent" : "border-border"
                          }`}
                        />
                        {m.milestone.name}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-muted">
                      {MILESTONE_KIND_LABEL[m.milestone.kind]}
                    </td>
                    <td className="num px-4 py-2.5 text-right">{formatVnd(m.planned)}</td>
                    <td className="num px-4 py-2.5 text-right">{formatVnd(m.paid)}</td>
                    <td className="px-5 py-2.5 text-right">
                      {m.variance > 0n ? (
                        <Badge tone="warning">Trả dư {formatVnd(m.variance)}</Badge>
                      ) : m.variance < 0n ? (
                        <span className="num text-xs text-muted">
                          còn {formatVnd(-m.variance)}
                        </span>
                      ) : (
                        <Badge tone="accent">Đủ</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {c.variations.length > 0 ? (
        <Card className="mt-6 overflow-hidden">
          <CardHeader title="Phát sinh" subtitle="Ước tính → quyết toán" />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Phát sinh của {contract.title}</caption>
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted">
                  <th scope="col" className="px-5 py-2.5 font-medium">Phát sinh</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">Giá trị tính</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">Đã trả</th>
                  <th scope="col" className="px-5 py-2.5 font-medium">Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {c.variations.map((v) => (
                  <tr key={v.variation.id} className="border-b border-border last:border-0">
                    <td className="px-5 py-2.5">{v.variation.name}</td>
                    <td className="num px-4 py-2.5 text-right">{formatVnd(v.value)}</td>
                    <td className="num px-4 py-2.5 text-right">{formatVnd(v.paid)}</td>
                    <td className="px-5 py-2.5">
                      <Badge tone={v.settled ? "accent" : "neutral"}>
                        {v.settled ? "Đã quyết toán" : "Ước tính"}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {contract.note && !c.terminated ? (
        <Card className="mt-6">
          <CardHeader title="Ghi chú" />
          <CardBody className="pt-0 text-sm text-muted">{contract.note}</CardBody>
        </Card>
      ) : null}
    </>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="card p-5">
      <p className="text-xs text-muted">{label}</p>
      <p className="num mt-1.5 text-lg font-semibold">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}
