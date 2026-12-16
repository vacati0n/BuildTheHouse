/**
 * Hiểu câu của người dùng rồi chọn đường đi.
 *
 * Có hai đường, và chúng làm hai việc khác hẳn nhau:
 *
 * - **Ghi sổ** (cũ): bộ phân tích trước, Claude sau, ra thẻ xác nhận khoản chi.
 *   Bộ phân tích miễn phí, chạy offline, và quan trọng nhất là cùng một câu cho
 *   ra cùng một kết quả. Chỉ khi nó bó tay mới mượn tới Claude.
 * - **Trợ lý có công cụ** (mới): đọc sổ trả lời, hoặc đề nghị sửa một khoản đã
 *   ghi. Dùng vòng lặp công cụ trong `agent.ts`.
 *
 * Chọn đường bằng `hoiTroLy()` — một bộ lọc từ khoá, chạy TRƯỚC bộ phân tích.
 * Lý do thứ tự đó nằm trong `intent.ts`: bộ phân tích biến mọi câu thành khoản
 * chi, kể cả câu nhờ sửa.
 *
 * Dù đi đường nào thì kết quả cũng chỉ là ĐỀ NGHỊ: thẻ xác nhận khoản chi, hoặc
 * thẻ đề nghị sửa. Không đường nào tự ghi vào sổ.
 */
import type { RefData } from "@/lib/dto";
import { askClaude, hasClaude } from "./claude-pass";
import { runParser } from "./parser-pass";
import { hoiTroLy } from "./intent";
import { runAgent, type ClaudeMessages } from "./agent";
import type { ChatRole, ToolDeps } from "./tools/types";
import type { ChatTurn, Understanding } from "./types";

export interface UnderstandOptions {
  role: ChatRole;
  deps: ToolDeps;
  /** yyyy-mm-dd; truyền vào để test không phụ thuộc đồng hồ máy. */
  today?: string;
  /** Tiêm SDK giả trong test. */
  messages?: ClaudeMessages;
}

function describe(count: number): string {
  return count === 1 ? "một khoản" : `${count} khoản`;
}

/**
 * Đổi lỗi của SDK thành một câu cố định.
 *
 * `error.message` của SDK có thể mang theo mã lỗi, tên model, và đôi khi cả
 * mẩu thân yêu cầu mà API trả lại — tức là mẩu sổ chi của nhà này. Câu trả lời
 * của trợ lý thì người xem qua link chia sẻ cũng đọc được. `lib/actions/receipt.ts`
 * đã làm đúng việc này từ đầu; chỗ này bị bỏ sót.
 *
 * Chi tiết thật vẫn ghi ra console cho người chạy máy chủ đọc.
 */
function lyDoNgan(e: unknown): string {
  console.error("[tro-ly] goi Claude that bai:", e);

  const msg = e instanceof Error ? e.message : "";
  if (/401|unauthor|api.?key/i.test(msg)) return "khoá API không dùng được";
  if (/429|rate.?limit/i.test(msg)) return "gọi hơi nhiều, đang bị chặn tạm";
  if (/timeout|ETIMEDOUT|ECONNRESET|fetch failed|ENOTFOUND/i.test(msg))
    return "không nối được mạng";
  if (/5\d\d|overloaded/i.test(msg)) return "phía Claude đang quá tải";
  return "không rõ lý do";
}

export async function understand(
  text: string,
  ref: RefData,
  history: ChatTurn[],
  opts: UnderstandOptions,
): Promise<Understanding> {
  const clean = text.trim();
  if (clean.length === 0) {
    return { reply: "Bạn nhắn gì đi, mình ghi cho.", drafts: [], source: "none" };
  }

  // Người xem không ghi được gì, nên mọi câu của họ đều đi đường trợ lý. Dựng
  // thẻ xác nhận cho họ chỉ tổ mời gọi một thao tác sẽ bị chặn ở bước lưu.
  const troLy = opts.role !== "owner" || hoiTroLy(clean);

  if (troLy) {
    if (!hasClaude()) return khongCoKey(opts.role);
    try {
      return await runAgent({
        text: clean,
        history,
        ref,
        role: opts.role,
        deps: opts.deps,
        today: opts.today,
        messages: opts.messages,
      });
    } catch (e) {
      const why = lyDoNgan(e);
      return {
        reply: `Không gọi được Claude (${why}) nên mình chưa tra được sổ. Thử lại sau một chút nhé.`,
        drafts: [],
        source: "none",
      };
    }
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
      const why = lyDoNgan(e);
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

/**
 * Không có key thì phần đọc sổ và sửa sổ tắt hẳn — nó phải có model mới chạy.
 * Nói thẳng ra chứ đừng im lặng trả lời suông.
 */
function khongCoKey(role: ChatRole): Understanding {
  if (role !== "owner") {
    return {
      reply:
        "Mình chỉ tra sổ được khi có ANTHROPIC_API_KEY trong .env. Lúc này bạn xem số trực tiếp ở trang Tổng quan nhé.",
      drafts: [],
      source: "none",
    };
  }
  return {
    reply:
      'Phần tra sổ và sửa sổ cần ANTHROPIC_API_KEY trong .env mới chạy được. Chưa có key thì mình vẫn ghi sổ bình thường: nhắn kiểu "tên món + số tiền".',
    drafts: [],
    source: "none",
  };
}
