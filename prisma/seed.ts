/**
 * Nạp seed-data.json (trích từ Quan_ly_chi_phi_lam_nha_chi_tiet.xlsx, 15/12/2026).
 *
 * Quy đổi theo mục 9 REQUIREMENTS.md:
 *  - "khoản trả trực tiếp" → Expense gắn Milestone / Variation tương ứng
 *  - nhóm 2 → Contract "Thầu chính" với mốc lấy từ các mục 2.1–2.12
 *  - mục 7.2 → Contract gỗ tự nhiên, status TERMINATED_DEFAULT
 *  - đợt 2 (192tr) → phân bổ 162tr cho mốc GĐ2 + 30tr cho phát sinh móng (trả dư 1tr)
 */
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import { projectDbFrom } from "../lib/project-scope";
import { keyphrases } from "../lib/keywords";
import { nfc, nfcOrNull } from "../lib/text";

const prisma = new PrismaClient();
const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, "..");

type RawGroup = { code: string; name: string; budget: number | null };
type RawItem = {
  code: string;
  group: string;
  name: string;
  vendor: string | null;
  budget: number | null;
  variation: number | null;
  note: string | null;
};
type RawDirect = { item: string; description: string; amount: number; status: string; kind: string };
type RawExpense = {
  item: string;
  description: string;
  amount: number | null;
  vendor: string | null;
  note: string | null;
  status: string;
};
type RawPlan = {
  phase: string;
  group: string;
  name: string;
  qty: number;
  unit: string;
  price_mid: number;
  price_saving: number;
  deferrable: boolean;
  status: string;
  note: string | null;
};
type SeedFile = {
  project: { name: string; budget: number; currency: string };
  groups: RawGroup[];
  items: RawItem[];
  direct_payments: RawDirect[];
  expenses: RawExpense[];
  purchase_plan: RawPlan[];
  expected_kpis: Record<string, number>;
};

const MAIN_CONTRACTOR = "Thầu chính – trọn gói phần thô + NC hoàn thiện";
const PAINT_SUPPLIER = "Cửa hàng sơn";
const WOOD_CONTRACTOR = "Thầu nội thất gỗ tự nhiên";
const PANEL_CONTRACTOR = "Thầu nội thất gỗ công nghiệp";

function phaseOf(raw: string): "NOW" | "INSTALL" | "MOVE_IN" {
  if (raw.includes("ĐỢT 1")) return "NOW";
  if (raw.includes("ĐỢT 2")) return "INSTALL";
  return "MOVE_IN";
}

function planStatus(raw: string): "TODO" | "DONE" | "DEFERRED" {
  if (raw === "done") return "DONE";
  if (raw === "deferred") return "DEFERRED";
  return "TODO";
}

