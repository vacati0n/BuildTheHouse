import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { buildSeedSnapshot } from "./helpers/seed-snapshot";
import { buildWorkbook, EXPORT_SHEETS } from "@/lib/excel/export";
import { readWorkbook } from "@/lib/excel/import";
import { computeSummary } from "@/lib/finance/summary";

/** Mục 6.7 — xuất 4 tab, và đọc lại được chính file mình xuất ra. */

const snap = buildSeedSnapshot();
const summary = computeSummary(snap);

/** Buffer của Node sang ArrayBuffer đúng kiểu cho exceljs. */
function toArrayBuffer(buf: Buffer): ArrayBuffer {
  const out = new ArrayBuffer(buf.byteLength);
  new Uint8Array(out).set(buf);
  return out;
}

async function exported(): Promise<ExcelJS.Workbook> {
  const buf = await buildWorkbook(snap);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(toArrayBuffer(buf));
  return wb;
}

function findValue(ws: ExcelJS.Worksheet, label: string): number | string | null {
  for (let i = 1; i <= ws.rowCount; i++) {
    const row = ws.getRow(i);
    if (String(row.getCell(1).value ?? "").trim() === label) {
      const v = row.getCell(2).value;
      return typeof v === "number" || typeof v === "string" ? v : null;
    }
  }
  return null;
}

describe("xuất Excel", () => {
  it("có đúng 4 tab, đúng tên, đúng thứ tự", async () => {
    const wb = await exported();
    expect(wb.worksheets.map((w) => w.name)).toEqual([...EXPORT_SHEETS]);
  });

  it("tab Tổng quan chứa đúng các chỉ số của mục 9", async () => {
    const ws = (await exported()).getWorksheet("Tổng quan")!;
    expect(findValue(ws, "Đã chi")).toBe(2_243_690_810);
    expect(findValue(ws, "Công nợ: đã lấy hàng chưa thanh toán")).toBe(26_745_000);
    expect(findValue(ws, "Còn phải trả theo HĐ / dự toán")).toBe(470_861_330);
    expect(findValue(ws, "DỰ BÁO TỔNG CHI")).toBe(2_741_297_140);
    expect(findValue(ws, "Kế hoạch mua còn lại – tầm trung")).toBe(287_700_000);
    expect(findValue(ws, "Kế hoạch mua còn lại – tiết kiệm")).toBe(204_100_000);
    expect(findValue(ws, "DỰ BÁO KHI HOÀN THIỆN – tầm trung")).toBe(3_028_997_140);
    expect(findValue(ws, "DỰ BÁO KHI HOÀN THIỆN – tiết kiệm")).toBe(2_945_397_140);
  });

  it("hai phần của Đã chi cộng lại đúng bằng Đã chi", async () => {
    const ws = (await exported()).getWorksheet("Tổng quan")!;
    const a = findValue(ws, "– trả theo hợp đồng (mốc, phát sinh, hạng mục có HĐ)");
    const b = findValue(ws, "– chi lẻ khác");
    expect(Number(a) + Number(b)).toBe(Number(summary.spent));
  });

  it("tab Sổ chi lẻ có đủ mọi khoản chi và ghi rõ khoản chưa có giá", async () => {
    const ws = (await exported()).getWorksheet("Sổ chi lẻ")!;
    let rows = 0;
    let noPrice = 0;
    for (let i = 2; i <= ws.rowCount; i++) {
      const desc = ws.getRow(i).getCell(4).value;
      if (!desc || String(desc).startsWith("Tổng")) continue;
      rows += 1;
      if (ws.getRow(i).getCell(5).value === "Chưa có giá") noPrice += 1;
    }
    expect(rows).toBe(snap.expenses.length);
    expect(noPrice).toBe(snap.expenses.filter((e) => e.amount === null).length);
  });

  it("tab Chi tiết liệt kê mọi nhóm và mọi hạng mục chưa lưu trữ", async () => {
    const ws = (await exported()).getWorksheet("Chi tiết")!;
    const codes = new Set<string>();
    for (let i = 2; i <= ws.rowCount; i++) {
      const c = String(ws.getRow(i).getCell(1).value ?? "").trim();
      if (c) codes.add(c);
    }
    for (const g of snap.groups) expect(codes.has(g.code)).toBe(true);
    for (const it of snap.items.filter((i) => !i.archived)) expect(codes.has(it.code)).toBe(true);
  });

  it("tab Kế hoạch mua có tổng đã cộng dự phòng", async () => {
    const ws = (await exported()).getWorksheet("Kế hoạch mua")!;
    let found = false;
    for (let i = 1; i <= ws.rowCount; i++) {
      const label = String(ws.getRow(i).getCell(2).value ?? "");
      if (label.includes("dự phòng")) {
        expect(ws.getRow(i).getCell(7).value).toBe(287_700_000);
        expect(ws.getRow(i).getCell(8).value).toBe(204_100_000);
        found = true;
      }
    }
    expect(found).toBe(true);
  });
});

describe("đọc Excel", () => {
  it("nhận ra cả 3 tab trong chính file mình vừa xuất", async () => {
    const buf = await buildWorkbook(snap);
    const p = await readWorkbook(toArrayBuffer(buf));
    expect(p.sheetsMissing).toEqual([]);
    expect(p.sheetsFound).toHaveLength(3);
  });

  it("đọc lại đúng số dòng kế hoạch mua và không báo lỗi dòng nào", async () => {
    const buf = await buildWorkbook(snap);
    const p = await readWorkbook(toArrayBuffer(buf));
    expect(p.plan.filter((r) => r.name.trim() !== "").length).toBe(snap.planLines.length);
    expect(p.errorCount).toBe(0);
  });

  it("đọc lại sổ chi lẻ giữ nguyên tổng tiền", async () => {
    const buf = await buildWorkbook(snap);
    const p = await readWorkbook(toArrayBuffer(buf));
    const total = p.ledger.reduce((a, r) => a + (r.amount ?? 0n), 0n);
    const expected = snap.expenses.reduce((a, e) => a + (e.amount ?? 0n), 0n);
    expect(total).toBe(expected);
  });

  it("khoản chưa có giá đọc về là null, không phải 0", async () => {
    const buf = await buildWorkbook(snap);
    const p = await readWorkbook(toArrayBuffer(buf));
    const noPrice = p.ledger.filter((r) => r.amount === null);
    expect(noPrice.length).toBeGreaterThanOrEqual(
      snap.expenses.filter((e) => e.amount === null).length,
    );
  });
});
