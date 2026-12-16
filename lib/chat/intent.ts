/**
 * Câu này là kể một khoản chi, hay là hỏi/nhờ sửa sổ?
 *
 * Phải tách được hai thứ đó TRƯỚC khi đụng tới bộ phân tích, vì bộ phân tích
 * cố ghép mọi dòng thành khoản chi: đưa "sửa khoản đèn thành 3 triệu" cho nó
 * thì nó dựng ra một khoản chi đèn 3 triệu mới toanh — đúng cái sai mà app này
 * sinh ra để tránh.
 *
 * Đây là bộ lọc bằng từ khoá, cố tình giữ hẹp: nghi ngờ thì để câu đi theo
 * đường cũ (ghi sổ), vì đường cũ luôn kết thúc bằng một thẻ xác nhận người dùng
 * nhìn thấy. Đoán nhầm sang đường trợ lý thì câu kể chi bị trả lời suông, người
 * dùng phải gõ lại — khó chịu nhưng không sai số.
 */
import { looksConversational } from "./parser-pass";

/** Nhờ sửa sổ: "ghi nhầm rồi", "sửa lại cái đèn", "xoá khoản đó đi". */
const SUA =
  /\b(sửa|sua|chỉnh|đính chính|ghi nhầm|bị nhầm|nhầm rồi|sai rồi|xoá|xóa|đổi lại|đổi thành|cập nhật)\b/i;

/** Hỏi về số: "còn bao nhiêu", "có vượt ngân sách không". */
const HOI =
  /\b(bao nhiêu|còn lại|vượt|ngân sách|dự báo|công nợ|tình hình|sao rồi|thống kê|báo cáo|tiêu hết|đã tiêu|chưa có giá)\b/i;

/**
 * True = đưa cho trợ lý có công cụ. False = đi đường ghi sổ như cũ.
 */
export function hoiTroLy(text: string): boolean {
  const clean = text.trim();
  if (clean === "") return false;
  return SUA.test(clean) || HOI.test(clean) || looksConversational(clean);
}
