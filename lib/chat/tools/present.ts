/**
 * Cách một con số đi từ `lib/finance` sang cho model.
 *
 * Luôn đưa cả hai dạng: số thô để model so sánh, lớn hơn hay nhỏ hơn mà không
 * phải bóc dấu chấm; dạng đọc được để nó chép thẳng vào câu trả lời. Chỉ đưa
 * dạng thô thì model sẽ tự định dạng, mà nó định dạng sai kiểu Việt Nam khá
 * thường xuyên ("2,243,690,810" hoặc "2.24 tỷ").
 */
import { formatVnd } from "@/lib/format";

/** `2.243.690.810 ₫ (thô: 2243690810)` */
export function tien(v: bigint | null): string {
  if (v === null) return "chưa có giá";
  return `${formatVnd(v)} (thô: ${v.toString()})`;
}

/** Một dòng "Nhãn: giá trị" cho kết quả công cụ. */
export function dong(label: string, value: string): string {
  return `${label}: ${value}`;
}

/** `15/12/2026` từ chuỗi yyyy-mm-dd hoặc Date; `—` nếu trống. */
export function ngay(d: Date | string | null): string {
  if (d === null) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return "—";
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${date.getUTCFullYear()}`;
}

/** yyyy-mm-dd từ Date, để so sánh và để gửi lại cho tầng ghi. */
export function isoDate(d: Date | null): string | null {
  if (d === null || Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}
