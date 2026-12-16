/**
 * Biến thứ model đọc được thành thẻ xác nhận — và kiểm lại nó.
 *
 * Tách khỏi phần gọi API để test được mà không cần mạng, nhưng lý do chính
 * giống `lib/chat/map-draft.ts`: đây mới là chỗ chặn sai sót. Model có thể trả
 * về số tiền vô lý hoặc ngày sai định dạng, và không chỗ nào trong app được
 * tin thẳng giá trị ấy.
 *
 * Phần đoán hạng mục KHÔNG viết lại ở đây: nội dung chuyển khoản được đẩy qua
 * đúng bộ phân tích của Nhập nhanh (`lib/parse/quick-add.ts`) — bộ đã hiểu
 * "cọc", "tạm tính" và đoán hạng mục từ 307 từ khoá đã học. Hai bộ đoán song
 * song là hai bộ sẽ lệch nhau theo thời gian.
 */
import type { RefData } from "@/lib/dto";
import { fold } from "@/lib/text";
import { makeGuesser, parseLine } from "@/lib/parse/quick-add";
import type { RawReceipt, ReceiptDraft } from "./types";

/** Trên một nghìn tỷ cho một lần chuyển khoản thì chắc chắn là đọc nhầm. */
const MAX_AMOUNT = 1_000_000_000_000;

/**
 * Những chữ xuất hiện trong gần như mọi nội dung chuyển khoản nên chẳng nói
 * lên điều gì. Bỏ chúng đi mà không còn chữ nào thì nội dung là chung chung.
 */
const NOISE_RE =
  /\b(ck|tt|ft|ib|ibft|napas|citad|ref|trace|vcb|tcb|mb|mbb|acb|bidv|vtb|tpb|vpb|ocb|shb|msb|hdb|vib|scb|momo|zalopay|vietcombank|techcombank|vietinbank|agribank|sacombank|chuyen|tien|khoan|thanh|toan|giao|dich|noi|dung|den|tu|cho|stk|tk|ma|so|luc|ngay|vnd|vn)\b/gu;

function noteIsGeneric(note: string): boolean {
  const left = fold(note)
    .replace(NOISE_RE, " ")
    .replace(/[^a-z\s]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  return left.length < 3;
}

export function toReceiptDraft(raw: RawReceipt, ref: RefData): ReceiptDraft {
  const warnings: string[] = [];

  if (!raw.isReceipt) {
    warnings.push("Ảnh này trông không giống biên lai chuyển khoản — kiểm lại giúp nhé");
  }

  // Số tiền: chỉ nhận số nguyên dương hợp lý. Gặp giá trị lạ thì ĐỂ TRỐNG chứ
  // không làm tròn hay cắt bớt — mục 7 đặt "đúng số là ưu tiên số 1", mà thà
  // bắt chủ nhà gõ lại còn hơn ghi một con số không ai kiểm.
  let amount: string | null = null;
  if (raw.amountVnd !== null) {
    if (Number.isInteger(raw.amountVnd) && raw.amountVnd > 0 && raw.amountVnd < MAX_AMOUNT) {
      amount = BigInt(raw.amountVnd).toString();
    } else {
      warnings.push("Số tiền đọc ra không hợp lệ — nhập tay giúp nhé");
    }
  } else {
    warnings.push("Không đọc được số tiền trên ảnh — nhập tay giúp nhé");
  }

  const note = raw.transferNote?.trim() ?? "";
  const generic = note === "" || noteIsGeneric(note);

  // Đẩy nội dung chuyển khoản qua bộ phân tích của Nhập nhanh. Số tiền mà bộ
  // này dò ra bị BỎ QUA: số trên biên lai là thứ đọc chắc chắn nhất, còn con
  // số lẫn trong nội dung ("CK 2 trieu tien son") chỉ là chữ người ta gõ tay.
  const guess = makeGuesser(ref.rules, ref.items);
  const parsed = note === "" ? null : parseLine(note, 0, { guessItem: guess });

  const guessedId = parsed?.itemId ?? null;
  const item = guessedId === null ? null : (ref.items.find((i) => i.id === guessedId) ?? null);

  if (generic) {
    warnings.push("Nội dung chuyển khoản chung chung — chọn hạng mục và sửa diễn giải giúp nhé");
  } else if (item === null) {
    warnings.push("Chưa đoán được hạng mục từ nội dung chuyển khoản — chọn giúp nhé");
  }

  const description = generic || parsed === null ? "Chuyển khoản ngân hàng" : parsed.description;

  const date =
    raw.transferDate !== null && /^\d{4}-\d{2}-\d{2}$/.test(raw.transferDate)
      ? raw.transferDate
      : null;

  return {
    description,
    amount,
    transferNote: note === "" ? null : note,
    date,
    itemId: item?.id ?? null,
    itemLabel: item === null ? null : `${item.code} ${item.name}`,
    // Biên lai chuyển khoản nghĩa là tiền đã đi khỏi tài khoản, nên luôn là đã
    // trả. Chỉ "cọc"/"tạm tính" trong nội dung mới là thứ cần giữ lại.
    isDeposit: parsed?.isDeposit ?? false,
    isEstimate: parsed?.isEstimate ?? false,
    needsItemChoice: item === null,
    warnings,
  };
}
