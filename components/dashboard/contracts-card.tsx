import Link from "next/link";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Empty } from "@/components/ui/empty";
import { formatDate, formatPct, formatShort, formatVnd } from "@/lib/format";

export interface ContractTimelineRow {
  id: string;
  title: string;
  vendorName: string;
  total: number;
  paid: number;
  pct: number | null;
  terminated: boolean;
  nextLabel: string | null;
  nextAmount: number | null;
  retention: number;
  retentionDue: string | null;
  overpaid: { name: string; variance: number }[];
  milestones: { name: string; done: boolean; kind: string }[];
}

/** Mục 6.1.5 — mỗi hợp đồng một dòng timeline mốc. */
export function ContractsCard({ rows }: { rows: ContractTimelineRow[] }) {
  return (
    <Card>
      <CardHeader
        title="Hợp đồng đang chạy"
        action={
          <Link href="/contracts" className="link-quiet text-xs text-muted hover:text-ink">
            Tất cả
          </Link>
        }
      />
      {rows.length === 0 ? (
        <Empty title="Chưa có hợp đồng nào" hint="Thêm hợp đồng để theo dõi mốc thanh toán." />
      ) : (
        <ul className="px-5 pb-5 pt-3">
          {rows.map((c) => (
            <li key={c.id} className="border-b border-border py-4 first:pt-0 last:border-0 last:pb-0">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <Link href={`/contracts/${c.id}`} className="min-w-0 text-sm font-medium hover:underline">
                  {c.title}
                </Link>
                <span className="num text-xs text-muted">
                  {formatShort(c.paid)} / {formatShort(c.total)}
                  {c.pct !== null ? ` · ${formatPct(c.pct, 0)}` : ""}
                </span>
              </div>

              {c.milestones.length > 0 ? (
                <ol
                  className="mt-3 flex items-center gap-1"
                  aria-label={`Tiến độ mốc thanh toán của ${c.title}`}
                >
                  {c.milestones.map((m, i) => (
                    <li key={i} className="flex flex-1 items-center gap-1" title={m.name}>
                      <span
                        className={`h-2.5 w-2.5 shrink-0 rounded-full border ${
                          m.done
                            ? "border-accent bg-accent"
                            : "border-border bg-transparent"
                        }`}
                      />
                      <span className="sr-only">
                        {m.name}: {m.done ? "đã trả" : "chưa trả"}
                      </span>
                      {i < c.milestones.length - 1 ? (
                        <span
                          aria-hidden="true"
                          className={`h-px flex-1 ${m.done ? "bg-accent" : "bg-border"}`}
                        />
                      ) : null}
                    </li>
                  ))}
                </ol>
              ) : null}

              <div className="mt-3 flex flex-wrap gap-1.5">
                {c.terminated ? (
                  <Badge tone="danger">Hợp đồng vỡ — thất thoát {formatShort(c.paid)}</Badge>
                ) : null}
                {c.nextLabel ? (
                  <Badge tone="accent">
                    Đợt tiếp theo: {c.nextLabel}
                    {c.nextAmount !== null ? ` – ${formatShort(c.nextAmount)}` : ""}
                  </Badge>
                ) : null}
                {c.retention > 0 ? (
                  <Badge>
                    Bảo hành giữ lại {formatShort(c.retention)}
                    {c.retentionDue ? ` – đến hạn ${formatDate(c.retentionDue)}` : ""}
                  </Badge>
                ) : null}
                {c.overpaid.map((o, i) => (
                  <Badge key={i} tone="warning">
                    Trả dư {formatVnd(o.variance)}
                  </Badge>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
