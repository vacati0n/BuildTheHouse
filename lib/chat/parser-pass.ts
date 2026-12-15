/**
 * Lượt 1 — bộ phân tích sẵn có.
 *
 * Nó đã hiểu "đèn ốp trần 2.500.000", "foam 450k", "1tr1", "250" (=250.000),
 * "chưa trả", "tạm tính", "cọc", và đoán hạng mục từ 307 từ khoá học được từ sổ
 * chi thật. Câu nào nó hiểu trọn thì khỏi gọi Claude: nhanh hơn, không tốn tiền,
 * mất mạng vẫn chạy, và quan trọng nhất là kết quả luôn giống nhau.
 */
import { makeGuesser, parseQuickAdd, type ParsedLine } from "@/lib/parse/quick-add";
import type { RefData } from "@/lib/dto";
import type { ChatDraft } from "./types";

/**
 * Câu có vẻ là trò chuyện chứ không phải liệt kê khoản chi.
 * Bộ phân tích sẽ cố ghép mọi dòng thành khoản chi, kể cả "chào bạn", nên phải
 * chặn trước những câu rõ ràng là hỏi han.
 */
const CONVERSATIONAL = /[?？]|^(chào|hi|hello|alo|ê|này)\b|\b(sao|thế nào|bao nhiêu|là gì|giúp|hướng dẫn|làm sao)\b/i;

export function looksConversational(text: string): boolean {
  return CONVERSATIONAL.test(text.trim());
}

/** Dòng này được hiểu trọn vẹn: có số tiền (hoặc cố ý chưa có giá) và có hạng mục. */
function fullyUnderstood(line: ParsedLine): boolean {
  if (line.itemId === null) return false;
  if (line.amount !== null) return true;
  // Không có số tiền thì chỉ chấp nhận khi người dùng nói rõ là chưa biết giá.
  return /chưa có giá|chưa biết giá|chưa báo giá/i.test(line.raw);
}

export interface ParserPass {
  drafts: ChatDraft[];
  /** Mọi dòng đều hiểu trọn — khỏi cần gọi Claude. */
  confident: boolean;
}

export function runParser(text: string, ref: RefData): ParserPass {
  if (looksConversational(text)) return { drafts: [], confident: false };

  const guess = makeGuesser(ref.rules, ref.items);
  const result = parseQuickAdd(text, { guessItem: guess });
  if (result.lines.length === 0) return { drafts: [], confident: false };

  const confident = result.lines.every(fullyUnderstood);
  const byId = new Map(ref.items.map((i) => [i.id, i]));

  const drafts = result.lines.map((line, i): ChatDraft => {
    const item = line.itemId === null ? null : (byId.get(line.itemId) ?? null);
    return {
      key: `p${i}`,
      description: line.description,
      amount: line.amount === null ? null : line.amount.toString(),
      itemId: item?.id ?? null,
      itemLabel: item === null ? null : `${item.code} ${item.name}`,
      vendorId: null,
      vendorLabel: null,
      status: line.status,
      isDeposit: line.isDeposit,
      isEstimate: line.isEstimate,
      date: null,
      note: null,
      source: "parser",
      // Chỉ nêu những chỗ phải đoán; cờ thuần thông tin thì bỏ qua.
      warnings: line.flags.filter((f) => f.ask).map((f) => f.message),
    };
  });

  return { drafts, confident };
}
