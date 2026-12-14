import ExcelJS from "exceljs";
import type { Snapshot } from "@/lib/finance/types";
import { buildIndex } from "@/lib/finance/index-snapshot";
import { groupStats } from "@/lib/finance/groups";
import { itemStats } from "@/lib/finance/items";
import { planTotals } from "@/lib/finance/plan";
import { computeSummary } from "@/lib/finance/summary";
import { PHASE_LABEL } from "@/lib/finance/types";

/**
 * KHÔNG import "server-only": module này là hàm thuần (nhận Snapshot, trả Buffer),
 * không đụng session hay database, nhờ vậy unit test chạy được mà không cần Next.
 * Việc kiểm tra quyền nằm ở route app/api/export/excel.
 *
 * Xuất Excel giữ đúng 4 tab của file gốc (mục 6.7):
 * Tổng quan · Chi tiết · Sổ chi lẻ · Kế hoạch mua.
 * Mọi số tổng đã tính sẵn — người nhận không phải mở công thức ra xem.
 */

const MONEY = '#,##0 "₫"';
const INK = "FF1C1B19";
const MUTED = "FF7A766F";
const LINE = "FFE8E6E1";
const SOFT = "FFF3F1ED";

export const EXPORT_SHEETS = ["Tổng quan", "Chi tiết", "Sổ chi lẻ", "Kế hoạch mua"] as const;

export async function buildWorkbook(snap: Snapshot): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Quản lý chi phí xây nhà";
  wb.created = new Date();

  const idx = buildIndex(snap);
  sheetOverview(wb, snap, idx);
  sheetDetail(wb, snap, idx);
  sheetLedger(wb, snap, idx);
  sheetPlan(wb, idx);

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}

type Idx = ReturnType<typeof buildIndex>;

/**
 * Tách "trả theo hợp đồng" và "chi lẻ".
 * File Excel cũ tách theo tab (trả trực tiếp / sổ chi lẻ) — một thói quen ghi
 * chép, không phải quy tắc. Ở đây tách theo dữ liệu: khoản nào gắn vào mốc,
 * phát sinh, hoặc vào một hạng mục có hợp đồng thì là trả theo hợp đồng.
 */
function splitPaid(snap: Snapshot, idx: Idx): { contract: bigint; minor: bigint } {
  let contract = 0n;
  let minor = 0n;
  for (const e of snap.expenses) {
    if (e.amount === null || e.status !== "PAID") continue;
    const linked =
      e.allocations.length > 0 ||
      e.milestoneId !== null ||
      e.variationId !== null ||
      idx.contractByItem.has(e.itemId);
    if (linked) contract += e.amount;
    else minor += e.amount;
  }
  return { contract, minor };
}

function sheetOverview(wb: ExcelJS.Workbook, snap: Snapshot, idx: Idx): void {
  const s = computeSummary(snap);
  const split = splitPaid(snap, idx);
  const plannedTotal = s.groups.reduce((a, g) => a + (g.planned ?? 0n), 0n);
  const variationTotal = s.groups.reduce((a, g) => a + g.variationTotal, 0n);
  const overItemCount = s.groups.flatMap((g) => g.items).filter((i) => i.status === "OVER").length;
  const itemIds = new Set(snap.items.map((i) => i.id));
  const unassignedCount = snap.expenses.filter((e) => !itemIds.has(e.itemId)).length;
  const ws = wb.addWorksheet("Tổng quan");
  ws.columns = [{ width: 46 }, { width: 22 }];

  title(ws, snap.project.name);
  ws.addRow([`Xuất ngày ${new Date().toLocaleDateString("vi-VN")}`]).font = {
    size: 10,
    color: { argb: MUTED },
  };
  ws.addRow([]);

  const rows: [string, bigint | number | string, { strong?: boolean; warn?: boolean }?][] = [
    ["Tổng ngân sách", s.budget, { strong: true }],
    ["Tổng dự toán các nhóm (nếu có)", plannedTotal],
    ["Ngân sách chưa phân bổ", s.budget - plannedTotal],
    ["Trong đó: phát sinh", variationTotal],
    ["", ""],
    ["Đã chi", s.spent, { strong: true }],
    ["– trả theo hợp đồng (mốc, phát sinh, hạng mục có HĐ)", split.contract],
    ["– chi lẻ khác", split.minor],
    ["Còn lại so với ngân sách", s.remainingVsBudget],
    ["% ngân sách đã chi", s.spentPct === null ? "—" : `${(s.spentPct * 100).toFixed(2)}%`],
    ["Số mục vượt dự toán", overItemCount],
    ["Chi lẻ chưa chọn mục", unassignedCount],
    ["", ""],
    ["Công nợ: đã lấy hàng chưa thanh toán", s.debt, { warn: s.debt > 0n }],
    ["– số khoản chưa có số tiền", s.pendingPriceCount],
    ["Đã chi + công nợ", s.spent + s.debt],
    ["Còn phải trả theo HĐ / dự toán", s.committedRemain],
    ["DỰ BÁO TỔNG CHI", s.forecastNow, { strong: true }],
    ["Dư (+) / Thiếu (–) so với ngân sách", s.gapNow, { warn: true }],
    ["", ""],
    ["Kế hoạch mua còn lại – tầm trung", s.planRemainMid],
    ["Kế hoạch mua còn lại – tiết kiệm", s.planRemainSaving],
    ["DỰ BÁO KHI HOÀN THIỆN – tầm trung", s.forecastDoneMid, { strong: true }],
    ["DỰ BÁO KHI HOÀN THIỆN – tiết kiệm", s.forecastDoneSaving, { strong: true }],
    ["Thiếu so với ngân sách – tầm trung", s.gapDoneMid, { warn: true }],
    ["Thiếu so với ngân sách – tiết kiệm", s.gapDoneSaving, { warn: true }],
  ];

  for (const [label, value, opt] of rows) {
    const row = ws.addRow([label, num(value)]);
    if (label === "") continue;
    row.getCell(2).numFmt = typeof value === "string" ? "General" : MONEY;
    if (opt?.strong) row.font = { bold: true };
    if (opt?.warn && typeof value !== "string" && num(value) < 0)
      row.getCell(2).font = { bold: true, color: { argb: "FFB3261E" } };
  }

  if (s.loss > 0n) {
    ws.addRow([]);
    const r = ws.addRow(["Thất thoát (nhà thầu vỡ hợp đồng)", num(s.loss)]);
    r.getCell(2).numFmt = MONEY;
    r.font = { bold: true, color: { argb: "FFB3261E" } };
  }

  ws.addRow([]);
  ws.addRow([`Nhóm có dự toán: ${idx.snap.groups.filter((g) => g.budget !== null).length}/${idx.snap.groups.length}`])
    .font = { size: 10, color: { argb: MUTED } };
}

