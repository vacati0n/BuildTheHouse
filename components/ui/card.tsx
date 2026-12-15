import { cn } from "@/lib/cn";
import type { ReactNode } from "react";

/**
 * "Tờ giấy" — khối nội dung cơ bản.
 *
 * Không đổ bóng, không gradient, không viền phát sáng. Phân tách với nền
 * bằng đúng một viền 1px; bo 4px cho mềm góc chứ không để trông như thẻ
 * ứng dụng di động. Hover chỉ đậm viền lên một nấc, và chỉ khi cả tờ là
 * một liên kết bấm được.
 */
export function Card({
  className,
  children,
  hover,
  ...rest
}: { className?: string; children: ReactNode; hover?: boolean } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    /* min-w-0: ô lưới mặc định không co được nhỏ hơn nội dung của nó
       (`min-width:auto`), nên chỉ cần một biểu đồ Recharts bên trong là
       cả cột phình ra và trang cuộn ngang trên điện thoại. */
    <div className={cn("card flex min-w-0 flex-col", hover && "card-hover", className)} {...rest}>
      {children}
    </div>
  );
}

/**
 * Đầu tờ giấy. Tiêu đề nằm trên một nét kẻ chạy hết bề ngang — giống
 * đầu một bảng dự toán, nên mắt biết ngay phần nào thuộc về phần nào mà
 * không cần tô nền hay đổ bóng.
 */
export function CardHeader({
  title,
  subtitle,
  action,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-start justify-between gap-3 border-b border-border px-4 py-3 md:px-5",
        className,
      )}
    >
      <div className="min-w-0">
        <h2 className="text-sm font-semibold">{title}</h2>
        {subtitle ? <p className="mt-0.5 text-xs text-muted">{subtitle}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function CardBody({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("min-w-0 px-4 py-4 md:px-5", className)}>{children}</div>;
}

/** Chân tờ giấy: liên kết "xem tất cả", tổng phụ, nút phụ. */
export function CardFoot({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        "mt-auto flex items-center justify-between gap-3 border-t border-border px-4 py-2.5 md:px-5",
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * Tiêu đề một mảng của trang (không phải của tờ giấy). Nhãn nhỏ, giãn
 * chữ, kèm nét kẻ kéo dài hết phần còn lại — lối chia mục của bản vẽ kỹ
 * thuật, tốn 20px chiều cao thay vì một khối tiêu đề to.
 */
export function SectionTitle({
  children,
  action,
  className,
  id,
}: {
  children: ReactNode;
  action?: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <div className={cn("mb-3 flex items-center gap-3", className)}>
      <h2 id={id} className="label-tech shrink-0">
        {children}
      </h2>
      <span aria-hidden="true" className="h-px flex-1 bg-border" />
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
