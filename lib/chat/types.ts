/**
 * Kiểu dữ liệu cho trợ lý ghi khoản chi.
 *
 * Mọi số tiền đi qua đây đều là CHUỖI chữ số (đồng), không phải number: số tiền
 * trong app là bigint, mà bigint không qua được ranh giới server/client của
 * Next.js. Chuyển về bigint ngay khi dùng tới, không bao giờ qua float.
 */

/** Ai hiểu được câu này. Hiện lên màn hình để người dùng biết tin tới đâu. */
export type DraftSource = "parser" | "claude";

export interface ChatDraft {
  /** Khoá tạm, chỉ sống trong một phiên trò chuyện. */
  key: string;
  description: string;
  /** Chuỗi chữ số đồng, hoặc null nghĩa là "chưa có giá". */
  amount: string | null;
  itemId: string | null;
  itemLabel: string | null;
  vendorId: string | null;
  vendorLabel: string | null;
  status: "PAID" | "UNPAID";
  isDeposit: boolean;
  isEstimate: boolean;
  /** yyyy-mm-dd, hoặc null nghĩa là để trống. */
  date: string | null;
  note: string | null;
  source: DraftSource;
  /** Những chỗ phải đoán, nói thẳng ra cho người dùng kiểm. */
  warnings: string[];
}

export interface ChatTurn {
  role: "user" | "bot";
  text: string;
  drafts?: ChatDraft[];
}

export interface Understanding {
  /** Câu trả lời của bot. */
  reply: string;
  /** Những khoản chi nó đề nghị ghi. Rỗng nghĩa là chỉ trò chuyện. */
  drafts: ChatDraft[];
  /** Ai hiểu được câu vừa rồi. */
  source: DraftSource | "none";
}
