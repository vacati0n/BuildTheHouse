import Link from "next/link";
import { Card, CardHeader } from "@/components/ui/card";
import { Empty } from "@/components/ui/empty";
import type { Alert } from "@/lib/finance/alerts";

const TONE: Record<Alert["level"], { dot: string; label: string }> = {
  danger: { dot: "bg-danger", label: "Nghiêm trọng" },
  warning: { dot: "bg-warning", label: "Cần để ý" },
  info: { dot: "bg-muted", label: "Thông tin" },
};

export function AlertsCard({ alerts }: { alerts: Alert[] }) {
  return (
    <Card>
      <CardHeader
        title="Cần chú ý"
        subtitle={alerts.length > 0 ? `${alerts.length} việc` : undefined}
      />
      {alerts.length === 0 ? (
        <Empty title="Chưa có gì đáng lo" hint="Không có mục vượt dự toán hay khoản nào thiếu giá." />
      ) : (
        <ul className="px-5 pb-5 pt-3">
          {alerts.map((a) => (
            <li key={a.id} className="border-b border-border py-3 last:border-0 last:pb-0">
              <Link href={a.href} className="group flex gap-3">
                <span
                  aria-hidden="true"
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${TONE[a.level].dot}`}
                />
                <span className="min-w-0">
                  <span className="sr-only">{TONE[a.level].label}: </span>
                  <span className="block text-sm font-medium group-hover:underline">{a.title}</span>
                  <span className="mt-0.5 block text-xs text-muted">{a.detail}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
