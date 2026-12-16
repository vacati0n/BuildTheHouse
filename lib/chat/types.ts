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

/** Một dòng "trước → sau" để người dùng soi trước khi duyệt. */
export interface ProposalChange {
  label: string;
  before: string;
  after: string;
}

/**
 * Trợ lý muốn sửa sổ và đang xin phép.
 *
 * Chưa có gì chạm vào database lúc đề nghị này ra đời: công cụ ghi dừng lại
 * ngay trước khi thi hành. Người dùng bấm duyệt thì `applyProposal` mới gọi
 * `apply()` của đúng công cụ đó — cùng tinh thần với thẻ xác nhận khoản chi.
 */
export interface ChatProposal {
  /** Khoá tạm: lấy từ id khối tool_use, chỉ sống trong một lượt. */
  key: string;
  /** Tên công cụ sẽ thi hành khi duyệt. */
  tool: string;
  title: string;
  /** Một câu người đọc hiểu, không có mã id nào trong đó. */
  summary: string;
  changes: ProposalChange[];
  /**
   * Tham số đã được công cụ chuẩn hoá, giữ nguyên để thi hành.
   * Kiểu `unknown` là cố ý: vòng lặp không cần biết công cụ nào cần gì, và
   * `apply()` kiểm lại bằng chính schema của công cụ trước khi dùng.
   */
  input: unknown;
  /**
   * Những giá trị mà đề nghị này dựa vào, chụp lại lúc dựng đề nghị. `apply()`
   * so lại trước khi ghi: sổ đổi ở chỗ khác trong lúc chờ duyệt thì thà dừng
   * còn hơn ghi đè lên số mới.
   */
  check: Record<string, string>;
  /** Chỗ phải đoán hoặc chỗ đáng ngờ, nói thẳng ra. */
  warnings: string[];
}

export interface Understanding {
  /** Câu trả lời của bot. */
  reply: string;
  /** Những khoản chi nó đề nghị ghi. Rỗng nghĩa là chỉ trò chuyện. */
  drafts: ChatDraft[];
  /** Ai hiểu được câu vừa rồi. */
  source: DraftSource | "none";
  /** Những thay đổi nó xin phép làm. Vắng mặt nghĩa là không có. */
  proposals?: ChatProposal[];
}
