import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Bảng sổ sách.
 *
 * Luật của bộ này:
 *  1. Dòng cách nhau bằng NÉT KẺ 1px, không bọc mỗi dòng vào một thẻ.
 *     Bọc thẻ thì mắt phải nhảy qua từng khung, không quét dọc được cột
 *     tiền — mà quét dọc cột tiền mới là việc người ta mở bảng ra để làm.
 *  2. Cột tiền luôn `num` + căn phải, nên hàng đơn vị thẳng cột.
 *  3. Dòng tổng có nét đậm phía trên (lối kế toán), không tô nền.
 *  4. Màn hẹp KHÔNG cuộn ngang. Cột phụ ẩn đi bằng `hideBelow`, phần
 *     thông tin bị ẩn chui xuống dòng `meta` ngay dưới ô chính — bảng
 *     vẫn là bảng, cột tiền vẫn thẳng một mép phải.
 */

const HIDE: Record<"sm" | "md" | "lg", string> = {
  sm: "max-sm:hidden",
  md: "max-md:hidden",
  lg: "max-lg:hidden",
};

export function Table({
  caption,
  children,
  className,
}: {
  /** Bắt buộc với bảng dữ liệu: trình đọc màn hình cần biết bảng này là gì. */
  caption: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <table className={cn("w-full border-collapse text-sm", className)}>
      <caption className="sr-only">{caption}</caption>
      {children}
    </table>
  );
}

export function THead({ children }: { children: ReactNode }) {
  return (
    <thead>
      <tr>{children}</tr>
    </thead>
  );
}

export function Th({
  children,
  num,
  alignLeft,
  hideBelow,
  className,
  scope = "col",
  width,
}: {
  children?: ReactNode;
  num?: boolean;
  /** Cột số nhưng căn trái (ngày tháng, mã) — nhãn và ô phải khớp nhau. */
  alignLeft?: boolean;
  hideBelow?: "sm" | "md" | "lg";
  className?: string;
  scope?: "col" | "row";
  width?: string;
}) {
  return (
    <th
      scope={scope}
      style={width ? { width } : undefined}
      className={cn(
        "label-tech border-b border-rule pb-1.5 align-bottom",
        num && !alignLeft ? "text-right" : "text-left",
        // Nhãn cột luôn là font CHỮ, kể cả cột tiền: nó là một nhãn,
        // không phải một con số.
        "txt",
        hideBelow && HIDE[hideBelow],
        className,
      )}
    >
      {children}
    </th>
  );
}

export function TBody({ children }: { children: ReactNode }) {
  return <tbody>{children}</tbody>;
}

export function Tr({
  children,
  className,
  total,
}: {
  children: ReactNode;
  className?: string;
  /** Dòng tổng: nét đậm phía trên, chữ đậm. */
  total?: boolean;
}) {
  return (
    <tr
      className={cn(
        total
          ? "[&>td]:rule-total [&>th]:rule-total [&>td]:font-semibold [&>th]:font-semibold"
          : "[&>td]:border-b [&>td]:border-border [&>th]:border-b [&>th]:border-border",
        className,
      )}
    >
      {children}
    </tr>
  );
}

export function Td({
  children,
  num,
  alignLeft,
  hideBelow,
  className,
  /** Dòng chú thích nhỏ ngay dưới ô — nơi chứa cột bị ẩn ở màn hẹp. */
  meta,
  /** Ô mang tên dòng: đậm hơn, và là `th scope=row` cho trình đọc màn hình. */
  head,
  colSpan,
}: {
  children?: ReactNode;
  num?: boolean;
  /** Cột số nhưng căn trái (ngày tháng, mã). Phải khớp với `Th` cùng cột. */
  alignLeft?: boolean;
  hideBelow?: "sm" | "md" | "lg";
  className?: string;
  meta?: ReactNode;
  head?: boolean;
  colSpan?: number;
}) {
  const Cell = head ? "th" : "td";
  return (
    <Cell
      scope={head ? "row" : undefined}
      colSpan={colSpan}
      className={cn(
        "py-2.5 align-top",
        // Căn lề quyết định đúng một chỗ: trộn `text-left` vào className
        // không ăn thua, vì thứ tự thắng thua là thứ tự trong file CSS
        // sinh ra chứ không phải thứ tự chữ trong thuộc tính class.
        num ? "num whitespace-nowrap" : "txt",
        num && !alignLeft ? "text-right" : "text-left",
        head ? "font-medium" : "font-normal",
        hideBelow && HIDE[hideBelow],
        className,
      )}
    >
      {children}
      {meta ? <span className="mt-0.5 block text-xs text-muted">{meta}</span> : null}
    </Cell>
  );
}

export function TFoot({ children }: { children: ReactNode }) {
  return <tfoot>{children}</tfoot>;
}
