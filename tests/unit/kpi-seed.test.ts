import { describe, expect, it } from "vitest";
import { computeSummary } from "@/lib/finance/summary";
import { contractStats } from "@/lib/finance/contracts";
import { buildSeedSnapshot, MAIN_CONTRACT_ID, raw, WOOD_CONTRACT_ID } from "./helpers/seed-snapshot";

/**
 * Mục 9 — bảng "Kiểm thử bắt buộc". Seed phải ra đúng từng con số.
 */
const snap = buildSeedSnapshot();
const s = computeSummary(snap);
const kpi = raw.expected_kpis;

describe("Chỉ số tổng từ seed (mục 9)", () => {
  it("Đã chi = 2.243.690.810", () => {
    expect(s.spent).toBe(2_243_690_810n);
    expect(s.spent).toBe(BigInt(kpi["Đã chi"]!));
  });

  it("Còn lại so với ngân sách = 256.309.190", () => {
    expect(s.remainingVsBudget).toBe(256_309_190n);
    expect(s.remainingVsBudget).toBe(BigInt(kpi["Còn lại so với ngân sách"]!));
  });

  it("% ngân sách đã chi = 89,75%", () => {
    expect(s.spentPct).not.toBeNull();
    expect(s.spentPct!).toBeCloseTo(0.897476324, 9);
    expect((s.spentPct! * 100).toFixed(2)).toBe("89.75");
  });

  it("Công nợ = 26.745.000", () => {
    expect(s.debt).toBe(26_745_000n);
    expect(s.debt).toBe(BigInt(kpi["Công nợ: đã lấy hàng chưa thanh toán"]!));
  });

  it("Số khoản chưa có giá = 2", () => {
    expect(s.pendingPriceCount).toBe(2);
  });

  it("Còn phải trả theo HĐ / dự toán = 470.861.330", () => {
    expect(s.committedRemain).toBe(470_861_330n);
    expect(s.committedRemain).toBe(BigInt(kpi["Còn phải trả theo HĐ / dự toán"]!));
  });

  it("Dự báo tổng chi = 2.741.297.140", () => {
    expect(s.forecastNow).toBe(2_741_297_140n);
    expect(s.forecastNow).toBe(s.spent + s.debt + s.committedRemain);
  });

  it("Đã chi + công nợ = 2.270.435.810", () => {
    expect(s.spent + s.debt).toBe(2_270_435_810n);
  });

  it("Kế hoạch mua còn lại: tầm trung 287.700.000 / tiết kiệm 204.100.000", () => {
    expect(s.planRemainMid).toBe(287_700_000n);
    expect(s.planRemainSaving).toBe(204_100_000n);
  });

  it("Dự báo khi hoàn thiện: 3.028.997.140 / 2.945.397.140", () => {
    expect(s.forecastDoneMid).toBe(3_028_997_140n);
    expect(s.forecastDoneSaving).toBe(2_945_397_140n);
  });

  it("Thiếu so với ngân sách: −528.997.140 / −445.397.140", () => {
    expect(s.gapDoneMid).toBe(-528_997_140n);
    expect(s.gapDoneSaving).toBe(-445_397_140n);
    expect(s.gapNow).toBe(-241_297_140n);
  });

  it("Thầu chính: tổng 1.816.514.858 / đã trả 1.576.014.858 / còn lại 240.500.000", () => {
    const c = contractStats(s.idx, snap.contracts.find((x) => x.id === MAIN_CONTRACT_ID)!);
    expect(c.total).toBe(1_816_514_858n);
    expect(c.paid).toBe(1_576_014_858n);
    expect(c.remaining).toBe(240_500_000n);
  });

  it("Thất thoát (hợp đồng vỡ) = 71.000.000", () => {
    expect(s.loss).toBe(71_000_000n);
    const c = contractStats(s.idx, snap.contracts.find((x) => x.id === WOOD_CONTRACT_ID)!);
    expect(c.lossGross).toBe(71_000_000n);
    expect(c.remaining).toBe(0n);
  });

  it("Số mục vượt dự toán = 1", () => {
    const over = s.groups.flatMap((g) => g.items).filter((i) => i.status === "OVER");
    expect(over).toHaveLength(1);
  });

  it("Chi lẻ chưa chọn mục = 0", () => {
    const itemIds = new Set(snap.items.map((i) => i.id));
    expect(snap.expenses.every((e) => itemIds.has(e.itemId))).toBe(true);
  });
});

describe("Hợp đồng thầu chính — mốc & phát sinh", () => {
  const c = contractStats(s.idx, snap.contracts.find((x) => x.id === MAIN_CONTRACT_ID)!);

  it("phát hiện trả dư 1.000.000 ở đợt 2", () => {
    expect(c.overpaid).toHaveLength(1);
    expect(c.overpaid[0]!.variance).toBe(1_000_000n);
    expect(c.overpaid[0]!.milestone.name).toContain("giai đoạn 2");
  });

  it("đợt tiếp theo là giai đoạn 10 – 161.000.000", () => {
    expect(c.nextMilestone?.milestone.name).toContain("giai đoạn 10");
    expect(c.nextMilestone?.planned).toBe(161_000_000n);
  });

  it("tiền bảo hành giữ lại = 48.300.000", () => {
    expect(c.retention).toBe(48_300_000n);
  });

  it("còn phải trả trước bàn giao = 192.200.000", () => {
    // GĐ10 161tr + bàn giao 32,2tr (phát sinh đã trả xong)
    expect(c.remainingBeforeHandover).toBe(192_200_000n);
    // Hai phần cộng lại đúng bằng phần còn lại của hợp đồng (đã trừ 1tr trả dư đợt 2).
    expect(c.remainingBeforeHandover + c.retention).toBe(c.remaining);
  });

  it("phát sinh: móng 30tr đã trả đủ, cầu thang 176.514.858 đã trả đủ", () => {
    const mong = c.variations.find((v) => v.variation.name.includes("móng"))!;
    expect(mong.value).toBe(30_000_000n);
    expect(mong.paid).toBe(30_000_000n);
    const thang = c.variations.find((v) => v.variation.name.includes("cầu thang"))!;
    expect(thang.value).toBe(176_514_858n);
    expect(thang.paid).toBe(176_514_858n);
  });
});

describe("Nhóm hạng mục", () => {
  it("nhóm 2 dùng dự toán nhóm + phát sinh", () => {
    const g = s.groups.find((x) => x.group.code === "2")!;
    expect(g.planned).toBe(1_816_514_858n);
    expect(g.totals.paid).toBe(1_576_014_858n);
    expect(g.committedRemaining).toBe(240_500_000n);
    expect(g.budgetConflict).toBe(false);
  });

  it("nhóm 7 cộng từ các mục có dự toán", () => {
    const g = s.groups.find((x) => x.group.code === "7")!;
    expect(g.planned).toBe(368_951_330n);
    expect(g.committedRemaining).toBe(230_361_330n);
  });

  it("nhóm không có dự toán không làm âm số còn lại", () => {
    for (const g of s.groups) expect(g.committedRemaining >= 0n).toBe(true);
    const g3 = s.groups.find((x) => x.group.code === "3")!;
    expect(g3.planned).toBeNull();
    expect(g3.committedRemaining).toBe(0n);
  });
});