export async function seed(): Promise<void> {
  // Dữ liệu nguồn ở dạng NFD — chuẩn hoá về NFC trước khi so khớp hay lưu.
  const data = JSON.parse(
    readFileSync(join(ROOT, "seed-data.json"), "utf8").normalize("NFC"),
  ) as SeedFile;

  // Xoá sạch theo thứ tự khoá ngoại.
  await prisma.$transaction([
    prisma.auditLog.deleteMany(),
    prisma.attachment.deleteMany(),
    prisma.expenseAllocation.deleteMany(),
    prisma.expense.deleteMany(),
    prisma.keywordRule.deleteMany(),
    prisma.planLine.deleteMany(),
    prisma.milestone.deleteMany(),
    prisma.variation.deleteMany(),
    prisma.contract.deleteMany(),
    prisma.item.deleteMany(),
    prisma.categoryGroup.deleteMany(),
    prisma.vendor.deleteMany(),
    prisma.shareLink.deleteMany(),
    prisma.project.deleteMany(),
  ]);

  const project = await prisma.project.create({
    data: {
      name: data.project.name,
      budget: BigInt(data.project.budget),
      currency: data.project.currency,
      contingencyPct: 5,
      nearLimitPct: 90,
    },
  });

  // Từ đây trở xuống KHÔNG dùng `prisma` trần nữa mà dùng `db`: lớp bọc tự
  // gắn `projectId` của dự án vừa tạo vào mọi dòng. Seed cũng là một bài kiểm
  // chứng nhỏ cho chốt chặn — quên bọc là Prisma ném lỗi ngay dòng đầu tiên.
  const db = projectDbFrom(prisma, project.id);

  // --- Nhóm & mục ---------------------------------------------------------
  const groupId = new Map<string, string>();
  for (const [i, g] of data.groups.entries()) {
    const row = await db.categoryGroup.create({
      data: {
        code: g.code,
        name: g.name,
        budget: g.budget === null ? null : BigInt(g.budget),
        sortOrder: i,
      },
    });
    groupId.set(g.code, row.id);
  }

  const itemId = new Map<string, string>();
  for (const [i, it] of data.items.entries()) {
    const row = await db.item.create({
      data: {
        code: it.code,
        name: it.name,
        groupId: groupId.get(it.group)!,
        budget: it.budget === null ? null : BigInt(it.budget),
        note: it.note,
        sortOrder: i,
      },
    });
    itemId.set(it.code, row.id);
  }

  // --- Nhà cung cấp / nhà thầu -------------------------------------------
  const vendorId = new Map<string, string>();
  const ensureVendor = async (
    name: string,
    type: "CONTRACTOR" | "SUPPLIER" | "WORKER" | "OTHER",
    status: "ACTIVE" | "DEFAULTED" | "CLOSED" = "ACTIVE",
    note?: string,
  ): Promise<string> => {
    const existing = vendorId.get(name);
    if (existing) return existing;
    const row = await db.vendor.create({ data: { name, type, status, note: note ?? null } });
    vendorId.set(name, row.id);
    return row.id;
  };

  await ensureVendor(MAIN_CONTRACTOR, "CONTRACTOR");
  await ensureVendor(PANEL_CONTRACTOR, "CONTRACTOR");
  await ensureVendor(
    WOOD_CONTRACTOR,
    "CONTRACTOR",
    "DEFAULTED",
    "Bỏ trốn, bỏ xưởng, mất liên lạc (12/2026). Đã ứng 71tr.",
  );
  for (const e of data.expenses) if (e.vendor) await ensureVendor(e.vendor, "SUPPLIER");
  // Cửa hàng sơn cho ghi sổ, chốt cuối công trình (bối cảnh #3) — gán cho các khoản sơn.
  await ensureVendor(
    PAINT_SUPPLIER,
    "SUPPLIER",
    "ACTIVE",
    "Cho ghi sổ, chốt khi xong công trình. Anh báo tổng đã lấy ~60tr (14/12).",
  );

  // --- Hợp đồng thầu chính (nhóm 2) --------------------------------------
  const mainContract = await db.contract.create({
    data: {
      vendorId: vendorId.get(MAIN_CONTRACTOR)!,
      groupId: groupId.get("2")!,
      title: "HĐ trọn gói phần thô + nhân công hoàn thiện",
      baseValue: 1_610_000_000n,
      status: "ACTIVE",
      note: "Thanh toán theo 10 giai đoạn + bàn giao + bảo hành giữ lại 12 tháng.",
    },
  });

  const milestoneId = new Map<string, string>();
  const group2Items = data.items.filter((i) => i.group === "2");
  let order = 0;
  for (const it of group2Items) {
    if (it.budget === null) continue; // 2.6 và 2.13 là phát sinh, không phải mốc
    const kind = it.name.startsWith("Bàn giao")
      ? "HANDOVER"
      : it.name.startsWith("Bảo hành")
        ? "RETENTION"
        : "ADVANCE";
    const row = await db.milestone.create({
      data: {
        contractId: mainContract.id,
        itemId: itemId.get(it.code)!,
        name: it.name,
        plannedAmount: BigInt(it.budget),
        kind,
        sortOrder: order++,
      },
    });
    milestoneId.set(it.code, row.id);
  }

  const variationId = new Map<string, string>();
  for (const it of group2Items) {
    if (it.variation === null) continue;
    const row = await db.variation.create({
      data: {
        contractId: mainContract.id,
        itemId: itemId.get(it.code)!,
        name: it.name,
        estimatedAmount: BigInt(it.variation),
        status: "ESTIMATED",
        note: it.note,
        sortOrder: order++,
      },
    });
    variationId.set(it.code, row.id);
  }

  // --- Hợp đồng nội thất gỗ ----------------------------------------------
  await db.contract.create({
    data: {
      vendorId: vendorId.get(PANEL_CONTRACTOR)!,
      itemId: itemId.get("7.1")!,
      title: "HĐ nội thất gỗ công nghiệp",
      baseValue: 147_951_330n,
      status: "ACTIVE",
    },
  });

  await db.contract.create({
    data: {
      vendorId: vendorId.get(WOOD_CONTRACTOR)!,
      itemId: itemId.get("7.2")!,
      title: "HĐ nội thất gỗ tự nhiên (cửa chính, cửa sổ, đồ rời)",
      baseValue: 150_000_000n,
      status: "TERMINATED_DEFAULT",
      terminatedAt: new Date("2026-12-01T00:00:00Z"),
      note:
        "Thầu bỏ trốn, bỏ xưởng, mất liên lạc (12/2026). Đã ứng 71tr (10 + 5 + 35 + 21). " +
        "Hạng mục làm lại: 7.7 — tự mua gỗ, thuê thợ.",
    },
  });

  // --- Khoản chi ----------------------------------------------------------
  const DEPOSIT_RE = /\bcọc\b/i;
  const ESTIMATE_RE = /tạm\s*tính/i;

  // 1) Khoản trả trực tiếp (chủ yếu các đợt thầu chính)
  for (const p of data.direct_payments) {
    const mid = milestoneId.get(p.item) ?? null;
    const vid = p.item === "2.6" ? (variationId.get("2.6") ?? null) : null;
    const isSplitStage2 = p.item === "2.2";
    const vendorFor = p.item.startsWith("2.") ? vendorId.get(MAIN_CONTRACTOR)! : null;

    const expense = await db.expense.create({
      data: {
        itemId: itemId.get(p.item)!,
        vendorId: vendorFor,
        description: p.description,
        amount: BigInt(p.amount),
        status: "PAID",
        kind: "NORMAL",
        milestoneId: isSplitStage2 ? null : mid,
        variationId: isSplitStage2 ? null : vid,
      },
    });

    if (isSplitStage2) {
      // 192tr = 162tr cho mốc GĐ2 (kế hoạch 161tr → trả dư 1tr) + 30tr cho phát sinh móng.
      await db.expenseAllocation.createMany({
        data: [
          { expenseId: expense.id, milestoneId: milestoneId.get("2.2")!, amount: 162_000_000n },
          { expenseId: expense.id, variationId: variationId.get("2.13")!, amount: 30_000_000n },
        ],
      });
    }
  }

  // 2) Sổ chi lẻ
  for (const e of data.expenses) {
    // Mục 4.7 = sơn: gom về cửa hàng sơn để màn hình Công nợ chốt sổ được.
    const vendorName = e.vendor ?? (e.item === "4.7" ? PAINT_SUPPLIER : null);
    await db.expense.create({
      data: {
        itemId: itemId.get(e.item)!,
        vendorId: vendorName ? vendorId.get(vendorName)! : null,
        description: e.description,
        amount: e.amount === null ? null : BigInt(e.amount),
        status: e.status === "unpaid" ? "UNPAID" : "PAID",
        isDeposit: DEPOSIT_RE.test(e.description),
        isEstimate: ESTIMATE_RE.test(e.description),
        kind: "NORMAL",
        note: e.note,
      },
    });
  }

  // --- Kế hoạch mua -------------------------------------------------------
  for (const [i, p] of data.purchase_plan.entries()) {
    await db.planLine.create({
      data: {
        phase: phaseOf(p.phase),
        name: p.name,
        groupLabel: p.group,
        qty: p.qty,
        unit: p.unit,
        priceMid: BigInt(p.price_mid),
        priceSaving: BigInt(p.price_saving),
        deferrable: p.deferrable,
        status: planStatus(p.status),
        note: p.note,
        sortOrder: i,
      },
    });
  }

  // --- Từ khoá đoán hạng mục (học từ lịch sử nhập) ------------------------
  const counts = new Map<string, Map<string, number>>();
  for (const e of data.expenses) {
    const target = itemId.get(e.item);
    if (!target) continue;
    for (const phrase of keyphrases(e.description)) {
      const bucket = counts.get(phrase) ?? new Map<string, number>();
      bucket.set(target, (bucket.get(target) ?? 0) + 1);
      counts.set(phrase, bucket);
    }
  }
  const rules: { keyword: string; itemId: string; hits: number }[] = [];
  for (const [keyword, bucket] of counts) {
    const ranked = [...bucket.entries()].sort((a, b) => b[1] - a[1]);
    const top = ranked[0]!;
    const second = ranked[1];
    // Chỉ giữ từ khoá trỏ rõ ràng về một mục.
    if (second && second[1] >= top[1]) continue;
    rules.push({ keyword, itemId: top[0], hits: top[1] });
  }
  if (rules.length > 0) await db.keywordRule.createMany({ data: rules });

  const expenseCount = await db.expense.count();
  console.log(
    `Đã nạp: ${data.groups.length} nhóm, ${data.items.length} mục, ${expenseCount} khoản chi, ` +
      `${data.purchase_plan.length} dòng kế hoạch, ${rules.length} từ khoá.`,
  );
}

const invokedDirectly = process.argv[1]
  ? fileURLToPath(import.meta.url) === process.argv[1] ||
    process.argv[1].endsWith("seed.ts")
  : false;

if (invokedDirectly) {
  seed()
    .then(() => prisma.$disconnect())
    .catch(async (err) => {
      console.error(err);
      await prisma.$disconnect();
      process.exit(1);
    });
}
