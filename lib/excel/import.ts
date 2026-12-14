import ExcelJS from "exceljs";
import { fold, nfc } from "@/lib/text";
import { parseMoneyInput } from "@/lib/parse/money";

/**
 * KHÔNG import "server-only": hàm thuần, nhận ArrayBuffer và trả dữ liệu đã đọc.
 * Quyền do lib/actions/import.ts kiểm tra trước khi gọi.
 *
 * Đọc file Excel hiện tại (mục 6.7). Chỉ ĐỌC và dựng bản xem trước — việc ghi
 * vào database do lib/actions/import.ts làm sau khi người dùng xác nhận.
 *
 * Tên tab và tên cột được dò theo nghĩa (bỏ dấu, không phân biệt hoa thường),
 * vì file thật thường có thêm dòng tiêu đề, cột trống hoặc viết tắt khác nhau.
 */

export type RowIssue = { level: "error" | "warning"; message: string };

export interface DetailRow {
  sheet: string;
  line: number;
  code: string;
  name: string;
  isGroup: boolean;
  groupCode: string | null;
  budget: bigint | null;
  variation: bigint | null;
  directPaid: bigint | null;
  note: string | null;
  issues: RowIssue[];
}

export interface LedgerRow {
  sheet: string;
  line: number;
  date: Date | null;
  itemCode: string | null;
  description: string;
  amount: bigint | null;
  vendor: string | null;
  unpaid: boolean;
  note: string | null;
  issues: RowIssue[];
}

export interface PlanRow {
  sheet: string;
  line: number;
  phase: "NOW" | "INSTALL" | "MOVE_IN";
  name: string;
  qty: number;
  unit: string;
  priceMid: bigint | null;
  priceSaving: bigint | null;
  note: string | null;
  issues: RowIssue[];
}

export interface ImportPreview {
  sheetsFound: string[];
  sheetsMissing: string[];
  detail: DetailRow[];
  ledger: LedgerRow[];
  plan: PlanRow[];
  errorCount: number;
  warningCount: number;
}

const SHEET_HINTS = {
  detail: ["chi tiet"],
  ledger: ["so chi le", "so chi", "chi le"],
  plan: ["ke hoach mua", "ke hoach"],
};

export async function readWorkbook(buffer: ArrayBuffer): Promise<ImportPreview> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  const sheets = wb.worksheets;
  const detailWs = pickSheet(sheets, SHEET_HINTS.detail);
  const ledgerWs = pickSheet(sheets, SHEET_HINTS.ledger);
  const planWs = pickSheet(sheets, SHEET_HINTS.plan);

  const found: string[] = [];
  const missing: string[] = [];
  for (const [label, ws] of [
    ["Chi tiết", detailWs],
    ["Sổ chi lẻ", ledgerWs],
    ["Kế hoạch mua", planWs],
  ] as const) {
    if (ws) found.push(`${label} (${ws.name})`);
    else missing.push(label);
  }

  const detail = detailWs ? readDetail(detailWs) : [];
  const ledger = ledgerWs ? readLedger(ledgerWs) : [];
  const plan = planWs ? readPlan(planWs) : [];

  const all = [...detail, ...ledger, ...plan];
  return {
    sheetsFound: found,
    sheetsMissing: missing,
    detail,
    ledger,
    plan,
    errorCount: all.reduce((a, r) => a + r.issues.filter((i) => i.level === "error").length, 0),
    warningCount: all.reduce((a, r) => a + r.issues.filter((i) => i.level === "warning").length, 0),
  };
}

// --- đọc từng tab -----------------------------------------------------------

