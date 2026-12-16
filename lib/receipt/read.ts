/**
 * Gửi một tấm biên lai lên Claude và lấy về số tiền + nội dung chuyển khoản.
 *
 * Dùng structured output (`output_config.format`) thay vì để model tự viết
 * JSON: phản hồi bị ép đúng schema nên không bao giờ phải đoán xem model trả
 * về cái gì — cùng cách làm với `lib/chat/claude-pass.ts`.
 *
 * Hai điều tầng này cố ý KHÔNG làm:
 * - Không ghi ảnh xuống đĩa, không log nội dung ảnh, không nhét ảnh vào thông
 *   báo lỗi. Ảnh chỉ sống trong một biến, hết hàm là hết.
 * - Không đoán hạng mục. Việc đó để `to-draft.ts` giao lại cho bộ phân tích
 *   của Nhập nhanh, nơi đã có 307 từ khoá đã học.
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { RawReceipt, ReceiptImage } from "./types";

const MODEL = "claude-opus-5-5";

/**
 * Đọc một tấm biên lai là việc rút trích ngắn, không phải việc suy luận dài:
 * `medium` (mặc định của Opus 5.5) đủ cẩn thận với dãy chữ số mà không đốt
 * thời gian chờ. Không đặt `thinking`: trên Opus 5.5 nó luôn bật và mọi cấu
 * hình khác đều bị API từ chối — `effort` là nút duy nhất.
 */
const EFFORT = "medium" as const;

const ReceiptSchema = z.object({
  isReceipt: z
    .boolean()
    .describe("true nếu ảnh là biên lai / màn hình xác nhận chuyển khoản ngân hàng"),
  amountVnd: z
    .number()
    .nullable()
    .describe(
      "Số tiền đã chuyển, tính bằng ĐỒNG, số nguyên. null nếu nhìn không rõ. Tuyệt đối không đoán",
    ),
  transferNote: z
    .string()
    .nullable()
    .describe("Nội dung chuyển khoản, chép nguyên văn. null nếu biên lai không có"),
  transferDate: z
    .string()
    .nullable()
    .describe("Ngày giao dịch dạng yyyy-mm-dd. null nếu ảnh không ghi rõ ngày"),
});

const SYSTEM = `Bạn đọc ảnh biên lai chuyển khoản ngân hàng Việt Nam cho một gia chủ đang ghi sổ chi phí xây nhà.

CHỈ LẤY BA THỨ: số tiền, nội dung chuyển khoản, ngày giao dịch.

QUY TẮC VỀ SỐ TIỀN — phần quan trọng nhất:
- Tính bằng ĐỒNG, luôn là số nguyên. "1.500.000 VND" = 1500000. "2,5 triệu" = 2500000.
- Biên lai thường có nhiều số: phí giao dịch, số dư còn lại, số tài khoản. Chỉ lấy SỐ TIỀN ĐÃ CHUYỂN.
- Nhìn không rõ, ảnh mờ, bị che mất một phần thì để amountVnd = null. TUYỆT ĐỐI không đoán, không làm tròn, không suy ra từ số dư.

NỘI DUNG CHUYỂN KHOẢN:
- Chép nguyên văn, giữ đúng chữ trên ảnh, kể cả khi viết không dấu hay viết tắt.
- Biên lai không có phần nội dung thì để null, đừng tự nghĩ ra một câu.

KHÔNG TRẢ VỀ: số tài khoản, tên người gửi hay người nhận, số dư, mã giao dịch, tên ngân hàng. Gia chủ không cần những thứ đó, và chúng là thông tin riêng tư.`;

export function hasClaude(): boolean {
  return (process.env.ANTHROPIC_API_KEY ?? "").trim().length > 0;
}

/** Model trả về thứ không đọc nổi — gọi bên ngoài tự quyết nói gì với chủ nhà. */
export class ReceiptReadError extends Error {}

export async function readReceipt(image: ReceiptImage): Promise<RawReceipt> {
  const client = new Anthropic();

  const response = await client.messages.parse({
    model: MODEL,
    max_tokens: 8000,
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image",
            source: {
              type: "base64",
              // Kiểu thật, do `sniffMime` đọc từ byte đầu, không phải kiểu
              // trình duyệt khai.
              media_type: image.mime,
              data: Buffer.from(image.bytes).toString("base64"),
            },
          },
          { type: "text", text: "Đọc biên lai này giúp mình." },
        ],
      },
    ],
    output_config: {
      effort: EFFORT,
      format: zodOutputFormat(ReceiptSchema),
    },
  });

  const parsed = response.parsed_output;
  if (parsed === null) {
    throw new ReceiptReadError("Mình chưa đọc được ảnh này. Thử chụp lại rõ hơn xem sao.");
  }
  return parsed;
}
