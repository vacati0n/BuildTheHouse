import "server-only";
import { prisma } from "./db";
import { withCurrentProject } from "./auth";
import {
  exportBackup as exportWith,
  restoreBackup as restoreWith,
  type Backup,
  type RestoreReport,
} from "./backup-core";

export { BACKUP_VERSION, backupToJson, type Backup, type RestoreReport } from "./backup-core";

/**
 * Sao lưu / khôi phục trên database của ứng dụng. Logic nằm ở lib/backup-core.ts.
 *
 * Nay chỉ xuất dữ liệu của DỰ ÁN ĐANG MỞ, vì lớp bọc lọc từng bảng. Trước đó
 * `npm run backup` xuất toàn bộ database — ở chế độ nhiều nhà đó là một vụ rò
 * rỉ dữ liệu đóng gói sẵn. (`scripts/backup.ts` vẫn xuất toàn bộ: nó là công cụ
 * quản trị chạy ở máy chủ, không phải nút bấm của người dùng.)
 */
export function exportBackup(): Promise<Backup> {
  return withCurrentProject(() => exportWith(prisma));
}

export function restoreBackup(raw: unknown): Promise<RestoreReport> {
  return restoreWith(raw, prisma);
}
