import "server-only";
import { loadSummary } from "@/lib/data";
import { updateExpense } from "@/lib/actions/expenses";
import type { ExpenseWrite, ToolDeps } from "./types";

/**
 * Nối công cụ với dữ liệu thật. Đây là file DUY NHẤT trong `lib/chat/tools`
 * biết tới database; mọi file còn lại chỉ thấy cái interface `ToolDeps`, nên
 * chạy được trong unit test không cần DB.
 *
 * Phần ghi đi qua `updateExpense` chứ không gọi thẳng Prisma. Đường ghi đó đã
 * có sẵn: kiểm quyền, chuẩn hoá (chưa có giá thì chuyển về chưa trả, thu hồi
 * mang dấu âm), ghi nhật ký, học từ khoá, và làm mới mọi trang. Viết một đường
 * ghi thứ hai cho trợ lý là tự tạo ra một bản sao sẽ lệch dần theo thời gian.
 */
export const liveDeps: ToolDeps = {
  loadSummary,

  async saveExpense(row: ExpenseWrite): Promise<void> {
    const res = await updateExpense({
      id: row.id,
      itemId: row.itemId,
      vendorId: row.vendorId,
      description: row.description,
      amount: row.amount,
      date: row.date,
      status: row.status,
      isDeposit: row.isDeposit,
      isEstimate: row.isEstimate,
      kind: row.kind,
      milestoneId: row.milestoneId,
      variationId: row.variationId,
      planLineId: row.planLineId,
      note: row.note,
    });
    if (!res.ok) throw new Error(res.error);
  },
};
