"use server";

import Anthropic from "@anthropic-ai/sdk";
import { requireOwner } from "@/lib/auth";
import { ghiNhanAnh, loiChamTranAnh } from "@/lib/chat/rate-limit";
import { loadRefData } from "@/lib/dto";
import { checkBytes, checkUpload, sniffMime } from "@/lib/receipt/validate";
import { hasClaude, readReceipt, ReceiptReadError } from "@/lib/receipt/read";
import { toReceiptDraft } from "@/lib/receipt/to-draft";
import type { ReceiptDraft } from "@/lib/receipt/types";
import type { ActionResult } from "./shared";

/**
 * Đường vào duy nhất của tính năng đọc ảnh biên lai.
 *
 * Action này KHÔNG ghi gì vào sổ. Nó trả về một thẻ đề nghị, chủ nhà xem rồi
 * mới bấm lưu — lúc đó `createExpensesBatch` mới chạy, đi đúng đường ghi sẵn
 * có chứ không mở đường mới.
 *
 * Ảnh không bao giờ xuống đĩa: đọc thẳng từ FormData vào bộ nhớ, gửi đi, rồi
 * hết hàm. Bảng `Attachment` trong schema có thật nhưng không dùng — xem
 * DECISIONS.md, chủ nhà đã chọn không lưu ảnh.
 *
 * Không có `fail(e)` ở đây là cố ý: `fail` chuyển nguyên `error.message` ra
 * màn hình, mà lỗi từ SDK có thể mang theo mẩu nội dung yêu cầu. Mọi lỗi được
 * dịch sang một câu cố định do mình viết.
 */

/** Chưa có khoá thì nói thẳng, đừng để chủ nhà chọn ảnh xong mới biết. */
export async function receiptReadingAvailable(): Promise<boolean> {
  // Server Action là điểm vào HTTP thật, không phải hàm nội bộ của màn hình.
  // Không chốt ở đây thì người lạ hỏi được "khoá API đã cắm chưa".
  await requireOwner();
  return hasClaude();
}

const NO_KEY =
  "Chưa bật đọc ảnh biên lai: thiếu ANTHROPIC_API_KEY trong .env. Vẫn nhập tay bình thường được nhé.";

export async function readReceiptAction(form: FormData): Promise<ActionResult<ReceiptDraft>> {
  try {
    const session = await requireOwner();

    // Kiểm khoá TRƯỚC khi đụng vào ảnh: không có khoá thì chẳng có lý do gì
    // để kéo mấy MB dữ liệu riêng tư vào bộ nhớ máy chủ.
    if (!hasClaude()) return { ok: false, error: NO_KEY };

    // Trần đọc ảnh, cũng kiểm trước khi đọc file: một tấm ảnh tốn gấp nhiều
    // lần một câu chữ gửi lên model, nên nó có trần riêng thấp hơn hẳn.
    const luot = ghiNhanAnh(session);
    if (!luot.ok) return { ok: false, error: loiChamTranAnh(luot.tran) };

    const file = form.get("anh");
    if (!(file instanceof File)) return { ok: false, error: "Chưa chọn ảnh nào." };

    const first = checkUpload({ type: file.type, size: file.size });
    if (!first.ok) return { ok: false, error: first.error };

    const bytes = new Uint8Array(await file.arrayBuffer());
    const second = checkBytes(bytes, file.type);
    if (!second.ok) return { ok: false, error: second.error };

    const mime = sniffMime(bytes);
    if (mime === null) return { ok: false, error: "Tệp này không phải ảnh đọc được." };

    const [raw, ref] = await Promise.all([readReceipt({ bytes, mime }), loadRefData()]);
    return { ok: true, data: toReceiptDraft(raw, ref) };
  } catch (e) {
    return { ok: false, error: userMessage(e) };
  }
}

function userMessage(e: unknown): string {
  if (e instanceof ReceiptReadError) return e.message;
  // Lỗi quyền do `requireOwner` ném ra — câu đó viết cho người đọc rồi.
  if (e instanceof Error && e.message.includes("Link chia sẻ")) return e.message;

  if (e instanceof Anthropic.AuthenticationError) {
    return "ANTHROPIC_API_KEY không dùng được. Kiểm lại khoá trong .env giúp nhé.";
  }
  if (e instanceof Anthropic.RateLimitError) {
    return "Claude đang bận. Đợi một chút rồi thử lại nhé.";
  }
  if (e instanceof Anthropic.BadRequestError) {
    return "API không nhận ảnh này. Thử ảnh JPG hoặc PNG nhỏ hơn xem sao.";
  }
  if (e instanceof Anthropic.APIConnectionError) {
    return "Không nối được tới Claude. Kiểm tra mạng rồi thử lại nhé.";
  }
  if (e instanceof Anthropic.APIError) {
    return `Claude trả về lỗi (mã ${e.status ?? "?"}). Thử lại sau nhé.`;
  }
  return "Đọc ảnh không thành công. Thử lại nhé.";
}
