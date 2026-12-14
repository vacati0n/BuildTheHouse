import { describe, expect, it } from "vitest";
import { computeSummary } from "@/lib/finance/summary";
import { contractStats } from "@/lib/finance/contracts";
import { itemStats } from "@/lib/finance/items";
import { buildIndex } from "@/lib/finance/index-snapshot";
import { roundTo, withContingency } from "@/lib/finance/money";
import { vendorDebts } from "@/lib/finance/debts";
import type { FinExpense, Snapshot } from "@/lib/finance/types";
import { buildSeedSnapshot, WOOD_CONTRACT_ID } from "./helpers/seed-snapshot";

function expense(over: Partial<FinExpense>): FinExpense {
  return {
    id: `x-${Math.random()}`,
    date: null,
    itemId: "i1",
    vendorId: null,
    description: "test",
    amount: 0n,
    status: "PAID",
    isEstimate: false,
    isDeposit: false,
    kind: "NORMAL",
    milestoneId: null,
    variationId: null,
    planLineId: null,
    note: null,
    allocations: [],
    ...over,
  };
}

/** Dự án tối giản: 1 nhóm, 1 mục. */
function tinySnapshot(expenses: FinExpense[], itemBudget: bigint | null = null): Snapshot {
  return {
    project: {
      id: "p",
      name: "Test",
      budget: 1_000_000_000n,
      currency: "VND",
      contingencyPct: 5,
      nearLimitPct: 90,
    },
    groups: [{ id: "g1", code: "1", name: "Nhóm 1", sortOrder: 0, budget: null }],
    items: [
      {
        id: "i1",
        groupId: "g1",
        code: "1.1",
        name: "Mục 1.1",
        budget: itemBudget,
        note: null,
        archived: false,
        sortOrder: 0,
      },
    ],
    vendors: [],
    contracts: [],
    milestones: [],
    variations: [],
    expenses,
    planLines: [],
  };
}

describe("5.1 — cấp khoản chi", () => {
  it("khoản chưa có giá không cộng vào bất kỳ tổng nào, chỉ được đếm", () => {
    const s = computeSummary(
      tinySnapshot([
        expense({ amount: 1_000_000n, status: "PAID" }),
        expense({ amount: null, status: "UNPAID" }),
        expense({ amount: null, status: "UNPAID" }),
      ]),
    );
    expect(s.spent).toBe(1_000_000n);
    expect(s.debt).toBe(0n);
    expect(s.pendingPriceCount).toBe(2);
    expect(s.forecastNow).toBe(1_000_000n);
  });

  it("RECOVERY mang dấu âm nên tự trừ khỏi Đã chi", () => {
    const s = computeSummary(
      tinySnapshot([
        expense({ amount: 50_000_000n }),
        expense({ amount: -20_000_000n, kind: "RECOVERY" }),
      ]),
    );
    expect(s.spent).toBe(30_000_000n);
  });

  it("UNPAID có giá vào công nợ, không vào Đã chi", () => {
    const s = computeSummary(
      tinySnapshot([expense({ amount: 7_000_000n, status: "UNPAID" })]),
    );
    expect(s.spent).toBe(0n);
    expect(s.debt).toBe(7_000_000n);
  });
});

describe("5.2 — trạng thái mục", () => {
  const cases: [bigint | null, bigint, string][] = [
    [null, 5_000_000n, "NO_BUDGET"],
    [10_000_000n, 0n, "NOT_SPENT"],
    [10_000_000n, 4_000_000n, "IN_PROGRESS"],
    [10_000_000n, 10_000_000n, "COMPLETE"],
    [10_000_000n, 12_000_000n, "OVER"],
  ];
  for (const [budget, paid, expected] of cases) {
    it(`dự toán ${budget ?? "—"} / đã chi ${paid} → ${expected}`, () => {
      const snap = tinySnapshot(paid === 0n ? [] : [expense({ amount: paid })], budget);
      const idx = buildIndex(snap);
      expect(itemStats(idx, snap.items[0]!).status).toBe(expected);
    });
  }

  it("remaining chỉ có khi có dự toán", () => {
    const snap = tinySnapshot([expense({ amount: 5_000_000n })], null);
    const idx = buildIndex(snap);
    expect(itemStats(idx, snap.items[0]!).remaining).toBeNull();
  });
});

