import Link from "next/link";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Empty } from "@/components/ui/empty";
import { Money } from "@/components/ui/money";
import { formatDate, formatPct, formatVnd } from "@/lib/format";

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

/**
 * Mục 6.1.5 — mỗi hợp đồng một dòng timeline mốc.
 *
 * Mốc vẽ bằng ô vuông trên một nét kẻ, không phải chấm tròn: ô đã trả tô
 * đặc, ô chưa trả để rỗng, đoạn nối đã đi qua thì đậm. Nhìn ra ngay đang
 * ở đâu trong hợp đồng mà không phải đếm.
 */
export function ContractsCard({ rows }: { rows: ContractTimelineRow[] }) {
  return (
    <Card>
      <CardHeader
        title="Hợp đồng đang chạy"
        action={
          <Link
            href="/contracts"
            className="-my-2 inline-flex min-h-11 items-center px-1 text-xs text-muted hover:text-ink md:my-0 md:min-h-0 md:px-0"
          >
            <span className="link-quiet">Tất cả</span>
          </Link>
        }
      />
      {rows.length === 0 ? (
        <Empty title="Chưa có hợp đồng nào" hint="Thêm hợp đồng để theo dõi mốc thanh toán." />
      ) : (
        <ul className="px-4 py-1 md:px-5">
          {rows.map((c) => (
            /* Cả dòng là vùng bấm: liên kết tên hợp đồng phủ một lớp trong
               suốt lên toàn bộ ô (`after:inset-0`). Ngoài công trường bấm
               một tay thì không ai trúng được một dòng chữ cao 21px. */
            <li key={c.id} className="relative border-b border-border py-3.5 last:border-0">
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <Link
                    href={`/contracts/${c.id}`}
                    className="block truncate text-sm font-medium hover:underline after:absolute after:inset-0 after:content-['']"
                  >
                    {c.title}
                  </Link>
                  <span className="mt-0.5 block truncate text-xs text-muted">{c.vendorName}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="num block text-sm">
                    <Money value={c.paid} short />
                    <span className="text-muted"> / </span>
                    <Money value={c.total} short className="text-muted" />
                  </span>
                  {c.pct !== null ? (
                    <span className="num mt-0.5 block text-xs text-muted">
                      {formatPct(c.pct, 0)}
                    </span>
                  ) : null}
                </span>
              </div>

              {c.milestones.length > 0 ? (
                <ol
                  className="mt-3 flex items-center"
                  aria-label={`Tiến độ mốc thanh toán của ${c.title}`}
                >
                  {c.milestones.map((m, i) => (
                    <li
                      key={i}
                      className="flex min-w-0 flex-1 items-center last:flex-none"
                      title={m.name}
                    >
                      <span
                        aria-hidden="true"
                        className={`h-2 w-2 shrink-0 rounded-[1px] border ${
                          m.done ? "border-accent bg-accent" : "border-rule bg-transparent"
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

              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {c.terminated ? (
                  <Badge tone="danger">
                    Hợp đồng vỡ — thất thoát <Money value={c.paid} short state="over" />
                  </Badge>
                ) : null}
                {c.nextLabel ? (
                  <Badge tone="accent">
                    Đợt tiếp theo: {c.nextLabel}
                    {c.nextAmount !== null ? (
                      <>
                        {" – "}
                        <Money value={c.nextAmount} short />
                      </>
                    ) : null}
                  </Badge>
                ) : null}
                {c.retention > 0 ? (
                  <Badge>
                    Bảo hành giữ lại <Money value={c.retention} short />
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
