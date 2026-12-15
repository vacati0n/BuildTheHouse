/**
 * Lượt 2 — gọi Claude khi bộ phân tích không hiểu câu.
 *
 * Dùng structured output (output_config.format) thay vì để model tự viết JSON:
 * phản hồi được ép đúng schema nên không bao giờ phải đoán xem model trả về gì.
 *
 * Nguyên tắc: model chỉ ĐỀ NGHỊ, không ghi. Mọi khoản chi vẫn phải qua thẻ xác
 * nhận rồi mới vào sổ — mục 7 đặt "đúng số là ưu tiên số 1", mà model thì có thể
 * nghe nhầm.
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { RefData } from "@/lib/dto";
import { toDraft } from "./map-draft";
import type { ChatDraft, ChatTurn, Understanding } from "./types";

const MODEL = "claude-opus-5-5";

/** Lịch sử gửi lên tối đa ngần này lượt, để câu hỏi không phình mãi. */
const HISTORY_LIMIT = 10;

const DraftSchema = z.object({
  description: z.string().describe("Tên khoản chi, viết gọn và rõ, tiếng Việt có dấu"),
  amountVnd: z
    .number()
    .nullable()
    .describe("Số tiền bằng ĐỒNG, số nguyên. null nếu người dùng chưa biết giá"),
  itemCode: z
    .string()
    .nullable()
    .describe("Mã hạng mục lấy đúng từ danh sách đã cho, ví dụ 7.3. null nếu không chắc"),
  vendorName: z.string().nullable().describe("Tên nhà cung cấp nếu người dùng có nhắc"),
  status: z.enum(["PAID", "UNPAID"]).describe("PAID = đã trả tiền, UNPAID = còn nợ"),
  isDeposit: z.boolean().describe("true nếu đây là tiền cọc"),
  isEstimate: z.boolean().describe("true nếu số tiền mới là tạm tính, chưa chốt"),
  date: z.string().nullable().describe("Ngày chi dạng yyyy-mm-dd, null nếu không rõ"),
  note: z.string().nullable().describe("Ghi chú thêm, null nếu không có"),
});

const AnswerSchema = z.object({
  reply: z
    .string()
    .describe("Câu trả lời cho người dùng, tiếng Việt, thân mật, tối đa 2 câu"),
  drafts: z
    .array(DraftSchema)
    .describe("Các khoản chi đọc được từ câu vừa rồi. Mảng rỗng nếu chỉ là trò chuyện"),
});

export function hasClaude(): boolean {
  return (process.env.ANTHROPIC_API_KEY ?? "").trim().length > 0;
}

function systemPrompt(ref: RefData, today: string): string {
  const items = ref.items.map((i) => `${i.code}\t${i.name}\t(${i.groupName})`).join("\n");
  const vendors = ref.vendors.map((v) => v.name).join(", ");

  return `Bạn là trợ lý ghi sổ chi phí xây nhà cho một gia chủ người Việt. Gia chủ đang xây nhà 3 tầng, 4 phòng ngủ, 4 WC.

Việc của bạn: đọc câu nói đời thường của gia chủ và rút ra khoản chi để ghi vào sổ.

QUY TẮC VỀ TIỀN — phần này quan trọng nhất:
- Mọi số tiền tính bằng ĐỒNG, luôn là số nguyên. "5 triệu" = 5000000. "450k" = 450000. "1tr2" = 1200000. "2tr5" = 2500000.
- TUYỆT ĐỐI không bịa số tiền. Người dùng không nói giá thì để amountVnd = null, đừng đoán theo giá thị trường.
- Người dùng nói "chưa trả", "còn nợ", "ghi nợ" thì status = UNPAID. Mặc định là PAID.
- "cọc", "đặt cọc" thì isDeposit = true. "tạm tính", "khoảng", "áng chừng" thì isEstimate = true.
- Một câu có thể chứa nhiều khoản chi. Tách thành nhiều draft.

HẠNG MỤC — chọn itemCode đúng từ bảng này, không được bịa mã mới:
${items}

NHÀ CUNG CẤP đã có trong sổ: ${vendors || "(chưa có)"}

Hôm nay là ${today}. "hôm qua", "hôm kia", "tuần trước" thì tính ra ngày thật.

CÁCH TRẢ LỜI:
- reply: nói ngắn gọn bạn hiểu gì, tiếng Việt thân mật, tối đa 2 câu. Đừng nhắc lại số tiền dài dòng vì màn hình đã hiện thẻ xác nhận rồi.
- Thiếu thông tin quan trọng (nhất là số tiền) thì cứ tạo draft với amountVnd = null và hỏi lại trong reply.
- Người dùng chỉ hỏi han hoặc chào hỏi thì drafts để rỗng và trả lời bình thường.
- Không chắc hạng mục thì để itemCode = null, gia chủ sẽ tự chọn.`;
}

export async function askClaude(
  text: string,
  ref: RefData,
  history: ChatTurn[],
): Promise<Understanding> {
  const client = new Anthropic();
  const today = new Date().toISOString().slice(0, 10);

  const messages: Anthropic.MessageParam[] = history
    .slice(-HISTORY_LIMIT)
    .map((t) => ({ role: t.role === "bot" ? "assistant" : "user", content: t.text }));
  messages.push({ role: "user", content: text });

  const response = await client.messages.parse({
    model: MODEL,
    max_tokens: 8000,
    // Danh sách hạng mục dài và không đổi giữa các lượt — cache lại cho rẻ và nhanh.
    system: [
      {
        type: "text",
        text: systemPrompt(ref, today),
        cache_control: { type: "ephemeral" },
      },
    ],
    messages,
    output_config: {
      // Rút trích một câu ngắn là việc nhẹ; để thấp cho nhanh.
      effort: "low",
      format: zodOutputFormat(AnswerSchema),
    },
  });

  const parsed = response.parsed_output;
  if (parsed === null) {
    return {
      reply: "Mình chưa đọc được câu vừa rồi. Thử viết gọn kiểu “tên món + số tiền” xem sao.",
      drafts: [],
      source: "none",
    };
  }

  const drafts = parsed.drafts
    .map((d, i) => toDraft(d, i, ref))
    .filter((d): d is ChatDraft => d !== null);

  return {
    reply: parsed.reply.trim(),
    drafts,
    source: drafts.length > 0 ? "claude" : "none",
  };
}
