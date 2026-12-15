"use server";

import { z } from "zod";
import { requireOwner } from "@/lib/auth";
import { loadRefData } from "@/lib/dto";
import { understand } from "@/lib/chat/understand";
import { hasClaude } from "@/lib/chat/claude-pass";
import type { ChatTurn, Understanding } from "@/lib/chat/types";
import { fail, type ActionResult } from "./shared";

/** Giới hạn cho vui lòng cả đôi bên: câu quá dài thường là dán nhầm. */
const MAX_LEN = 2000;
const MAX_HISTORY = 20;

const TurnSchema = z.object({
  role: z.enum(["user", "bot"]),
  text: z.string().max(MAX_LEN),
});

/**
 * Một lượt trò chuyện. KHÔNG ghi gì vào database — chỉ trả về đề nghị.
 * Việc ghi vào sổ do createExpensesBatch làm, sau khi người dùng bấm Lưu.
 */
export async function chatTurn(
  history: ChatTurn[],
  text: string,
): Promise<ActionResult<Understanding>> {
  try {
    await requireOwner();

    const clean = z.string().min(1, "Nhắn gì đó đi").max(MAX_LEN).parse(text.trim());
    const past = z.array(TurnSchema).parse(
      history.slice(-MAX_HISTORY).map((t) => ({ role: t.role, text: t.text })),
    );

    const ref = await loadRefData();
    const answer = await understand(clean, ref, past);
    return { ok: true, data: answer };
  } catch (e) {
    return fail(e);
  }
}

/** Màn hình cần biết để nói đúng về khả năng của bot. */
export async function chatCapabilities(): Promise<{ claude: boolean }> {
  await requireOwner();
  return { claude: hasClaude() };
}
