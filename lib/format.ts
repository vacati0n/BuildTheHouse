/**
 * Định dạng số & ngày theo mục 8 của REQUIREMENTS.md.
 * Không phụ thuộc React — dùng được cả ở server, client và test.
 */

export type Amount = bigint | number | null | undefined;

function toNumber(v: Amount): number | null {
  if (v === null || v === undefined) return null;
  return typeof v === "bigint" ? Number(v) : v;
}

/** `2.243.690.810 ₫` */
export function formatVnd(v: Amount, opts?: { sign?: boolean }): string {
  const n = toNumber(v);
  if (n === null) return "—";
  const abs = Math.abs(n);
  const body = new Intl.NumberFormat("vi-VN").format(abs) + " \u20AB";
  if (n < 0) return "\u2212" + body;
  if (opts?.sign && n > 0) return "+" + body;
  return body;
}

/** `2.243.690.810` (không có ký hiệu tiền) */
export function formatNumber(v: Amount): string {
  const n = toNumber(v);
  if (n === null) return "—";
  return new Intl.NumberFormat("vi-VN").format(n);
}

/** Rút gọn cho thẻ KPI / biểu đồ: `2,24 tỷ`, `256,3 tr`, `950 k`, `0` */
export function formatShort(v: Amount): string {
  const n = toNumber(v);
  if (n === null) return "—";
  const neg = n < 0;
  const abs = Math.abs(n);
  let out: string;
  if (abs >= 1_000_000_000) out = trim(abs / 1_000_000_000, 2) + " tỷ";
  else if (abs >= 1_000_000) out = trim(abs / 1_000_000, 1) + " tr";
  else if (abs >= 1_000) out = trim(abs / 1_000, 0) + " k";
  else out = trim(abs, 0);
  return neg ? "\u2212" + out : out;
}

function trim(n: number, decimals: number): string {
  const fixed = n.toFixed(decimals);
  const cleaned = decimals > 0 ? fixed.replace(/\.?0+$/, "") : fixed;
  return cleaned.replace(".", ",");
}

/** `89,75%` */
export function formatPct(ratio: number | null | undefined, decimals = 1): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return "—";
  return (ratio * 100).toFixed(decimals).replace(".", ",") + "%";
}

/** `15/12/2026` */
export function formatDate(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return "—";
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${date.getUTCFullYear()}`;
}

/** `15/12/2026 14:03` */
export function formatDateTime(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return "—";
  const hh = String(date.getHours()).padStart(2, "0");
  const mi = String(date.getMinutes()).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${date.getFullYear()} ${hh}:${mi}`;
}

/** Cho input type=date */
export function toDateInput(d: Date | string | null | undefined): string {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

/**
 * Chênh lệch so với ngân sách: âm = vượt.
 * Luôn kèm CHỮ, không chỉ dựa vào màu (accessibility).
 */
export function formatGap(gap: Amount): { text: string; tone: "ok" | "over" } {
  const n = toNumber(gap);
  if (n === null) return { text: "—", tone: "ok" };
  if (n < 0) return { text: "Vượt " + formatShort(Math.abs(n)), tone: "over" };
  return { text: "Dư " + formatShort(n), tone: "ok" };
}
