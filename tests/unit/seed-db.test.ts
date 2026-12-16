import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { dungSchema, xoaSchema } from "../pg-schema";
import { fetchSnapshot } from "@/lib/snapshot-map";
import { computeSummary } from "@/lib/finance/summary";

/**
 * Kiểm tra đường đi thật: seed → Postgres → Snapshot → chỉ số.
 *
 * Tự dựng một schema riêng rồi nạp seed vào đó, KHÔNG đọc database của
 * `npm run dev`: nếu đọc nó thì mỗi lần thử tay trên trình duyệt lại làm test
 * đỏ, mà test đỏ vì dữ liệu thử nghiệm thì chẳng nói lên điều gì.
 */
/** Schema riêng của file test này. Không file test nào khác được trùng tên. */
const SCHEMA = "test_seed";

let prisma: PrismaClient;

beforeAll(() => {
  const url = dungSchema(SCHEMA, "prisma/seed.ts");
  prisma = new PrismaClient({ datasources: { db: { url } } });
}, 180_000);

afterAll(async () => {
  await prisma?.$disconnect();
  await xoaSchema(SCHEMA);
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
