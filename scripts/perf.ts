/**
 * Mục 7 — "mọi màn hình < 1s với 5.000 khoản chi".
 *
 * Nhân dữ liệu seed lên 5.000 khoản chi trong một database tạm rồi đo đúng phần
 * máy chủ phải làm mỗi lần mở trang: đọc toàn bộ snapshot, dựng index, tính mọi
 * chỉ số của Tổng quan, Hạng mục, Hợp đồng, Công nợ và Kế hoạch mua.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { fetchSnapshot } from "../lib/snapshot-map";
import { buildIndex } from "../lib/finance/index-snapshot";
import { computeSummary } from "../lib/finance/summary";
import { allGroupStats } from "../lib/finance/groups";
import { allContractStats } from "../lib/finance/contracts";
import { planTotals } from "../lib/finance/plan";
import { vendorDebts } from "../lib/finance/debts";

const TARGET = 5_000;
const BUDGET_MS = 1_000;

async function main(): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), "qlxn-perf-"));
  const url = `file:${join(dir, "perf.db").replace(/\\/g, "/")}`;
  const env = { ...process.env, DATABASE_URL: url };
  const run = (script: string, args: string[]) =>
    execFileSync(process.execPath, [join("node_modules", script), ...args], {
      env,
      stdio: "ignore",
    });

  console.log("Dựng database tạm và nạp seed…");
  run("prisma/build/index.js", ["db", "push", "--skip-generate"]);
  run("tsx/dist/cli.mjs", ["prisma/seed.ts"]);

  const prisma = new PrismaClient({ datasources: { db: { url } } });
  try {
    const base = await prisma.expense.findMany();
    const items = await prisma.item.findMany({ select: { id: true } });
    const itemIds = items.map((i) => i.id);

    const need = TARGET - base.length;
    console.log(`Nhân thêm ${need} khoản chi cho đủ ${TARGET}…`);

    const rows = [];
    for (let i = 0; i < need; i++) {
      const src = base[i % base.length]!;
      rows.push({
        // Script này chạy với client KHÔNG bọc (nó chỉ có đúng một dự án và cần
        // đo trên dữ liệu thô), nên `projectId` phải tự chép sang. Thiếu nó là
        // khoá ngoại từ chối ngay, không ghi được dòng mồ côi nào.
        projectId: src.projectId,
        itemId: itemIds[i % itemIds.length]!,
        description: `${src.description} #${i}`,
        amount: src.amount,
        date: src.date,
        status: src.status,
        vendorId: src.vendorId,
        isDeposit: src.isDeposit,
        isEstimate: src.isEstimate,
        kind: src.kind,
      });
    }
    for (let i = 0; i < rows.length; i += 500) {
      await prisma.expense.createMany({ data: rows.slice(i, i + 500) });
    }

    const total = await prisma.expense.count();
    console.log(`Tổng số khoản chi: ${total}\n`);

    // Đo 5 lần, lấy lần chậm nhất — người dùng cảm nhận lần chậm nhất, không
    // phải lần nhanh nhất.
    const times: number[] = [];
    for (let i = 0; i < 5; i++) {
      const t0 = performance.now();
      const snap = await fetchSnapshot(prisma);
      const idx = buildIndex(snap);
      computeSummary(snap);
      allGroupStats(idx);
      allContractStats(idx);
      planTotals(idx);
      vendorDebts(idx);
      times.push(performance.now() - t0);
    }

    const worst = Math.max(...times);
    const best = Math.min(...times);
    console.log(`Nhanh nhất: ${best.toFixed(0)} ms`);
    console.log(`Chậm nhất:  ${worst.toFixed(0)} ms`);
    console.log(`Ngưỡng:     ${BUDGET_MS} ms`);

    if (worst > BUDGET_MS) {
      console.error(`\n✗ Chậm hơn ngưỡng ${BUDGET_MS} ms.`);
      process.exitCode = 1;
    } else {
      console.log("\n✓ Đạt.");
    }
  } finally {
    await prisma.$disconnect();
    rmSync(dir, { recursive: true, force: true });
  }
}

void main();
