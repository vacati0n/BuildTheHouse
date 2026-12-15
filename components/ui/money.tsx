import { cn } from "@/lib/cn";
import { formatShort, formatVnd, type Amount } from "@/lib/format";

/**
 * Bốn trạng thái của một con số tiền, theo đúng quy ước trong DESIGN.md.
 * Mỗi trạng thái có một dấu hiệu KHÔNG phải màu đi kèm, để người mù màu
 * và bản in đen trắng vẫn đọc đúng:
 *
 *   settled   đã chốt    — không dấu hiệu gì thêm
 *   unpaid    chưa trả   — màu hổ phách, luôn kèm chữ "Chưa trả" ở gần
 *   over      vượt       — màu đỏ, luôn kèm chữ "Vượt" hoặc dấu −
 *   estimate  tạm tính   — in nghiêng, gạch chân đứt nét, tiền tố ≈
 */
export type MoneyState = "settled" | "unpaid" | "over" | "estimate";

const STATE_CLASS: Record<MoneyState, string> = {
  settled: "num-settled",
  unpaid: "num-unpaid",
  over: "num-over",
  estimate: "num-est",
};

/** Người đọc màn hình nghe được trạng thái, không chỉ nhìn thấy màu. */
const STATE_SR: Record<MoneyState, string | null> = {
  settled: null,
  unpaid: "chưa trả",
  over: "vượt",
  estimate: "tạm tính",
};

/**
 * Một con số tiền. Luôn `tabular-nums`, luôn căn phải khi nằm trong cột.
 *
 * `short` dùng cho thẻ KPI và biểu đồ (`2,24 tỷ`); mọi chỗ còn lại dùng
 * số đầy đủ, vì mục 7 REQUIREMENTS đặt "đúng số" lên trên hết và số rút
 * gọn thì không soát sổ được.
 */
export function Money({
  value,
  short,
  state = "settled",
  className,
  sign,
}: {
  value: Amount;
  short?: boolean;
  state?: MoneyState;
  className?: string;
  /** Hiện dấu + cho số dương (chênh lệch, điều chỉnh). */
  sign?: boolean;
}) {
  if (value === null || value === undefined) {
    return (
      <span className={cn("num tabular-nums text-muted", className)}>
        <span aria-hidden="true">—</span>
        <span className="sr-only">chưa có giá</span>
      </span>
    );
  }

  const text = short ? formatShort(value) : formatVnd(value, { sign });
  const sr = STATE_SR[state];

  return (
    <span
      className={cn("num whitespace-nowrap", STATE_CLASS[state], className)}
      // Số rút gọn mất chữ số; giữ số đầy đủ trong title để rê chuột là soát được.
      title={short ? formatVnd(value) : undefined}
    >
      {state === "estimate" ? <span aria-hidden="true">≈</span> : null}
      {short ? (
        <>
          <span aria-hidden="true">{text}</span>
          <span className="sr-only">{formatVnd(value)}</span>
        </>
      ) : (
        text
      )}
      {sr ? <span className="sr-only"> ({sr})</span> : null}
    </span>
  );
}

/**
 * Con số lớn của thẻ KPI. Hai tầng có chủ ý:
 * tầng trên rút gọn để liếc một cái là thấy ngoài công trường, tầng dưới
 * đầy đủ từng đồng để tối về ngồi soát. Trước đây chỉ có tầng rút gọn,
 * muốn biết số thật phải rê chuột — trên điện thoại thì không rê được.
 */
export function Figure({
  value,
  state = "settled",
  className,
}: {
  value: Amount;
  state?: MoneyState;
  className?: string;
}) {
  const full = formatVnd(value);
  return (
    <span className={cn("block", className)}>
      <span
        className={cn(
          "num block text-[1.75rem] leading-[1.1] font-semibold tracking-[-0.03em] sm:text-[2.125rem]",
          STATE_CLASS[state],
        )}
      >
        <span aria-hidden="true">{formatShort(value)}</span>
        <span className="sr-only">{full}</span>
      </span>
      <span className="num mt-1 block text-xs text-muted" aria-hidden="true">
        {full}
      </span>
    </span>
  );
}
