import "server-only";
import { prisma } from "./db";
import { fetchSnapshot } from "./snapshot-map";
import { computeSummary, type Summary } from "./finance/summary";
import type { Snapshot } from "./finance/types";

/**
 * Đọc toàn bộ dữ liệu cần cho mọi chỉ số, trong 1 lượt.
 * Mục 7: KHÔNG cache số tổng — mỗi request tính lại từ DB nên số luôn đúng.
 */
export async function loadSnapshot(): Promise<Snapshot> {
  return fetchSnapshot(prisma);
}

export async function loadSummary(): Promise<Summary> {
  return computeSummary(await loadSnapshot());
}
