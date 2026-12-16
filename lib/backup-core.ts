import type { PrismaClient } from "@prisma/client";

/**
 * Sao lưu / khôi phục toàn bộ dữ liệu dưới dạng JSON (mục 6.8 & 7).
 * Không import "server-only" để script dòng lệnh scripts/backup.ts dùng lại được.
 * BigInt được ghi thành chuỗi để JSON đọc được; khi khôi phục thì đổi ngược lại.
 */

export const BACKUP_VERSION = 1;

/** Thứ tự này cũng là thứ tự ghi lại khi khôi phục — cha trước, con sau. */
const TABLES = [
  "project",
  "categoryGroup",
  "item",
  "vendor",
  "contract",
  "milestone",
  "variation",
  "planLine",
  "expense",
  "expenseAllocation",
  "attachment",
  "auditLog",
  "keywordRule",
  "shareLink",
] as const;

export type TableName = (typeof TABLES)[number];

/**
 * Những bảng KHÔNG được ghi lại khi khôi phục, dù có mặt trong file.
 *
 * `shareLink` là thông tin đăng nhập, không phải dữ liệu sổ. Cho nó đi theo
 * đường khôi phục nghĩa là ai gửi được cho chủ nhà một file `.json` cũng cài
 * được một cửa hậu: thêm một dòng với token họ tự chọn, đặt nhãn vô hại kiểu
 * "Sao lưu tự động", rồi nhờ chủ nhà khôi phục. Từ giây đó họ đọc được cả sổ
 * qua một link mà chủ nhà không nhớ đã tạo.
 *
 * Nên khôi phục để yên các link đang có: không xoá, không ghi đè. Chủ nhà
 * muốn đổi thì vào Cài đặt, nơi mọi thao tác đều có ghi nhật ký.
 *
 * `invite` thì còn không có mặt trong `TABLES` ở trên — không sao lưu, không
 * khôi phục, không xuất ra file. Cùng một lý do như `shareLink` nhưng nặng
 * hơn một bậc: link chia sẻ chỉ CHO XEM, còn lời mời thì CẤP QUYỀN, có khi
 * quyền chủ nhà. Một dòng `invite` gài được vào file khôi phục là một cái
 * `Membership` OWNER đang chờ người gài bấm vào.
 *
 * Mất lời mời khi khôi phục cũng chẳng mất gì: chúng sống tối đa 30 ngày và
 * dùng một lần. Tạo lại mất năm giây.
 */
const KHONG_KHOI_PHUC: readonly TableName[] = ["shareLink"];

export interface Backup {
  version: number;
  exportedAt: string;
  rows: Record<string, unknown[]>;
}

type Db = Pick<PrismaClient, TableName> & { $transaction: PrismaClient["$transaction"] };

function encode(value: unknown): unknown {
  if (typeof value === "bigint") return { __bigint: value.toString() };
  if (value instanceof Date) return { __date: value.toISOString() };
  if (Array.isArray(value)) return value.map(encode);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = encode(v);
    return out;
  }
  return value;
}

function decode(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decode);
  if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    if (typeof o.__bigint === "string") return BigInt(o.__bigint);
    if (typeof o.__date === "string") return new Date(o.__date);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(o)) out[k] = decode(v);
    return out;
  }
  return value;
}

export async function exportBackup(db: Db): Promise<Backup> {
  const rows: Record<string, unknown[]> = {};
  for (const table of TABLES) {
    const model = db[table] as { findMany: () => Promise<unknown[]> };
    rows[table] = (await model.findMany()).map(encode);
  }
  return { version: BACKUP_VERSION, exportedAt: new Date().toISOString(), rows };
}

export function backupToJson(backup: Backup): string {
  return JSON.stringify(backup, null, 2);
}

export interface RestoreReport {
  tables: { table: string; count: number }[];
  total: number;
}

/**
 * Khôi phục: XOÁ SẠCH rồi ghi lại. Gọi hàm này nghĩa là chấp nhận mất dữ liệu
 * hiện có, nên phía giao diện phải hỏi lại người dùng trước.
 */
export async function restoreBackup(raw: unknown, db: Db): Promise<RestoreReport> {
  const backup = raw as Partial<Backup>;
  if (!backup || typeof backup !== "object" || !backup.rows)
    throw new Error("File sao lưu không đúng định dạng");
  if (backup.version !== BACKUP_VERSION)
    throw new Error(
      `File sao lưu phiên bản ${String(backup.version)} — bản này chỉ đọc được phiên bản ${BACKUP_VERSION}`,
    );

  const report: RestoreReport = { tables: [], total: 0 };

  await db.$transaction(async (tx) => {
    const canGhi = TABLES.filter((t) => !KHONG_KHOI_PHUC.includes(t));

    // Xoá theo thứ tự ngược: con trước, cha sau.
    for (const table of [...canGhi].reverse()) {
      const model = (tx as unknown as Record<string, { deleteMany: () => Promise<unknown> }>)[table]!;
      await model.deleteMany();
    }
    for (const table of canGhi) {
      const list = (backup.rows?.[table] ?? []).map(decode) as Record<string, unknown>[];
      if (list.length === 0) continue;
      const model = (tx as unknown as Record<string, { create: (a: unknown) => Promise<unknown> }>)[
        table
      ]!;
      for (const data of list) await model.create({ data });
      report.tables.push({ table, count: list.length });
      report.total += list.length;
    }
  });

  return report;
}
