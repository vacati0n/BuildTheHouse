import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { fetchSnapshot } from "@/lib/snapshot-map";
import { computeSummary } from "@/lib/finance/summary";

/**
 * Kiểm tra đường đi thật: seed → SQLite → Snapshot → chỉ số.
 *
 * Tự dựng một database tạm rồi nạp seed vào đó, KHÔNG đọc dev.db: nếu đọc
 * dev.db thì mỗi lần thử tay trên trình duyệt lại làm test đỏ, mà test đỏ vì
 * dữ liệu thử nghiệm thì chẳng nói lên điều gì.
 */
let dir = "";
let prisma: PrismaClient;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "qlxn-test-"));
  const url = `file:${join(dir, "test.db").replace(/\\/g, "/")}`;
  const env = { ...process.env, DATABASE_URL: url };
  // Gọi thẳng file js của prisma và tsx, không qua npx: không cần shell nên
  // chạy giống nhau trên Windows và Linux.
  const run = (script: string, args: string[]) =>
    execFileSync(process.execPath, [join("node_modules", script), ...args], {
      env,
      stdio: "ignore",
    });
  run("prisma/build/index.js", ["db", "push", "--skip-generate"]);
  run("tsx/dist/cli.mjs", ["prisma/seed.ts"]);
  prisma = new PrismaClient({ datasources: { db: { url } } });
}, 180_000);

afterAll(async () => {
  await prisma?.$disconnect();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

describe("Seed trong DB cho ra đúng các chỉ số mục 9", () => {
  it("khớp toàn bộ bảng kỳ vọng", async () => {
    const snap = await fetchSnapshot(prisma);
    const s = computeSummary(snap);

    expect(s.spent).toBe(2_243_690_810n);
    expect(s.remainingVsBudget).toBe(256_309_190n);
    expect(s.debt).toBe(26_745_000n);
    expect(s.pendingPriceCount).toBe(2);
    expect(s.committedRemain).toBe(470_861_330n);
    expect(s.forecastNow).toBe(2_741_297_140n);
    expect(s.planRemainMid).toBe(287_700_000n);
    expect(s.planRemainSaving).toBe(204_100_000n);
    expect(s.forecastDoneMid).toBe(3_028_997_140n);
    expect(s.forecastDoneSaving).toBe(2_945_397_140n);
    expect(s.loss).toBe(71_000_000n);

    const main = s.contracts.find((c) => c.contract.baseValue === 1_610_000_000n)!;
    expect(main.total).toBe(1_816_514_858n);
    expect(main.paid).toBe(1_576_014_858n);
    expect(main.remaining).toBe(240_500_000n);
    expect(main.overpaid[0]?.variance).toBe(1_000_000n);
  });

  it("từ khoá đoán hạng mục đã được học từ sổ chi", async () => {
    const rules = await prisma.keywordRule.count();
    expect(rules).toBeGreaterThan(50);
  });
});
