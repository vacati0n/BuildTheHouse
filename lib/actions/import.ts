"use server";

import { prisma } from "@/lib/db";
import { requireOwner } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { nfc } from "@/lib/text";
import { readWorkbook } from "@/lib/excel/import";
import { restoreBackup } from "@/lib/backup";
import { fail, revalidateAll, type ActionResult } from "./shared";

/**
 * Nhập từ Excel (mục 6.7): BAO GIỜ cũng xem trước rồi mới ghi.
 * Bước xem trước chỉ đọc file, không chạm vào database.
 */

export interface PreviewIssue {
  level: "error" | "warning";
  message: string;
}

export interface PreviewDetailRow {
  line: number;
  code: string;
  name: string;
  isGroup: boolean;
  budget: number | null;
  variation: number | null;
  directPaid: number | null;
  note: string | null;
  issues: PreviewIssue[];
}

export interface PreviewLedgerRow {
  line: number;
  date: string | null;
  itemCode: string | null;
  description: string;
  amount: number | null;
  vendor: string | null;
  unpaid: boolean;
  note: string | null;
  issues: PreviewIssue[];
}

export interface PreviewPlanRow {
  line: number;
  phase: "NOW" | "INSTALL" | "MOVE_IN";
  name: string;
  qty: number;
  unit: string;
  priceMid: number | null;
  priceSaving: number | null;
  note: string | null;
  issues: PreviewIssue[];
}

export interface ImportPreviewDto {
  sheetsFound: string[];
  sheetsMissing: string[];
  detail: PreviewDetailRow[];
  ledger: PreviewLedgerRow[];
  plan: PreviewPlanRow[];
  errorCount: number;
  warningCount: number;
}

const MAX_BYTES = 8 * 1024 * 1024;

export async function previewExcel(form: FormData): Promise<ActionResult<ImportPreviewDto>> {
  try {
    await requireOwner();
    const file = form.get("file");
    if (!(file instanceof File)) throw new Error("Chưa chọn file");
    if (file.size === 0) throw new Error("File rỗng");
    if (file.size > MAX_BYTES) throw new Error("File lớn hơn 8 MB");

    const p = await readWorkbook(await file.arrayBuffer());
    if (p.sheetsMissing.length === 3)
      throw new Error(
        "Không tìm thấy tab nào trong 3 tab Chi tiết / Sổ chi lẻ / Kế hoạch mua. Kiểm tra lại file.",
      );

    return {
      ok: true,
      data: {
        sheetsFound: p.sheetsFound,
        sheetsMissing: p.sheetsMissing,
        errorCount: p.errorCount,
        warningCount: p.warningCount,
        detail: p.detail.map((r) => ({
          line: r.line,
          code: r.code,
          name: r.name,
          isGroup: r.isGroup,
          budget: n(r.budget),
          variation: n(r.variation),
          directPaid: n(r.directPaid),
          note: r.note,
          issues: r.issues,
        })),
        ledger: p.ledger.map((r) => ({
          line: r.line,
          date: r.date ? r.date.toISOString().slice(0, 10) : null,
          itemCode: r.itemCode,
          description: r.description,
          amount: n(r.amount),
          vendor: r.vendor,
          unpaid: r.unpaid,
          note: r.note,
          issues: r.issues,
        })),
        plan: p.plan.map((r) => ({
          line: r.line,
          phase: r.phase,
          name: r.name,
          qty: r.qty,
          unit: r.unit,
          priceMid: n(r.priceMid),
          priceSaving: n(r.priceSaving),
          note: r.note,
          issues: r.issues,
        })),
      },
    };
  } catch (e) {
    return fail(e);
  }
}

function n(v: bigint | null): number | null {
  return v === null ? null : Number(v);
}

export interface ApplyReport {
  groupsAdded: number;
  itemsAdded: number;
  itemsUpdated: number;
  expensesAdded: number;
  planAdded: number;
  skipped: number;
}

/**
 * Ghi bản xem trước vào database.
 * Chỉ THÊM và CẬP NHẬT, không xoá gì: nhập nhầm thì vẫn còn dữ liệu cũ.
 * Dòng có lỗi (level "error") luôn bị bỏ qua.
 */
