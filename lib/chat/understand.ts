/**
 * Hiểu câu của người dùng: bộ phân tích trước, Claude sau.
 *
 * Thứ tự này có chủ ý. Bộ phân tích miễn phí, chạy offline, và quan trọng nhất
 * là cho ra cùng một kết quả với cùng một câu. Chỉ khi nó bó tay mới mượn tới
 * Claude. Dù đường nào thì kết quả cũng chỉ là ĐỀ NGHỊ, người dùng xác nhận mới
 * vào sổ.
 */
import type { RefData } from "@/lib/dto";
import { askClaude, hasClaude } from "./claude-pass";
import { runParser } from "./parser-pass";
import type { ChatTurn, Understanding } from "./types";

function describe(count: number): string {
  return count === 1 ? "một khoản" : `${count} khoản`;
}

export async function understand(
  text: string,
  ref: RefData,
  history: ChatTurn[],
): Promise<Understanding> {
  const clean = text.trim();
  if (clean.length === 0) {
    return { reply: "Bạn nhắn gì đi, mình ghi cho.", drafts: [], source: "none" };
  }

  const pass = runParser(clean, ref);
  if (pass.confident) {
    return {
      reply: `Mình đọc được ${describe(pass.drafts.length)}. Xem lại rồi bấm Lưu nhé.`,
      drafts: pass.drafts,
      source: "parser",
    };
  }

  if (hasClaude()) {
    try {
      const answer = await askClaude(clean, ref, history);
      // Claude cũng không ra khoản nào, nhưng bộ phân tích có đoán được chút ít
      // thì vẫn đưa ra, kèm cảnh báo, hơn là bỏ trắng công của người dùng.
      if (answer.drafts.length === 0 && pass.drafts.length > 0) {
        return {
          reply: `${answer.reply} Mình đoán tạm thế này, bạn sửa giúp chỗ nào sai.`,
          drafts: pass.drafts,
          source: "parser",
        };
      }
      return answer;
    } catch (e) {
      const why = e instanceof Error ? e.message : "không rõ lý do";
      if (pass.drafts.length > 0) {
        return {
          reply: `Không gọi được Claude (${why}), nên mình đoán tạm bằng từ khoá. Kiểm lại giúp mình.`,
          drafts: pass.drafts,
          source: "parser",
        };
      }
      return {
        reply: `Không gọi được Claude (${why}). Bạn thử viết kiểu "tên món + số tiền" xem, mình tự hiểu được.`,
        drafts: [],
        source: "none",
      };
    }
  }

  // Chưa cắm API key — vẫn dùng được, chỉ là kém thông minh hơn.
  if (pass.drafts.length > 0) {
    return {
      reply:
        "Mình đoán được thế này từ từ khoá. Kiểm lại giúp mình — chỗ nào thiếu thì sửa ngay trên thẻ.",
      drafts: pass.drafts,
      source: "parser",
    };
  }

  return {
    reply:
      'Câu này mình chưa hiểu. Viết kiểu "tên món + số tiền" thì mình đọc được ngay, ví dụ "đèn ốp trần 2.500.000". Muốn nói chuyện thoải mái hơn thì cắm ANTHROPIC_API_KEY vào .env.',
    drafts: [],
    source: "none",
  };
}
