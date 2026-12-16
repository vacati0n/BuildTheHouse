"use server";

import { z } from "zod";
import { getSession, requireOwner } from "@/lib/auth";
import { withProject } from "@/lib/db";
import { ghiNhanLuot, loiChamTran } from "@/lib/chat/rate-limit";
import { loadRefData } from "@/lib/dto";
import { understand } from "@/lib/chat/understand";
import { hasClaude } from "@/lib/chat/claude-pass";
import { findTool } from "@/lib/chat/tools/registry";
import { liveDeps } from "@/lib/chat/tools/deps-live";
import type { ChatProposal, ChatTurn, Understanding } from "@/lib/chat/types";
import { fail, ownerAction, type ActionResult } from "./shared";

/** Giới hạn cho vui lòng cả đôi bên: câu quá dài thường là dán nhầm. */
const MAX_LEN = 2000;
const MAX_HISTORY = 20;

const TurnSchema = z.object({
  role: z.enum(["user", "bot"]),
  text: z.string().max(MAX_LEN),
});

const ProposalSchema = z.object({
  key: z.string(),
  tool: z.string(),
  title: z.string(),
  summary: z.string(),
  changes: z.array(z.object({ label: z.string(), before: z.string(), after: z.string() })),
  input: z.unknown(),
  check: z.record(z.string(), z.string()),
  warnings: z.array(z.string()),
});

/**
 * Một lượt trò chuyện. KHÔNG ghi gì vào database — chỉ trả về đề nghị.
 *
 * Người xem cũng vào được: họ hỏi thì trợ lý trả lời, nhưng bộ công cụ gửi lên
 * không có cái nào ghi, nên không có đường nào để họ sửa sổ (xem `registry.ts`).
 */
export async function chatTurn(
  history: ChatTurn[],
  text: string,
): Promise<ActionResult<Understanding>> {
  try {
    const session = await getSession();
    if (!session) throw new Error("Phiên đã hết hạn, đăng nhập lại giúp mình.");
    return await withProject(session.projectId, async () => {

      // Đếm TRƯỚC khi làm gì khác: mục đích là chặn chi phí, mà đếm sau thì lượt
      // vượt trần đã gọi API và đã tốn tiền rồi. Đếm cả lượt đi đường phân tích
      // từ khoá (vốn không tốn tiền) là cố ý — tách hai đường ra thì phải moi
      // xem `understand` đã chọn đường nào, đổi lấy một con số chính xác hơn mà
      // chẳng ai cần. Trần đặt đủ rộng để không cản việc ghi sổ thật.
      const luot = ghiNhanLuot(session);
      if (!luot.ok) {
        return {
          ok: true,
          data: {
            reply: loiChamTran(session.role, luot.tran),
            drafts: [],
            source: "none",
          },
        };
      }

      const clean = z.string().min(1, "Nhắn gì đó đi").max(MAX_LEN).parse(text.trim());
      const past = z.array(TurnSchema).parse(
        history.slice(-MAX_HISTORY).map((t) => ({ role: t.role, text: t.text })),
      );

      const ref = await loadRefData();
      const answer = await understand(clean, ref, past, {
        role: session.role,
        deps: liveDeps,
      });
      return { ok: true, data: answer };
    });
  } catch (e) {
    return fail(e);
  }
}

/**
 * Người dùng bấm duyệt một đề nghị — đây mới là lúc sổ thay đổi.
 *
 * Đề nghị đi qua trình duyệt rồi mới quay lại, nên nó là dữ liệu từ bên ngoài:
 * không tin `tool`, không tin `input`, không tin `check`. Ba chốt ở đây:
 *   1. `requireOwner()` — người xem không đi qua được.
 *   2. công cụ phải có thật và phải là công cụ ghi (`kind === "ghi"`).
 *   3. `apply()` tự kiểm lại `input` bằng schema của nó, tự kiểm quyền lần nữa,
 *      và tự so `check` với sổ hiện tại trước khi ghi đè.
 *
 * Giả mạo một đề nghị ở đây cũng chỉ làm được đúng những việc chủ nhà vốn làm
 * được bằng tay trên màn hình sổ chi — không mở thêm cửa nào.
 */
export async function applyProposal(
  raw: ChatProposal,
): Promise<ActionResult<{ message: string }>> {
  return ownerAction(async () => {
    const proposal = ProposalSchema.parse(raw);

    const tool = findTool(proposal.tool);
    if (!tool) throw new Error("Không còn công cụ này nữa, bạn nhờ mình làm lại từ đầu nhé.");
    if (tool.kind !== "ghi") throw new Error("Công cụ này không sửa gì cả.");

    const ref = await loadRefData();
    const message = await tool.apply(
      proposal.input,
      {
        role: "owner",
        ref,
        today: new Date().toISOString().slice(0, 10),
        deps: liveDeps,
      },
      proposal.check,
    );

    return { ok: true, data: { message } };
  });
}

/** Màn hình cần biết để nói đúng về khả năng của bot. */
export async function chatCapabilities(): Promise<{ claude: boolean }> {
  await requireOwner();
  return { claude: hasClaude() };
}