export async function applyImport(
  preview: ImportPreviewDto,
  parts: { detail: boolean; ledger: boolean; plan: boolean },
): Promise<ActionResult<ApplyReport>> {
  try {
    await requireOwner();
    const report: ApplyReport = {
      groupsAdded: 0,
      itemsAdded: 0,
      itemsUpdated: 0,
      expensesAdded: 0,
      planAdded: 0,
      skipped: 0,
    };

    const hasError = (r: { issues: PreviewIssue[] }) =>
      r.issues.some((i) => i.level === "error");

    // --- Chi tiết: nhóm và hạng mục ----------------------------------------
    const groupByCode = new Map(
      (await prisma.categoryGroup.findMany()).map((g) => [g.code, g]),
    );
    const itemByCode = new Map((await prisma.item.findMany()).map((i) => [i.code, i]));

    if (parts.detail) {
      for (const r of preview.detail) {
        if (hasError(r)) {
          report.skipped += 1;
          continue;
        }
        if (r.isGroup) {
          const existing = groupByCode.get(r.code);
          if (existing) {
            if (r.budget !== null && existing.budget === null) {
              await prisma.categoryGroup.update({
                where: { id: existing.id },
                data: { budget: BigInt(r.budget) },
              });
            }
          } else {
            const created = await prisma.categoryGroup.create({
              data: {
                code: r.code,
                name: nfc(r.name),
                budget: r.budget === null ? null : BigInt(r.budget),
                sortOrder: Number(r.code) * 100,
              },
            });
            groupByCode.set(r.code, created);
            report.groupsAdded += 1;
          }
          continue;
        }

        const groupCode = r.code.split(".")[0] ?? "";
        const group = groupByCode.get(groupCode);
        if (!group) {
          report.skipped += 1;
          continue;
        }
        const existing = itemByCode.get(r.code);
        if (existing) {
          const data: { budget?: bigint; note?: string } = {};
          if (r.budget !== null && existing.budget === null) data.budget = BigInt(r.budget);
          if (r.note && !existing.note) data.note = nfc(r.note);
          if (Object.keys(data).length > 0) {
            await prisma.item.update({ where: { id: existing.id }, data });
            report.itemsUpdated += 1;
          }
        } else {
          const created = await prisma.item.create({
            data: {
              code: r.code,
              groupId: group.id,
              name: nfc(r.name),
              budget: r.budget === null ? null : BigInt(r.budget),
              note: r.note ? nfc(r.note) : null,
              sortOrder: sortOf(r.code),
            },
          });
          itemByCode.set(r.code, created);
          report.itemsAdded += 1;
        }
      }
    }

    // --- Sổ chi lẻ ----------------------------------------------------------
    if (parts.ledger) {
      const vendorByName = new Map(
        (await prisma.vendor.findMany()).map((v) => [v.name.toLowerCase(), v]),
      );
      for (const r of preview.ledger) {
        if (hasError(r)) {
          report.skipped += 1;
          continue;
        }
        const item = r.itemCode ? itemByCode.get(r.itemCode) : undefined;
        if (!item) {
          report.skipped += 1;
          continue;
        }
        let vendorId: string | null = null;
        if (r.vendor) {
          const key = r.vendor.toLowerCase();
          let v = vendorByName.get(key);
          if (!v) {
            v = await prisma.vendor.create({ data: { name: nfc(r.vendor), type: "SHOP" } });
            vendorByName.set(key, v);
          }
          vendorId = v.id;
        }
        await prisma.expense.create({
          data: {
            itemId: item.id,
            vendorId,
            description: nfc(r.description),
            amount: r.amount === null ? null : BigInt(r.amount),
            status: r.amount === null || r.unpaid ? "UNPAID" : "PAID",
            date: r.date ? new Date(r.date) : null,
            note: r.note ? nfc(r.note) : null,
          },
        });
        report.expensesAdded += 1;
      }
    }

    // --- Kế hoạch mua -------------------------------------------------------
    if (parts.plan) {
      let order = 0;
      for (const r of preview.plan) {
        if (hasError(r) || r.priceMid === null) {
          report.skipped += 1;
          continue;
        }
        order += 10;
        await prisma.planLine.create({
          data: {
            phase: r.phase,
            name: nfc(r.name),
            qty: r.qty,
            unit: nfc(r.unit),
            priceMid: BigInt(r.priceMid),
            priceSaving: BigInt(r.priceSaving ?? r.priceMid),
            note: r.note ? nfc(r.note) : null,
            sortOrder: order,
          },
        });
        report.planAdded += 1;
      }
    }

    await writeAudit({
      entity: "Project",
      entityId: "import",
      action: "CREATE",
      summary: `Nhập Excel: +${report.groupsAdded} nhóm, +${report.itemsAdded} mục, +${report.expensesAdded} khoản chi, +${report.planAdded} dòng kế hoạch (bỏ qua ${report.skipped})`,
      after: report,
    });

    revalidateAll();
    return { ok: true, data: report };
  } catch (e) {
    return fail(e);
  }
}

function sortOf(code: string): number {
  const [a, b] = code.split(".");
  return Number(a ?? 0) * 100 + Number(b ?? 0);
}

/** Khôi phục từ file sao lưu JSON — XOÁ SẠCH dữ liệu hiện có rồi ghi lại. */
export async function restoreFromJson(form: FormData): Promise<ActionResult<{ total: number }>> {
  try {
    await requireOwner();
    const file = form.get("file");
    if (!(file instanceof File)) throw new Error("Chưa chọn file");
    if (file.size > MAX_BYTES) throw new Error("File lớn hơn 8 MB");
    const confirm = String(form.get("confirm") ?? "");
    if (confirm !== "XOA VA KHOI PHUC")
      throw new Error('Gõ đúng "XOA VA KHOI PHUC" để xác nhận');

    const parsed: unknown = JSON.parse(await file.text());
    const report = await restoreBackup(parsed);

    revalidateAll();
    return { ok: true, data: { total: report.total } };
  } catch (e) {
    return fail(e);
  }
}
