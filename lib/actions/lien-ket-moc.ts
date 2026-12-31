/**
 * Quy về đâu: một khoản chi thuộc mốc thanh toán nào, hay phát sinh nào.
 *
 * Vì sao cần file này. Hợp đồng trong app có hai kiểu:
 *
 *   - **Gắn thẳng một hạng mục** (`Contract.itemId`). Mọi khoản chi của hạng
 *     mục đó tự thuộc hợp đồng — `amountTowardsContract()` trong
 *     `lib/finance/contracts.ts` nhận chúng ở nhánh cuối.
 *   - **Gắn một nhóm** (`Contract.groupId`, `itemId` rỗng), như HĐ trọn gói
 *     thầu chính. Hợp đồng kiểu này **chỉ nhận khoản chi có liên kết rõ
 *     ràng** — `milestoneId`, `variationId`, hoặc bảng phân bổ. Cố ý như vậy
 *     để không tính trùng với các hạng mục con của nhóm.
 *
 * Hệ quả, và đó là lỗi đã xảy ra thật ngày 2026-12-31: chủ nhà nhập "tạm ứng
 * nhà thầu giai đoạn 10 – 161 tr" bằng ô nhập nhanh. Khoản chi vào đúng hạng
 * mục 2.10, đúng nhà thầu — nhưng không mang `milestoneId`, nên hợp đồng cấp
 * nhóm **không nhận**, và mốc "Tạm ứng giai đoạn 10" vẫn hiện "đợt tiếp theo".
 * 161 triệu nằm trong sổ mà không thuộc về đâu cả. Trên cùng màn hình ấy,
 * khoản 55 tr nhập cùng lúc cho HĐ nội thất lại lên số ngay, vì hợp đồng đó
 * gắn thẳng hạng mục — hai đường khác nhau cho cùng một thao tác.
 *
 * Bốn trong năm đường ghi khoản chi (nhập nhanh, form sổ chi, đọc ảnh chuyển
 * khoản, trợ lý) không có ô chọn mốc. Bắt người dùng nhớ sang trang hợp đồng
 * mỗi lần là cách sửa sẽ hỏng lại ngay lần sau.
 *
 * Nên app tự suy ra — nhưng **chỉ khi không có gì để đoán**: một hạng mục ứng
 * với đúng MỘT mốc thì liên kết là duy nhất, không phải phỏng đoán. Hai mốc
 * trở lên thì để trống, vì đoán sai nghĩa là tiền ghi vào nhầm đợt, và sai số
 * thì tệ hơn thiếu liên kết.
 */

/** Hợp đồng đã vỡ thì mốc của nó không được tự nhận tiền mới. */
export const HOP_DONG_VO = "TERMINATED_DEFAULT";

/**
 * Điều kiện lọc dùng chung cho cả đường chạy thật lẫn bài kiểm.
 *
 * Viết một lần ở đây chứ không chép hai bản: bài kiểm chép lại điều kiện là
 * bài kiểm đang kiểm bản chép của chính nó, và ngày ai đó bỏ lọc hợp đồng vỡ
 * trong `lib/actions/expenses.ts` sẽ không có bài nào đỏ.
 */
export function locTheoHangMuc(itemId: string): {
  itemId: string;
  contract: { status: { not: string } };
} {
  return { itemId, contract: { status: { not: HOP_DONG_VO } } };
}

/** Tra cứu mốc/phát sinh theo hạng mục. Tách ra để kiểm thử không cần database. */
export interface TraCuuLienKet {
  /** Id các mốc gắn hạng mục này, của hợp đồng CHƯA vỡ. */
  mocTheoHangMuc(itemId: string): Promise<string[]>;
  /** Id các phát sinh gắn hạng mục này, của hợp đồng CHƯA vỡ. */
  phatSinhTheoHangMuc(itemId: string): Promise<string[]>;
}

export interface LienKet {
  milestoneId: string | null;
  variationId: string | null;
}

/**
 * Suy ra liên kết cho một khoản chi MỚI.
 *
 * Trả `null` nghĩa là "không suy ra được, cứ để nguyên như người gọi đưa" —
 * khác hẳn `{ milestoneId: null, variationId: null }`, vốn là "đã xét và kết
 * luận không gắn gì".
 */
export async function suyRaLienKet(
  tra: TraCuuLienKet,
  dauVao: { itemId: string; milestoneId?: string | null; variationId?: string | null },
): Promise<LienKet | null> {
  // Người dùng đã chỉ rõ (trang hợp đồng, trợ lý) — không đụng vào.
  if (dauVao.milestoneId || dauVao.variationId) return null;
  if (!dauVao.itemId) return null;

  const mocs = await tra.mocTheoHangMuc(dauVao.itemId);
  if (mocs.length === 1) return { milestoneId: mocs[0]!, variationId: null };
  // Từ hai mốc trở lên: mơ hồ. Thà để trống còn hơn ghi vào nhầm đợt.
  if (mocs.length > 1) return null;

  const phatSinh = await tra.phatSinhTheoHangMuc(dauVao.itemId);
  if (phatSinh.length === 1) return { milestoneId: null, variationId: phatSinh[0]! };
  return null;
}

/**
 * Những khoá liên kết được phép ghi đè khi SỬA một khoản chi.
 *
 * Lỗi thứ hai tìm thấy cùng ngày, nặng hơn lỗi trên và chưa ai báo: form sửa
 * khoản chi ở `/expenses` không gửi `milestoneId`, `variationId`,
 * `planLineId` — nó không có ba ô đó. Mà `updateExpense` ghi
 * `milestoneId: data.milestoneId ?? null`, nên **sửa một chữ trong diễn giải
 * của một khoản thanh toán mốc là liên kết mốc biến mất**, lặng lẽ, và tiền
 * rời khỏi hợp đồng.
 *
 * Nên phân biệt hai thứ mà `?? null` gộp làm một:
 *
 *   - `undefined` — người gọi KHÔNG gửi khoá này. Giữ nguyên giá trị cũ.
 *   - `null` — người gọi gửi và nói rõ: bỏ liên kết.
 */
export function lienKetKhiSua(data: {
  milestoneId?: string | null;
  variationId?: string | null;
  planLineId?: string | null;
}): { milestoneId?: string | null; variationId?: string | null; planLineId?: string | null } {
  const out: { milestoneId?: string | null; variationId?: string | null; planLineId?: string | null } = {};
  if (data.milestoneId !== undefined) out.milestoneId = data.milestoneId;
  if (data.variationId !== undefined) out.variationId = data.variationId;
  if (data.planLineId !== undefined) out.planLineId = data.planLineId;
  return out;
}