function sheetDetail(wb: ExcelJS.Workbook, snap: Snapshot, idx: Idx): void {
  const ws = wb.addWorksheet("Chi tiết");
  ws.columns = [
    { width: 8 },
    { width: 42 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
    { width: 14 },
    { width: 30 },
  ];
  header(ws, [
    "Mã",
    "Nhóm / Hạng mục",
    "Dự toán",
    "Phát sinh",
    "Đã chi",
    "Còn phải trả",
    "Trạng thái",
    "Ghi chú",
  ]);

  for (const g of snap.groups) {
    const gs = groupStats(idx, g);
    const gr = ws.addRow([
      g.code,
      g.name,
      g.budget === null ? "" : num(g.budget),
      num(gs.variationTotal),
      num(gs.totals.paid),
      num(gs.committedRemaining),
      gs.status === "OVER" ? "Vượt dự toán" : "",
      g.budget === null ? "Nhóm chưa có dự toán" : "",
    ]);
    gr.font = { bold: true };
    gr.eachCell((c) => {
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SOFT } };
    });
    money(gr, [3, 4, 5, 6]);

    for (const item of idx.itemsByGroup.get(g.id) ?? []) {
      if (item.archived) continue;
      const st = itemStats(idx, item);
      const r = ws.addRow([
        item.code,
        `    ${item.name}`,
        item.budget === null ? "" : num(item.budget),
        num(st.variationTotal ?? 0n),
        num(st.totals.paid),
        num(st.committedRemaining ?? 0n),
        STATUS_WORD[st.status],
        item.note ?? "",
      ]);
      money(r, [3, 4, 5, 6]);
      if (st.status === "OVER") r.getCell(7).font = { color: { argb: "FFB3261E" }, bold: true };
    }
  }
  ws.views = [{ state: "frozen", ySplit: 1 }];
}

const STATUS_WORD: Record<string, string> = {
  NO_BUDGET: "Chưa có dự toán",
  NOT_SPENT: "Chưa chi",
  IN_PROGRESS: "Đang làm",
  COMPLETE: "Xong",
  OVER: "Vượt",
};

