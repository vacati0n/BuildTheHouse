import { nfc } from "../text";

/**
 * Đọc số tiền viết tay tiếng Việt.
 *   252500 · 1.231.056 · 10 triệu · 10tr · 2tr5 · 1tr1 · 450k · 1,5 tỷ
 */

export type MoneyConfidence = "exact" | "assumed";

export interface MoneyMatch {
  amount: bigint;
  /** Đoạn văn bản đã khớp, để cắt khỏi diễn giải. */
  matched: string;
  confidence: MoneyConfidence;
  /** Giải thích khi phải đoán (vd. "250" hiểu là 250.000 ₫). */
  assumption?: string;
}

const BILLION = 1_000_000_000n;
const MILLION = 1_000_000n;
const THOUSAND = 1_000n;

/**
 * Ghép phần nguyên và phần lẻ về VND.
 *   scaled("2", "5", MILLION)  → 2.500.000   (viết "2tr5")
 *   scaled("2,5", undefined, MILLION) → 2.500.000
 *   scaled("1", "1", MILLION)  → 1.100.000   (viết "1tr1")
 */
function scaled(intPart: string, trailing: string | undefined, unit: bigint): bigint {
  let whole = intPart.trim();
  let frac = trailing;

  if (frac === undefined) {
    // Phần lẻ viết bằng dấu thập phân ngay trong phần nguyên: "2,5tr"
    const m = /^(\d+)[.,](\d{1,2})$/.exec(whole);
    if (m) {
      whole = m[1]!;
      frac = m[2]!;
    }
  }

  const digits = whole.replace(/[.,\s]/g, "");
  let value = BigInt(digits || "0") * unit;
  if (frac) {
    const pow = 10n ** BigInt(frac.length);
    value += (BigInt(frac) * unit) / pow;
  }
  return value;
}

function cleanInt(intPart: string): bigint {
  return BigInt(intPart.replace(/[.,\s]/g, "") || "0");
}

const UNIT_PATTERNS: { re: RegExp; unit: bigint }[] = [
  { re: /(\d+(?:[.,]\d{1,2})?)\s*(?:tỷ|tỉ|ty|ti)\s*(\d{1,3})?\s*$/iu, unit: BILLION },
  { re: /(\d+(?:[.,]\d{1,2})?)\s*(?:triệu|trieu|tr)\s*(\d{1,3})?\s*$/iu, unit: MILLION },
  { re: /(\d+(?:[.,]\d{1,2})?)\s*(?:nghìn|nghin|ngàn|ngan|k)\s*$/iu, unit: THOUSAND },
];

/** Dưới ngưỡng này, số trần không có đơn vị gần như chắc chắn là viết tắt của "nghìn". */
const ASSUME_THOUSAND_BELOW = 1_000n;
/** Trong khoảng này thì vẫn hiểu đúng mặt chữ nhưng đánh dấu để người dùng kiểm lại. */
const SUSPICIOUS_BELOW = 10_000n;

/**
 * Tìm số tiền ở CUỐI dòng (để không nhầm với số lượng ở đầu dòng).
 * Trả về null nếu không có số nào.
 */
export function findMoneyAtEnd(input: string): MoneyMatch | null {
  const text = nfc(input).replace(/[\s.,:;=\-–—]+$/u, "");
  if (!text) return null;

  for (const { re, unit } of UNIT_PATTERNS) {
    const m = re.exec(text);
    if (!m) continue;
    const amount = scaled(m[1]!, m[2], unit);
    if (amount <= 0n) continue;
    return { amount, matched: m[0]!, confidence: "exact" };
  }

  // Số trần, có thể có dấu phân cách nghìn: 252500 · 1.231.056 · 250
  const plain = /(\d[\d.,\s]*)\s*(?:đ|vnđ|vnd|₫)?\s*$/iu.exec(text);
  if (!plain) return null;
  const digits = plain[1]!.trim();
  if (!/\d/.test(digits)) return null;
  const raw = cleanInt(digits);
  if (raw <= 0n) return null;

  if (raw < ASSUME_THOUSAND_BELOW) {
    return {
      amount: raw * THOUSAND,
      matched: plain[0]!,
      confidence: "assumed",
      assumption: `"${digits}" hiểu là ${new Intl.NumberFormat("vi-VN").format(raw * THOUSAND)} ₫`,
    };
  }
  if (raw < SUSPICIOUS_BELOW) {
    return {
      amount: raw,
      matched: plain[0]!,
      confidence: "assumed",
      assumption: `Số nhỏ bất thường — kiểm tra lại có phải ${new Intl.NumberFormat("vi-VN").format(raw * THOUSAND)} ₫ không`,
    };
  }
  return { amount: raw, matched: plain[0]!, confidence: "exact" };
}

/** Đọc số tiền người dùng gõ vào một ô nhập (cả dòng là số tiền). */
export function parseMoneyInput(input: string): bigint | null {
  const t = nfc(input).trim();
  if (!t) return null;
  const m = findMoneyAtEnd(t);
  return m ? m.amount : null;
}