describe("5.3 — cấp nhóm", () => {
  it("mục không có dự toán không làm âm số còn lại của nhóm", () => {
    const snap = buildSeedSnapshot();
    const s = computeSummary(snap);
    const g = s.groups.find((x) => x.group.code === "7")!;
    const noBudgetSpend = g.items
      .filter((i) => i.planned === null)
      .reduce((acc, i) => acc + i.totals.paid, 0n);
    expect(noBudgetSpend).toBeGreaterThan(0n);
    expect(g.committedRemaining).toBe(230_361_330n); // không bị trừ đi phần trên
  });

  it("trạng thái Sắp hết khi đạt ngưỡng 90%", () => {
    const snap = tinySnapshot([expense({ amount: 9_000_000n })], null);
    snap.groups[0]!.budget = 10_000_000n;
    const s = computeSummary(snap);
    expect(s.groups[0]!.status).toBe("NEAR_LIMIT");
  });

  it("ngưỡng Sắp hết đổi theo cài đặt dự án", () => {
    const snap = tinySnapshot([expense({ amount: 9_000_000n })], null);
    snap.groups[0]!.budget = 10_000_000n;
    snap.project.nearLimitPct = 95;
    expect(computeSummary(snap).groups[0]!.status).toBe("WITHIN");
  });
});

describe("5.4 — hợp đồng vỡ, thất thoát và thu hồi", () => {
  it("thu hồi 20tr: thất thoát còn 51tr và Đã chi giảm 20tr", () => {
    const snap = buildSeedSnapshot();
    const before = computeSummary(snap);
    snap.expenses.push(
      expense({
        id: "recovery-1",
        itemId: "i7.2",
        description: "Thu hồi từ thầu gỗ",
        amount: -20_000_000n,
        kind: "RECOVERY",
      }),
    );
    const after = computeSummary(snap);
    expect(after.loss).toBe(51_000_000n);
    expect(after.spent).toBe(before.spent - 20_000_000n);
  });

  it("hợp đồng vỡ thì phần còn phải trả bằng 0, kể cả sau khi thu hồi", () => {
    const snap = buildSeedSnapshot();
    snap.expenses.push(
      expense({ itemId: "i7.2", amount: -20_000_000n, kind: "RECOVERY" }),
    );
    const s = computeSummary(snap);
    const c = contractStats(s.idx, snap.contracts.find((x) => x.id === WOOD_CONTRACT_ID)!);
    expect(c.remaining).toBe(0n);
    const item72 = s.groups.flatMap((g) => g.items).find((i) => i.item.code === "7.2")!;
    expect(item72.committedRemaining).toBe(0n);
  });

  it("ghi thanh toán GĐ10 161tr: hợp đồng còn 79,5tr, dự báo tổng KHÔNG đổi", () => {
    const snap = buildSeedSnapshot();
    const before = computeSummary(snap);
    snap.expenses.push(
      expense({
        itemId: "i2.10",
        vendorId: "v-main",
        description: "Tạm ứng giai đoạn 10",
        amount: 161_000_000n,
        milestoneId: "m2.10",
      }),
    );
    const after = computeSummary(snap);
    const c = contractStats(after.idx, snap.contracts.find((x) => x.id === "c-main")!);
    expect(c.remaining).toBe(79_500_000n);
    expect(after.spent).toBe(before.spent + 161_000_000n);
    expect(after.forecastNow).toBe(before.forecastNow);
  });

  it("phân bổ 1 khoản cho nhiều đích chỉ tính 1 lần vào Đã chi", () => {
    const snap = buildSeedSnapshot();
    const s = computeSummary(snap);
    const stage2 = snap.expenses.find((e) => e.allocations.length === 2)!;
    expect(stage2.amount).toBe(192_000_000n);
    expect(stage2.allocations.reduce((a, x) => a + x.amount, 0n)).toBe(192_000_000n);
    expect(s.groups.find((g) => g.group.code === "2")!.totals.paid).toBe(1_576_014_858n);
  });
});