function readDetail(ws: ExcelJS.Worksheet): DetailRow[] {
  const head = findHeader(ws, ["ma", "nhom", "hang muc", "muc"]);
  const col = columnMap(ws, head);
  const out: DetailRow[] = [];

  ws.eachRow((row, line) => {
    if (line <= head) return;
    const code = text(cell(row, col, ["ma", "ma so", "stt"]));
    const name = text(cell(row, col, ["hang muc", "noi dung", "ten", "nhom"]));
    if (!code && !name) return;
    if (!code && isSummaryRow(name)) return;

    const issues: RowIssue[] = [];
    const isGroup = /^\d+$/.test(code);
    const groupCode = isGroup ? null : (code.split(".")[0] ?? null);

    if (!code) issues.push({ level: "error", message: "Thiếu mã nhóm/mục" });
    else if (!/^\d+(\.\d+)?$/.test(code))
      issues.push({ level: "error", message: `Mã "${code}" không theo dạng 1 hoặc 1.2` });
    if (!name) issues.push({ level: "error", message: "Thiếu tên" });

    out.push({
      sheet: ws.name,
      line,
      code,
      name,
      isGroup,
      groupCode,
      budget: money(cell(row, col, ["du toan", "ngan sach", "dự toán"]), issues, "Dự toán"),
      variation: money(cell(row, col, ["phat sinh"]), issues, "Phát sinh"),
      directPaid: money(cell(row, col, ["da chi", "da tra", "thanh toan"]), issues, "Đã chi"),
      note: text(cell(row, col, ["ghi chu"])) || null,
      issues,
    });
  });

  return out;
}

function readLedger(ws: ExcelJS.Worksheet): LedgerRow[] {
  const head = findHeader(ws, ["dien giai", "noi dung", "so tien"]);
  const col = columnMap(ws, head);
  const out: LedgerRow[] = [];

  ws.eachRow((row, line) => {
    if (line <= head) return;
    const description = text(cell(row, col, ["dien giai", "noi dung", "khoan chi"]));
    if (!description || isSummaryRow(description)) return;

    const issues: RowIssue[] = [];
    const rawAmount = cell(row, col, ["so tien", "thanh tien", "gia tri"]);
    const amount = money(rawAmount, issues, "Số tiền");
    const statusText = fold(text(cell(row, col, ["tinh trang", "trang thai", "da tra"])));
    const unpaid = /chua tra|no|chua thanh toan/.test(statusText);

    if (amount === null && rawAmount !== null && String(rawAmount).trim() !== "")
      issues.push({ level: "warning", message: "Không đọc được số tiền — sẽ ghi là chưa có giá" });

    out.push({
      sheet: ws.name,
      line,
      date: date(cell(row, col, ["ngay", "thoi gian"])),
      itemCode: text(cell(row, col, ["ma muc", "ma", "hang muc"])) || null,
      description,
      amount,
      vendor: text(cell(row, col, ["nha cung cap", "ncc", "nguoi ban"])) || null,
      unpaid,
      note: text(cell(row, col, ["ghi chu"])) || null,
      issues,
    });
  });

  return out;
}

function readPlan(ws: ExcelJS.Worksheet): PlanRow[] {
  const head = findHeader(ws, ["mon", "ten", "gia", "dot"]);
  const col = columnMap(ws, head);
  const out: PlanRow[] = [];
  let phase: "NOW" | "INSTALL" | "MOVE_IN" = "NOW";

  ws.eachRow((row, line) => {
    if (line <= head) return;
    const phaseText = fold(text(cell(row, col, ["dot", "giai doan"])));
    if (phaseText) phase = phaseOf(phaseText, phase);

    const name = text(cell(row, col, ["mon", "ten", "hang muc", "noi dung"]));
    if (!name || isSummaryRow(name)) return;

    const issues: RowIssue[] = [];
    const priceMid = money(cell(row, col, ["tam trung", "gia tam trung", "don gia"]), issues, "Giá tầm trung");
    const priceSaving = money(cell(row, col, ["tiet kiem", "gia tiet kiem"]), issues, "Giá tiết kiệm");
    const qtyRaw = cell(row, col, ["sl", "so luong"]);
    const qty = Math.max(1, Math.round(Number(qtyRaw) || 1));

    if (priceMid === null) issues.push({ level: "error", message: "Thiếu giá tầm trung" });
    if (priceSaving !== null && priceMid !== null && priceSaving > priceMid)
      issues.push({ level: "warning", message: "Giá tiết kiệm cao hơn giá tầm trung" });

    out.push({
      sheet: ws.name,
      line,
      phase,
      name,
      qty,
      unit: text(cell(row, col, ["dvt", "don vi"])) || "gói",
      priceMid,
      priceSaving: priceSaving ?? priceMid,
      note: text(cell(row, col, ["ghi chu"])) || null,
      issues,
    });
  });

  return out;
}

