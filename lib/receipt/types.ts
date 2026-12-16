/**
 * Kiểu dữ liệu cho phần đọc ảnh biên lai chuyển khoản.
 *
 * Tầng này cố tình KHÔNG biết gì về giao diện: không nhắc tới nút nổi, hộp
 * thoại hay React. Đợt sau trang trợ lý muốn đọc ảnh thì gọi đúng những hàm
 * này, không phải viết lại.
 *
 * Số tiền là CHUỖI chữ số (đồng) chứ không phải number — cùng quy ước với
 * `lib/chat/types.ts`: trong app tiền là `bigint`, mà `bigint` không qua được
 * ranh giới server/client của Next.js.
 */

/** Những định dạng ảnh API nhận. Khác những cái này là từ chối ngay. */
export const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;

export type ReceiptMime = (typeof ALLOWED_MIME)[number];

/** Ảnh đã qua kiểm tra, đang nằm trong bộ nhớ. Không có đường nào ra đĩa. */
export interface ReceiptImage {
  bytes: Uint8Array;
  /** Kiểu thật, đọc từ mấy byte đầu — không phải kiểu trình duyệt khai. */
  mime: ReceiptMime;
}

/**
 * Những gì model đọc được, còn thô — chưa ai kiểm.
 *
 * Cố ý chỉ có ba trường. Biên lai còn mang số tài khoản, tên người nhận và số
 * dư; app không hỏi tới thì model không trả về, và những thứ đó không có cơ hội
 * nằm lại trong log hay trong sổ.
 */
export interface RawReceipt {
  /** Số tiền bằng đồng. null nghĩa là đọc không ra — tuyệt đối không đoán. */
  amountVnd: number | null;
  /** Nội dung chuyển khoản, nguyên văn. */
  transferNote: string | null;
  /** Ngày giao dịch dạng yyyy-mm-dd, null nếu biên lai không ghi rõ. */
  transferDate: string | null;
  /** false khi ảnh không phải biên lai chuyển khoản. */
  isReceipt: boolean;
}

/**
 * Một khoản chi đề nghị, đã kiểm xong, sẵn sàng hiện lên popup xác nhận.
 * Chưa có gì chạm vào database: chủ nhà bấm xác nhận thì mới ghi.
 */
export interface ReceiptDraft {
  description: string;
  /** Chuỗi chữ số đồng, hoặc null nghĩa là đọc không ra số tiền. */
  amount: string | null;
  /** Nội dung chuyển khoản nguyên văn, để chủ nhà đối chiếu với ảnh. */
  transferNote: string | null;
  /** yyyy-mm-dd, hoặc null. */
  date: string | null;
  itemId: string | null;
  itemLabel: string | null;
  isDeposit: boolean;
  isEstimate: boolean;
  /** true khi nội dung chuyển khoản chung chung → chủ nhà phải tự chọn hạng mục. */
  needsItemChoice: boolean;
  /** Những chỗ phải đoán hoặc đọc không ra, nói thẳng ra cho chủ nhà kiểm. */
  warnings: string[];
}
