/**
 * Vòng lặp công cụ — trợ lý đọc sổ, và xin phép trước khi sửa sổ.
 *
 * Vì sao viết tay vòng lặp chứ không dùng Tool Runner của SDK: Tool Runner gặp
 * công cụ nào là chạy công cụ đó rồi lặp tiếp. Ở đây công cụ ghi phải *dừng
 * lại* chờ người duyệt, nên quyền quyết định "chạy hay không chạy" phải nằm
 * trong tay mình. Chính tài liệu của Tool Runner cũng chỉ sang manual loop cho
 * trường hợp cần người duyệt.
 *
 * Hình dạng vòng lặp:
 *   gọi API → `stop_reason === "tool_use"` →
 *     công cụ đọc  : chạy luôn, nhét kết quả vào tool_result, lặp tiếp;
 *     công cụ ghi  : KHÔNG chạy, thoát vòng lặp, trả đề nghị cho màn hình.
 *
 * Trần số vòng là có thật và là bắt buộc: model gọi công cụ hỏng → đọc lỗi →
 * gọi lại → hỏng tiếp là một vòng tròn tốn tiền rất êm ái. Chạm trần thì trả
 * lời tử tế chứ không quay thêm.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { RefData } from "@/lib/dto";
import type { ChatProposal, ChatTurn, Understanding } from "./types";
import { findTool, toolsFor } from "./tools/registry";
import { loi, type ChatRole, type ToolContext, type ToolDeps, type ToolOutcome } from "./tools/types";

const MODEL = "claude-opus-5-5";

/**
 * Đọc sổ rồi trả lời nặng hơn hẳn việc rút trích một câu (chỗ đó để `low`):
 * phải chọn công cụ, đọc một bảng số, rồi diễn giải cho đúng. Nhưng đây vẫn là
 * một lượt chat và người dùng đang nhìn màn hình chờ, nên không leo lên `high`.
 * `medium` cũng chính là mặc định của Opus 5.5; viết ra để sau này đọc lại biết
 * đây là lựa chọn chứ không phải bỏ quên.
 */
const EFFORT = "medium" as const;

const MAX_TOKENS = 8000;

/** Lịch sử gửi lên tối đa ngần này lượt, để câu hỏi không phình mãi. */
const HISTORY_LIMIT = 10;

/** Trần số vòng gọi API trong MỘT lượt trò chuyện. */
export const MAX_VONG = 8;

/** Phần SDK mà vòng lặp dùng tới — tách ra để test giả lập được, khỏi cần key. */
export interface ClaudeMessages {
  create(params: Anthropic.MessageCreateParamsNonStreaming): Promise<Anthropic.Message>;
}

export interface AgentInput {
  text: string;
  history: ChatTurn[];
  ref: RefData;
  role: ChatRole;
  deps: ToolDeps;
  /** yyyy-mm-dd; truyền vào để test không phụ thuộc đồng hồ máy. */
  today?: string;
  /** Tiêm SDK giả trong test. Để trống thì dùng SDK thật. */
  messages?: ClaudeMessages;
}

export async function runAgent(input: AgentInput): Promise<Understanding> {
  const today = input.today ?? new Date().toISOString().slice(0, 10);
  const api: ClaudeMessages = input.messages ?? new Anthropic().messages;
  const ctx: ToolContext = { role: input.role, ref: input.ref, today, deps: input.deps };

  const tools = toolsFor(input.role).map((t) => ({
    name: t.name,
    description: t.description,
    // JSON Schema do Zod sinh ra từ chính schema dùng để kiểm đầu vào, nên
    // không bao giờ lệch nhau. Ép kiểu một lần ở đây là đủ.
    input_schema: t.inputSchema as Anthropic.Tool.InputSchema,
  }));

  const messages: Anthropic.MessageParam[] = input.history
    .slice(-HISTORY_LIMIT)
    .map((t) => ({ role: t.role === "bot" ? "assistant" : "user", content: t.text }));
  messages.push({ role: "user", content: input.text });

  for (let vong = 0; vong < MAX_VONG; vong++) {
    const res = await api.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      // Danh sách hạng mục dài và không đổi giữa các lượt — cache lại cho rẻ
      // và nhanh. Lưu ý thứ tự dựng tiền tố cache là tools → system → messages,
      // nên mỗi vai trò có bộ công cụ riêng sẽ có tiền tố cache riêng.
      system: [
        {
          type: "text",
          text: systemPrompt(input.ref, today, input.role),
          cache_control: { type: "ephemeral" },
        },
      ],
      messages,
      tools,
      // Opus 5.5 không tắt được suy nghĩ, và cũng không cần tắt: chọn đúng công
      // cụ rồi đọc số là việc đáng để nó nghĩ một nhịp.
      thinking: { type: "adaptive" },
      output_config: { effort: EFFORT },
    });

    // Model từ chối trả lời vì lý do an toàn. Hiếm với sổ chi tiêu, nhưng đọc
    // `content` trong trường hợp này là đọc rỗng, nên chặn trước.
    if (res.stop_reason === "refusal") {
      return {
        reply: "Câu này mình không trả lời được. Bạn hỏi lại theo cách khác giúp mình nhé.",
        drafts: [],
        source: "none",
      };
    }

    // Không có công cụ phía máy chủ nào ở đây, nhưng nếu một ngày có thêm thì
    // lượt bị tạm dừng phải được gửi lại nguyên vẹn, không thêm câu nào.
    if (res.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: res.content });
      continue;
    }

    const calls = res.content.filter(
      (b): b is Anthropic.ToolUseBlock => b.type === "tool_use",
    );
    const text = loiNoi(res.content);

    if (calls.length === 0) {
      return {
        reply: text || "Mình chưa có gì để nói thêm.",
        drafts: [],
        source: "claude",
      };
    }

    messages.push({ role: "assistant", content: res.content });

    const results: Anthropic.ToolResultBlockParam[] = [];
    const proposals: ChatProposal[] = [];

    for (const call of calls) {
      const out = await chay(call, ctx);
      if (out.kind === "de-nghi") {
        proposals.push({ ...out.proposal, key: call.id, tool: call.name });
        results.push({
          type: "tool_result",
          tool_use_id: call.id,
          content: "Đã đưa đề nghị ra màn hình, đang chờ gia chủ bấm duyệt.",
        });
      } else {
        results.push({
          type: "tool_result",
          tool_use_id: call.id,
          content: out.text,
          is_error: out.isError === true,
        });
      }
    }

    // Có đề nghị là dừng. Người dùng duyệt xong thì nhắn tiếp, lượt sau bắt đầu
    // lại từ đầu — đổi lại việc không phải giữ trạng thái vòng lặp giữa hai lần
    // gửi, thứ mà một ứng dụng web không có chỗ nào để cất cho tử tế.
    if (proposals.length > 0) {
      return {
        reply: text || "Mình đề nghị sửa thế này. Xem lại rồi bấm Duyệt thì mình mới ghi.",
        drafts: [],
        source: "claude",
        proposals,
      };
    }

    messages.push({ role: "user", content: results });
  }

  return {
    reply:
      "Mình tra tới lui mấy lượt mà vẫn chưa ra câu trả lời gọn gàng. Bạn hỏi cụ thể hơn một chút giúp mình nhé.",
    drafts: [],
    source: "none",
  };
}

