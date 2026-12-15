import Link from "next/link";
import { Card, CardHeader } from "@/components/ui/card";
import { Empty } from "@/components/ui/empty";
import { Icon, type IconName } from "@/components/ui/icon";
import type { Alert } from "@/lib/finance/alerts";

/**
 * Mức cảnh báo phân biệt bằng HÌNH trước, màu sau: tam giác / tròn chấm
 * than / tròn chữ i. Trước đây ba mức chỉ khác nhau ở màu của một chấm
 * tròn — người mù màu không phân biệt được, mà in ra giấy đen trắng thì
 * cả ba thành một.
 */
const TONE: Record<Alert["level"], { icon: IconName; color: string; label: string }> = {
  danger: { icon: "alert", color: "text-danger", label: "Nghiêm trọng" },
  warning: { icon: "warn", color: "text-warning", label: "Cần để ý" },
  info: { icon: "info", color: "text-muted", label: "Thông tin" },
};

export function AlertsCard({ alerts }: { alerts: Alert[] }) {
  return (
    <Card>
      <CardHeader
        title="Cần chú ý"
        subtitle={alerts.length > 0 ? `${alerts.length} việc` : undefined}
      />
      {alerts.length === 0 ? (
        <Empty
          title="Chưa có gì đáng lo"
          hint="Không có mục vượt dự toán hay khoản nào thiếu giá."
        />
      ) : (
        <ul className="px-4 py-1 md:px-5">
          {alerts.map((a) => (
            <li key={a.id} className="border-b border-border last:border-0">
              <Link
                href={a.href}
                className="group flex min-h-11 items-start gap-2.5 py-2.5 transition-colors"
              >
                <span className={`mt-px shrink-0 ${TONE[a.level].color}`}>
                  <Icon name={TONE[a.level].icon} size={17} />
                </span>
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