function phaseOf(t: string, fallback: "NOW" | "INSTALL" | "MOVE_IN") {
  if (/dot 1|ngay bay gio|ngay/.test(t)) return "NOW" as const;
  if (/dot 2|lap thiet bi|lap dat/.test(t)) return "INSTALL" as const;
  if (/dot 3|don vao|truoc khi don/.test(t)) return "MOVE_IN" as const;
  return fallback;
}


/**
 * Dòng tổng cộng của bảng, không phải dữ liệu.
 * File Excel của người dùng (và cả file do chính app xuất ra) đều có các dòng
 * "Tổng đã trả", "Cộng ĐỢT 1"… Đọc nhầm chúng thành khoản chi sẽ làm tổng gấp đôi.
 */
function isSummaryRow(text: string): boolean {
  return /^(tong|cong|luy ke|tich luy)\b/.test(fold(text));
}

// --- tiện ích đọc ô ---------------------------------------------------------

function pickSheet(sheets: ExcelJS.Worksheet[], hints: string[]): ExcelJS.Worksheet | null {
  for (const hint of hints) {
    const hit = sheets.find((s) => fold(s.name).includes(hint));
    if (hit) return hit;
  }
  return null;
}

/** Dòng tiêu đề = dòng đầu tiên trong 12 dòng đầu chứa ít nhất 2 từ gợi ý. */
function findHeader(ws: ExcelJS.Worksheet, hints: string[]): number {
  let best = 1;
  let bestScore = 0;
  for (let i = 1; i <= Math.min(12, ws.rowCount); i++) {
    const row = ws.getRow(i);
    let score = 0;
    row.eachCell((c) => {
      const t = fold(String(c.value ?? ""));
      if (hints.some((h) => t.includes(h))) score += 1;
    });
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return bestScore >= 2 ? best : 1;
}

function columnMap(ws: ExcelJS.Worksheet, headerRow: number): Map<string, number> {
  const map = new Map<string, number>();
  ws.getRow(headerRow).eachCell((c, i) => {
    const key = fold(String(c.value ?? ""));
    if (key) map.set(key, i);
  });
  return map;
}

function cell(row: ExcelJS.Row, col: Map<string, number>, names: string[]): unknown {
  for (const n of names) {
    for (const [key, i] of col) {
      if (key.includes(n)) {
        const v = row.getCell(i).value;
        if (v !== null && v !== undefined && String(v).trim() !== "") return v;
      }
    }
  }
  return null;
}

function text(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "object" && v !== null && "richText" in v) {
    const rt = (v as { richText: { text: string }[] }).richText;
    return nfc(rt.map((r) => r.text).join("")).trim();
  }
  if (typeof v === "object" && v !== null && "text" in v)
    return nfc(String((v as { text: unknown }).text)).trim();
  return nfc(String(v)).trim();
}

function money(v: unknown, issues: RowIssue[], label: string): bigint | null {
  if (v === null || v === undefined || String(v).trim() === "") return null;
  if (typeof v === "number") {
    if (!Number.isFinite(v)) {
      issues.push({ level: "error", message: `${label}: không phải số` });
      return null;
    }
    return BigInt(Math.round(v));
  }
  if (typeof v === "object" && v !== null && "result" in v) {
    const r = (v as { result: unknown }).result;
    return typeof r === "number" ? BigInt(Math.round(r)) : null;
  }
  const parsed = parseMoneyInput(text(v));
  if (parsed === null && text(v) !== "") {
    issues.push({ level: "warning", message: `${label}: không đọc được "${text(v)}"` });
  }
  return parsed;
}

function date(v: unknown): Date | null {
  if (v instanceof Date) return v;
  if (typeof v === "number" && v > 20000 && v < 60000) {
    // số ngày của Excel, mốc 1899-12-30
    return new Date(Date.UTC(1899, 11, 30) + v * 86400000);
  }
  const t = text(v);
  const m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(t);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  return null;
}
