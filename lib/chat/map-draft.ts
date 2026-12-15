/**
 * Chuyển câu trả lời của Claude thành thẻ xác nhận — và kiểm tra lại nó.
 *
 * Tách khỏi phần gọi API để test được mà không cần mạng, nhưng lý do chính là:
 * đây mới là chỗ chặn sai sót. Model có thể trả về số tiền vô lý, mã hạng mục
 * không tồn tại hay tên nhà cung cấp lạ. Không chỗ nào trong app được tin thẳng
 * những giá trị ấy.
 */
import type { RefData } from "@/lib/dto";
import { fold } from "@/lib/text";
import type { ChatDraft } from "./types";

/** Trên một nghìn tỷ đồng cho một khoản chi lẻ thì chắc chắn là model đọc nhầm. */
const MAX_AMOUNT = 1_000_000_000_000;

export interface RawDraft {
  description: string;
  amountVnd: number | null;
  itemCode: string | null;
  vendorName: string | null;
  status: "PAID" | "UNPAID";
  isDeposit: boolean;
  isEstimate: boolean;
  date: string | null;
  note: string | null;
}

export function toDraft(raw: RawDraft, i: number, ref: RefData): ChatDraft | null {
  const description = raw.description.trim();
  if (description === "") return null;

  const warnings: string[] = [];

  // Số tiền: chỉ nhận số nguyên dương hợp lý. Gặp giá trị lạ thì BỎ TRỐNG chứ
  // không làm tròn hay cắt bớt — thà bắt người dùng gõ lại còn hơn ghi sai.
  let amount: string | null = null;
  if (raw.amountVnd !== null) {
    if (
      Number.isInteger(raw.amountVnd) &&
      raw.amountVnd > 0 &&
      raw.amountVnd < MAX_AMOUNT
    ) {
      amount = BigInt(raw.amountVnd).toString();
    } else {
      warnings.push("Mình đọc không ra số tiền — nhập tay giúp nhé");
    }
  }

  // Hạng mục: phải khớp mã có thật. Không khớp thì để trống, người dùng chọn.
  const item =
    raw.itemCode === null
      ? null
      : (ref.items.find((x) => x.code === raw.itemCode) ??
        ref.items.find((x) => fold(x.name) === fold(raw.itemCode ?? "")) ??
        null);
  if (raw.itemCode !== null && item === null) {
    warnings.push("Chưa khớp được hạng mục — chọn giúp mình");
  }

  // Nhà cung cấp: chỉ nối với tên đã có trong sổ, không tự tạo mới. Một cái tên
  // gõ sai sẽ đẻ ra nhà cung cấp rác và làm công nợ sai.
  const vendor =
    raw.vendorName === null
      ? null
      : (ref.vendors.find((v) => fold(v.name) === fold(raw.vendorName ?? "")) ?? null);
  if (raw.vendorName !== null && vendor === null) {
    warnings.push(`Chưa có nhà cung cấp "${raw.vendorName}" trong sổ`);
  }

  const date = raw.date !== null && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : null;

  return {
    key: `c${i}`,
    description,
    amount,
    itemId: item?.id ?? null,
    itemLabel: item === null ? null : `${item.code} ${item.name}`,
    vendorId: vendor?.id ?? null,
    vendorLabel: vendor?.name ?? null,
    // Chưa có giá thì luôn là chưa thanh toán, giống quy tắc của sổ chi.
    status: amount === null ? "UNPAID" : raw.status,
    isDeposit: raw.isDeposit,
    isEstimate: raw.isEstimate,
    date,
    note: raw.note,
    source: "claude",
    warnings,
  };
}
