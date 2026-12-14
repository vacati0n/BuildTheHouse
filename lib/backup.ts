import "server-only";
import { prisma } from "./db";
import {
  exportBackup as exportWith,
  restoreBackup as restoreWith,
  type Backup,
  type RestoreReport,
} from "./backup-core";

export { BACKUP_VERSION, backupToJson, type Backup, type RestoreReport } from "./backup-core";

/** Sao lưu / khôi phục trên database của ứng dụng. Logic nằm ở lib/backup-core.ts. */
export function exportBackup(): Promise<Backup> {
  return exportWith(prisma);
}

export function restoreBackup(raw: unknown): Promise<RestoreReport> {
  return restoreWith(raw, prisma);
}
