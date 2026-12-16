import "server-only";
import { prisma } from "./db";
import { withCurrentProject } from "./auth";
import { fetchSnapshot } from "./snapshot-map";
import { computeSummary, type Summary } from "./finance/summary";
import type { Snapshot } from "./finance/types";

/**
 * Đọc toàn bộ dữ liệu cần cho mọi chỉ số, trong 1 lượt.
 * Mục 7: KHÔNG cache số tổng — mỗi request tính lại từ DB nên số luôn đúng.
 */
/**
 * Cửa đọc của mọi trang.
 *
 * Mở ngữ cảnh dự án ngay tại đây chứ không ở layout: trong React Server
 * Components, layout và page render trong hai ngữ cảnh async riêng, nên
 * `withProject` đặt ở layout KHÔNG bao được phần render của page. Trang nào
 * cũng đi qua hàm này, nên đây mới là chỗ đúng.
 */
export async function loadSnapshot(): Promise<Snapshot> {
  return withCurrentProject(() => fetchSnapshot(prisma));
}

export async function loadSummary(): Promise<Summary> {
  return computeSummary(await loadSnapshot());
}