function sheetLedger(wb: ExcelJS.Workbook, snap: Snapshot, idx: Idx): void {
  const ws = wb.addWorksheet("Sổ chi lẻ");
  ws.columns = [
    { width: 12 },
    { width: 8 },
    { width: 30 },
    { width: 44 },
    { width: 18 },
    { width: 24 },
    { width: 14 },
    { width: 30 },
  ];
  header(ws, [
    "Ngày",
    "Mã mục",
    "Hạng mục",
    "Diễn giải",
    "Số tiền",
    "Nhà cung cấp",
    "Tình trạng",
    "Ghi chú",
  ]);

  const sorted = [...snap.expenses].sort(
    (a, b) => (a.date?.getTime() ?? 0) - (b.date?.getTime() ?? 0) || a.id.localeCompare(b.id),
  );

  for (const e of sorted) {
    const item = idx.itemById.get(e.itemId);
    const r = ws.addRow([
      e.date ? e.date.toLocaleDateString("vi-VN") : "",
      item?.code ?? "",
      item?.name ?? "",
      e.description,
      e.amount === null ? "Chưa có giá" : num(e.amount),
      e.vendorId ? (idx.vendorById.get(e.vendorId)?.name ?? "") : "",
      statusWord(e),
      e.note ?? "",
    ]);
    if (e.amount !== null) r.getCell(5).numFmt = MONEY;
    else r.getCell(5).font = { color: { argb: "FFA15C07" } };
    if (e.status === "UNPAID") r.getCell(7).font = { color: { argb: "FFA15C07" } };
  }

  const paid = snap.expenses.reduce(
    (a, e) => (e.status === "PAID" && e.amount !== null ? a + e.amount : a),
    0n,
  );
  const debt = snap.expenses.reduce(
    (a, e) => (e.status === "UNPAID" && e.amount !== null ? a + e.amount : a),
    0n,
  );
  ws.addRow([]);
  const t1 = ws.addRow(["", "", "", "Tổng đã trả", num(paid)]);
  const t2 = ws.addRow(["", "", "", "Tổng còn nợ", num(debt)]);
  for (const r of [t1, t2]) {
    r.font = { bold: true };
    r.getCell(5).numFmt = MONEY;
  }
  ws.views = [{ state: "frozen", ySplit: 1 }];
}

function statusWord(e: Snapshot["expenses"][number]): string {
  if (e.kind === "RECOVERY") return "Thu hồi";
  if (e.amount === null) return "Chưa có giá";
  if (e.status === "UNPAID") return e.isEstimate ? "Nợ (tạm tính)" : "Chưa trả";
  return e.isDeposit ? "Đã trả (cọc)" : "Đã trả";
}

function sheetPlan(wb: ExcelJS.Workbook, idx: Idx): void {
  const ws = wb.addWorksheet("Kế hoạch mua");
  ws.columns = [
    { width: 26 },
    { width: 44 },
    { width: 8 },
    { width: 10 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
    { width: 14 },
    { width: 30 },
  ];
  header(ws, [
    "Đợt",
    "Món",
    "SL",
    "ĐVT",
    "Đơn giá tầm trung",
    "Đơn giá tiết kiệm",
    "Thành tiền tầm trung",
    "Thành tiền tiết kiệm",
    "Trạng thái",
    "Ghi chú",
  ]);

  const totals = planTotals(idx);
  for (const phase of totals.phases) {
    for (const l of phase.lines) {
      const r = ws.addRow([
        PHASE_LABEL[phase.phase],
        l.line.name,
        l.line.qty,
        l.line.unit,
        num(l.line.priceMid),
        num(l.line.priceSaving),
        num(l.mid),
        num(l.saving),
        PLAN_WORD[l.line.status] ?? l.line.status,
        l.line.note ?? "",
      ]);
      money(r, [5, 6, 7, 8]);
      if (!l.counted) r.font = { color: { argb: MUTED } };
    }
    const sub = ws.addRow([
      "",
      `Cộng ${PHASE_LABEL[phase.phase]} (chưa mua)`,
      "",
      "",
      "",
      "",
      num(phase.midRaw),
      num(phase.savingRaw),
    ]);
    sub.font = { bold: true };
    money(sub, [7, 8]);
    ws.addRow([]);
  }

  const raw = ws.addRow(["", "Tổng còn phải mua", "", "", "", "", num(totals.midRaw), num(totals.savingRaw)]);
  const fin = ws.addRow([
    "",
    `Tổng cộng (đã cộng ${totals.contingencyPct}% dự phòng, làm tròn 100.000)`,
    "",
    "",
    "",
    "",
    num(totals.mid),
    num(totals.saving),
  ]);
  for (const r of [raw, fin]) {
    r.font = { bold: true };
    money(r, [7, 8]);
  }
  ws.views = [{ state: "frozen", ySplit: 1 }];
}

const PLAN_WORD: Record<string, string> = {
  TODO: "Chưa mua",
  DONE: "Đã mua",
  DEFERRED: "Hoãn",
};

// --- tiện ích nhỏ -----------------------------------------------------------

function num(v: bigint | number | string): number {
  if (typeof v === "bigint") return Number(v);
  if (typeof v === "number") return v;
  return 0;
}

function title(ws: ExcelJS.Worksheet, text: string): void {
  const r = ws.addRow([text]);
  r.font = { bold: true, size: 14, color: { argb: INK } };
}

function header(ws: ExcelJS.Worksheet, cells: string[]): void {
  const r = ws.addRow(cells);
  r.font = { bold: true };
  r.eachCell((c) => {
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SOFT } };
    c.border = { bottom: { style: "thin", color: { argb: LINE } } };
  });
}

function money(row: ExcelJS.Row, cols: number[]): void {
  for (const c of cols) row.getCell(c).numFmt = MONEY;
}