describe("5.5 — làm tròn và dự phòng", () => {
  it("withContingency 5%", () => {
    expect(withContingency(274_000_000n, 5)).toBe(287_700_000n);
    expect(withContingency(194_400_000n, 5)).toBe(204_120_000n);
  });

  it("roundTo tới 100.000", () => {
    expect(roundTo(204_120_000n, 100_000n)).toBe(204_100_000n);
    expect(roundTo(204_150_000n, 100_000n)).toBe(204_200_000n);
    expect(roundTo(-204_150_000n, 100_000n)).toBe(-204_200_000n);
    expect(roundTo(0n, 100_000n)).toBe(0n);
  });

  it("đổi % dự phòng thì dự báo khi hoàn thiện đổi theo", () => {
    const snap = buildSeedSnapshot();
    snap.project.contingencyPct = 0;
    const s = computeSummary(snap);
    expect(s.planRemainMid).toBe(274_000_000n);
    expect(s.planRemainSaving).toBe(194_400_000n);
  });
});

describe("5.6 — chống tính trùng", () => {
  it("đánh dấu dòng kế hoạch đã mua thì planRemain giảm đúng giá kế hoạch × (1+5%)", () => {
    const snap = buildSeedSnapshot();
    const before = computeSummary(snap);
    const line = snap.planLines.find(
      (l) => l.status === "TODO" && l.name.toLowerCase().includes("máy sấy"),
    );
    expect(line).toBeDefined();
    const qty = BigInt(line!.qty);
    line!.status = "DONE";
    snap.expenses.push(
      expense({
        itemId: "i7.6",
        description: line!.name,
        amount: 7_000_000n,
        planLineId: line!.id,
      }),
    );
    const after = computeSummary(snap);
    expect(after.spent).toBe(before.spent + 7_000_000n);
    expect(before.plan.midRaw - after.plan.midRaw).toBe(qty * line!.priceMid);
  });

  it("dòng DEFERRED không nằm trong dự báo", () => {
    const snap = buildSeedSnapshot();
    const deferred = snap.planLines.filter((l) => l.status === "DEFERRED");
    expect(deferred.length).toBeGreaterThan(0);
    const s = computeSummary(snap);
    const counted = s.plan.phases
      .flatMap((p) => p.lines)
      .filter((l) => l.counted)
      .map((l) => l.line.id);
    for (const d of deferred) expect(counted).not.toContain(d.id);
  });
});

describe("6.5 — công nợ theo nhà cung cấp", () => {
  it("gom đúng nhà cung cấp sơn và nhận ra dòng tạm tính", () => {
    const s = computeSummary(buildSeedSnapshot());
    const debts = vendorDebts(s.idx);
    const total = debts.reduce((a, d) => a + d.owed, 0n);
    expect(total).toBe(s.debt);
    const withEstimate = debts.find((d) => d.estimateTotal > 0n)!;
    expect(withEstimate.estimateTotal).toBe(13_005_000n);
  });

  it("chốt sổ sơn 62tr: thay dòng tạm tính, công nợ = 62tr − đã trả", () => {
    const snap = buildSeedSnapshot();
    // Gom các khoản sơn về 1 nhà cung cấp để mô phỏng màn hình Công nợ.
    const paintVendor = "v-son";
    snap.vendors.push({
      id: paintVendor,
      name: "Cửa hàng sơn",
      type: "SUPPLIER",
      status: "ACTIVE",
      phone: null,
      note: null,
    });
    const paint = snap.expenses.filter((e) => e.itemId === "i4.7");
    for (const e of paint) e.vendorId = paintVendor;

    const paidToPaint = paint
      .filter((e) => e.status === "PAID" && e.amount !== null)
      .reduce((a, e) => a + e.amount!, 0n);

    // Chốt sổ: xoá dòng tạm tính, thay bằng phần chênh lệch thật.
    const estimate = paint.find((e) => e.isEstimate)!;
    snap.expenses = snap.expenses.filter((e) => e.id !== estimate.id);
    const otherUnpaid = paint
      .filter((e) => e.status === "UNPAID" && !e.isEstimate && e.amount !== null)
      .reduce((a, e) => a + e.amount!, 0n);
    snap.expenses.push(
      expense({
        itemId: "i4.7",
        vendorId: paintVendor,
        description: "Chốt sổ sơn",
        amount: 62_000_000n - paidToPaint - otherUnpaid,
        status: "UNPAID",
      }),
    );

    const s = computeSummary(snap);
    const debt = vendorDebts(s.idx).find((d) => d.vendor?.id === paintVendor)!;
    expect(debt.owed).toBe(62_000_000n - paidToPaint);
    expect(debt.estimateTotal).toBe(0n);
  });
});
