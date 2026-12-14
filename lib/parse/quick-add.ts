import { nfc, fold } from "../text";
import { findMoneyAtEnd, type MoneyMatch } from "./money";

/**
 * Nhập nhanh (mục 6.2) — dán nhiều dòng, mỗi dòng thành một khoản chi.
 * Không chạm DB: đoán hạng mục nhận vào qua `guessItem`.
 */

export type LineFlagCode =
  | "NO_PRICE"
  | "UNPAID"
  | "DEPOSIT"
  | "ESTIMATE"
  | "ASSUMED_AMOUNT"
  | "NO_AMOUNT"
  | "NO_ITEM";

export interface LineFlag {
  code: LineFlagCode;
  message: string;
  /** true = cần người dùng xác nhận trước khi lưu. */
  ask: boolean;
}

export interface ParsedLine {
  index: number;
  raw: string;
  description: string;
  qty: number | null;
  amount: bigint | null;
  status: "PAID" | "UNPAID";
  isDeposit: boolean;
  isEstimate: boolean;
  itemId: string | null;
  itemConfidence: number;
  flags: LineFlag[];
}

export interface ParseOptions {
  /** Đoán hạng mục từ KeywordRule + lịch sử. */
  guessItem?: (description: string) => { itemId: string; score: number } | null;
}

const NO_PRICE_RE =
  /(chưa\s*(có|biết)\s*(giá|số|tiền)|chưa\s*báo\s*(giá|số)|chưa\s*chốt\s*(giá|số|tiền)|không\s*rõ\s*giá)/iu;
const UNPAID_RE =
  /(chưa\s*(thanh\s*toán|tt|trả)|còn\s*nợ|\bnợ\b|ghi\s*sổ|chịu\s*tiền)/iu;
const DEPOSIT_RE = /(\bcọc\b|đặt\s*cọc|tiền\s*cọc)/iu;
const ESTIMATE_RE = /(tạm\s*tính|ước\s*tính|tạm\s*ước)/iu;
const QTY_RE = /^(\d{1,4})\s+(?=\p{L})/u;

/** Tách một dòng dán vào thành khoản chi. */
export function parseLine(raw: string, index: number, opts: ParseOptions = {}): ParsedLine {
  const text = nfc(raw).trim();
  const flags: LineFlag[] = [];

  const noPrice = NO_PRICE_RE.test(text);
  const isDeposit = DEPOSIT_RE.test(text);
  const isEstimate = ESTIMATE_RE.test(text);

  // Số tiền có thể đứng trước các cụm trạng thái ("… 13.740.000 chưa trả"),
  // nên bỏ các cụm đó ra trước khi dò số ở cuối dòng.
  const forMoney = text
    .replace(NO_PRICE_RE, " ")
    .replace(UNPAID_RE, " ")
    .replace(ESTIMATE_RE, " ")
    .replace(/\s+/gu, " ")
    .trim();

  const money: MoneyMatch | null = noPrice ? null : findMoneyAtEnd(forMoney);

  // Cắt đúng đoạn số tiền khỏi dòng gốc, giữ nguyên phần chữ người dùng đã viết.
  let description = text;
  if (money) {
    const token = money.matched.trim();
    const at = description.lastIndexOf(token);
    if (at >= 0) description = description.slice(0, at) + description.slice(at + token.length);
  }
  description = description.replace(/[\s.,:;=\-–—]+$/u, "").replace(/\s+/gu, " ").trim();
  if (!description) description = text.trim();

  // Số lượng ở đầu dòng: "2 foam đen : 294000"
  const qtyMatch = QTY_RE.exec(description);
  const qty = qtyMatch ? Number(qtyMatch[1]) : null;

  let status: "PAID" | "UNPAID" = "PAID";
  if (noPrice) {
    status = "UNPAID";
    flags.push({
      code: "NO_PRICE",
      message: "Chưa có giá — không cộng vào bất kỳ tổng nào",
      ask: false,
    });
  } else if (UNPAID_RE.test(text)) {
    status = "UNPAID";
    flags.push({ code: "UNPAID", message: "Chưa thanh toán → vào công nợ", ask: false });
  }

  if (!noPrice && !money) {
    status = "UNPAID";
    flags.push({
      code: "NO_AMOUNT",
      message: "Không tìm thấy số tiền — để trống coi như chưa có giá",
      ask: true,
    });
  }

  if (money?.confidence === "assumed") {
    flags.push({
      code: "ASSUMED_AMOUNT",
      message: money.assumption ?? "Số tiền phải đoán — kiểm tra lại",
      ask: true,
    });
  }

  if (isDeposit) flags.push({ code: "DEPOSIT", message: "Tiền cọc", ask: false });
  if (isEstimate) flags.push({ code: "ESTIMATE", message: "Tạm tính", ask: false });

  const guess = opts.guessItem?.(description) ?? null;
  if (!guess) {
    flags.push({ code: "NO_ITEM", message: "Chưa đoán được hạng mục — chọn giúp", ask: true });
  }

  return {
    index,
    raw: text,
    description,
    qty,
    amount: money?.amount ?? null,
    status,
    isDeposit,
    isEstimate,
    itemId: guess?.itemId ?? null,
    itemConfidence: guess?.score ?? 0,
    flags,
  };
}

export interface ParseResult {
  lines: ParsedLine[];
  /** Tổng đợt này — chỉ cộng các dòng đã có giá. */
  total: bigint;
  pendingPriceCount: number;
  needsAttention: number;
}

export function parseQuickAdd(input: string, opts: ParseOptions = {}): ParseResult {
  const lines = nfc(input)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .map((l, i) => parseLine(l, i, opts));

  let total = 0n;
  let pendingPriceCount = 0;
  for (const l of lines) {
    if (l.amount === null) pendingPriceCount += 1;
    else total += l.amount;
  }

  return {
    lines,
    total,
    pendingPriceCount,
    needsAttention: lines.filter((l) => l.flags.some((f) => f.ask)).length,
  };
}

/**
 * Đoán hạng mục từ danh sách từ khoá đã học (KeywordRule) và tên mục.
 * Dùng chung cho server action và preview phía client.
 */
export function makeGuesser(
  rules: { keyword: string; itemId: string; hits: number }[],
  items: { id: string; name: string; code: string }[],
): (description: string) => { itemId: string; score: number } | null {
  const byKeyword = new Map<string, { itemId: string; hits: number }>();
  for (const r of rules) {
    const key = fold(r.keyword);
    const cur = byKeyword.get(key);
    if (!cur || r.hits > cur.hits) byKeyword.set(key, { itemId: r.itemId, hits: r.hits });
  }
  const foldedItems = items.map((i) => ({ ...i, folded: fold(i.name) }));

  return (description: string) => {
    const hay = fold(description);
    if (!hay) return null;
    const scores = new Map<string, number>();
    const bump = (itemId: string, by: number) =>
      scores.set(itemId, (scores.get(itemId) ?? 0) + by);

    for (const [keyword, rule] of byKeyword) {
      if (keyword.length < 3) continue;
      if (hay.includes(keyword)) {
        // Từ khoá dài và gặp nhiều lần thì đáng tin hơn.
        bump(rule.itemId, keyword.length * (1 + Math.min(rule.hits, 5)));
      }
    }
    for (const item of foldedItems) {
      if (item.folded.length >= 4 && hay.includes(item.folded)) bump(item.id, 40);
    }

    let best: { itemId: string; score: number } | null = null;
    for (const [itemId, score] of scores) {
      if (!best || score > best.score) best = { itemId, score };
    }
    return best && best.score >= 6 ? best : null;
  };
}
