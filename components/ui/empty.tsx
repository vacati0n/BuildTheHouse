import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Trạng thái rỗng. Không minh hoạ, không icon trong vòng tròn nền nhạt —
 * chỉ một câu nói rõ đang thiếu gì và một việc để làm tiếp. Trạng thái
 * rỗng là chỗ người ta bị kẹt, không phải chỗ để trang trí.
 */
export function Empty({
  title,
  hint,
  action,
  className,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-1.5 px-6 py-10 text-center",
        className,
      )}
    >
      <p className="text-sm font-medium text-ink">{title}</p>
      {hint ? <p className="max-w-sm text-xs text-muted">{hint}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/** Khung xương khi chờ dữ liệu. Nhấp nháy độ mờ, không chạy vệt sáng. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className ?? "h-4 w-full")} />;
}
