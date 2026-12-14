import "server-only";
import { prisma } from "./db";

/** Mục 6.2 — lịch sử thay đổi xem được cho mọi thao tác sửa. */
export type AuditAction = "CREATE" | "UPDATE" | "DELETE" | "RESTORE";

function toJson(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? v.toString() : v));
}

export async function writeAudit(input: {
  entity: string;
  entityId: string;
  action: AuditAction;
  summary?: string;
  before?: unknown;
  after?: unknown;
}): Promise<void> {
  await prisma.auditLog.create({
    data: {
      entity: input.entity,
      entityId: input.entityId,
      action: input.action,
      summary: input.summary ?? null,
      before: toJson(input.before),
      after: toJson(input.after),
    },
  });
}

export interface AuditEntry {
  id: string;
  action: AuditAction;
  summary: string | null;
  at: Date;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

export async function readAudit(entity: string, entityId: string): Promise<AuditEntry[]> {
  const rows = await prisma.auditLog.findMany({
    where: { entity, entityId },
    orderBy: { at: "desc" },
    take: 50,
  });
  return rows.map((r) => ({
    id: r.id,
    action: r.action as AuditAction,
    summary: r.summary,
    at: r.at,
    before: r.before ? (JSON.parse(r.before) as Record<string, unknown>) : null,
    after: r.after ? (JSON.parse(r.after) as Record<string, unknown>) : null,
  }));
}
