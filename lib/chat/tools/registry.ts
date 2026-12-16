/**
 * Danh bạ công cụ — chỗ duy nhất phải sửa khi thêm một công cụ mới.
 *
 * Quy trình thêm công cụ, đủ ba bước và hết:
 *   1. Viết một file trong thư mục này, export ra `defineTool({...})`.
 *   2. Thêm nó vào mảng `TOOLS` dưới đây.
 *   3. Nếu nó cần dữ liệu mà `ToolDeps` chưa có thì thêm một hàm vào đó, và
 *      cài đặt thật trong `deps-live.ts`. Phần lớn công cụ đọc không cần bước
 *      này vì `loadSummary()` đã mang theo cả snapshot.
 *
 * Vòng lặp, server action và màn hình không cần biết có công cụ mới.
 */
import type { AnyTool, ChatRole } from "./types";
import { summaryTool } from "./summary-tool";
import { editExpenseTool } from "./edit-expense-tool";

export const TOOLS: AnyTool[] = [summaryTool, editExpenseTool];

/**
 * Danh sách công cụ được phép gửi lên theo vai trò.
 *
 * Người xem không nhìn thấy công cụ ghi — model không gọi được thứ nó không
 * biết là có. Đây là lớp chắn thứ nhất và là lớp rẻ nhất; hai lớp còn lại nằm
 * ở vòng lặp và ở trong chính công cụ, phòng khi có đường gọi khác.
 */
export function toolsFor(role: ChatRole): AnyTool[] {
  return role === "owner" ? TOOLS : TOOLS.filter((t) => t.kind === "doc");
}

export function findTool(name: string): AnyTool | null {
  return TOOLS.find((t) => t.name === name) ?? null;
}
