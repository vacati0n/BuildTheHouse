import Link from "next/link";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Empty } from "@/components/ui/empty";
import { formatDate, formatVnd } from "@/lib/format";
import type { ExpenseRow } from "@/components/expenses/types";

export function RecentExpenses({ rows }: { rows: ExpenseRow[] }) {
  return (
    <Card>
      <CardHeader
        title="Khoản chi gần đây"
        action={
          <Link href="/expenses" className="link-quiet text-xs text-muted hover:text-ink">
            Xem sổ chi
          </Link>
        }
      />
      {rows.length === 0 ? (
        <Empty
          title="Chưa có khoản chi nào"
          hint="Bấm nút + để dán danh sách mua hàng và lưu cả đợt một lần."
        />
      ) : (
        <ul className="px-5 pb-5 pt-2">
          {rows.map((r) => (
            <li
              key={r.id}
              className="flex items-baseline gap-3 border-b border-border py-2.5 last:border-0"
            >
              <span className="num w-20 shrink-0 text-xs text-muted">{formatDate(r.date)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{r.description}</span>
                <span className="num block text-xs text-muted">
                  {r.itemCode} {r.itemName}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                {r.amount === null ? (
                  <Badge tone="warning">Chưa có giá</Badge>
                ) : (
                  <span
                    className={`num text-sm ${r.status === "UNPAID" ? "text-warning" : ""}`}
                  >
                    {formatVnd(r.amount)}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