/** Chạy một khối tool_use, kèm hai lớp chắn trước khi tới công cụ. */
async function chay(call: Anthropic.ToolUseBlock, ctx: ToolContext): Promise<ToolOutcome> {
  const tool = findTool(call.name);
  if (!tool) {
    return loi(`Không có công cụ tên "${call.name}".`);
  }

  // Lớp chắn thứ hai (thứ nhất là không gửi công cụ ghi cho người xem): model
  // vẫn có thể đoán ra tên công cụ và gọi bừa.
  if (tool.kind === "ghi" && ctx.role !== "owner") {
    return loi("Người đang hỏi chỉ có quyền xem nên không sửa được sổ. Nói lại cho họ biết.");
  }

  try {
    return await tool.run(call.input, ctx);
  } catch (e) {
    // Công cụ hỏng thì báo cho model biết chứ đừng làm chết cả lượt: nó còn
    // trả lời được bằng cách khác, hoặc ít nhất nói cho người dùng biết.
    const why = e instanceof Error ? e.message : "không rõ lý do";
    return loi(`Công cụ "${call.name}" lỗi: ${why}`);
  }
}

function loiNoi(content: Anthropic.ContentBlock[]): string {
  return content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text.trim())
    .filter((t) => t !== "")
    .join("\n\n");
}

function systemPrompt(ref: RefData, today: string, role: ChatRole): string {
  const items = ref.items.map((i) => `${i.code}\t${i.name}\t(${i.groupName})`).join("\n");

  const quyen =
    role === "owner"
      ? "Người đang nói chuyện là CHỦ NHÀ: được xem và được sửa sổ."
      : "Người đang nói chuyện CHỈ ĐƯỢC XEM (link chia sẻ hoặc tài khoản viewer). " +
        "Bạn không có công cụ sửa sổ, và cũng đừng hứa sẽ sửa.";

  return `Bạn là trợ lý sổ chi phí xây nhà của một gia chủ người Việt. Gia chủ đang xây nhà 3 tầng, 4 phòng ngủ, 4 WC.

Bạn trả lời câu hỏi về sổ, và đề nghị sửa sổ khi gia chủ nói ghi nhầm.

${quyen}

QUY TẮC VỀ SỐ — phần quan trọng nhất:
- Mọi con số bạn nói ra phải lấy từ công cụ, trong chính lượt này. Không nhớ số từ lượt trước, không ước lượng, không tự cộng trừ hai con số mà công cụ đã đưa.
- Chưa gọi công cụ thì chưa được nói số nào. Thà nói "để mình xem lại sổ" rồi gọi công cụ.
- Công cụ trả về cả số thô lẫn dạng đọc được. Khi nói với gia chủ thì dùng dạng đọc được, y nguyên.
- "Chưa có giá" khác 0 đồng. Đừng gộp hai thứ đó vào nhau.

CÁCH DÙNG CÔNG CỤ:
- Công cụ đọc chạy ngay, cứ gọi thoải mái khi cần.
- Công cụ sửa KHÔNG ghi ngay: nó dựng một thẻ đề nghị, gia chủ bấm duyệt thì mới vào sổ. Nên cứ gọi khi đã đủ chắc, đừng xin phép bằng lời rồi đợi.
- Công cụ trả về nhiều ứng viên thì ĐỪNG đoán. Hoặc gọi lại với mã chính xác, hoặc kể mấy khoản đó ra cho gia chủ chọn.
- Công cụ báo lỗi thì đọc kỹ lỗi rồi sửa cách gọi; cùng một lỗi lặp lại thì dừng và nói cho gia chủ biết.

Bạn KHÔNG ghi được khoản chi mới. Gia chủ kể về một khoản vừa chi thì bảo họ nhắn gọn "tên món + số tiền", màn hình sẽ hiện thẻ xác nhận để ghi.

HẠNG MỤC trong sổ — dùng đúng mã này, không bịa mã mới:
${items}

Hôm nay là ${today}. "hôm qua", "tuần trước" thì tính ra ngày thật.

CÁCH TRẢ LỜI: tiếng Việt, thân mật, ngắn. Hai ba câu là đủ, trừ khi gia chủ hỏi một thứ cần liệt kê.`;
}
