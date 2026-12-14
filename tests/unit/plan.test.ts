import { describe, expect, it } from "vitest";
import { buildSeedSnapshot } from "./helpers/seed-snapshot";
import { buildIndex } from "@/lib/finance/index-snapshot";
import { planLineStats, planTotals, suggestPlanLines } from "@/lib/finance/plan";
import { computeSummary } from "@/lib/finance/summary";
import type { FinExpense, FinPlanLine, Snapshot } from "@/lib/finance/types";

/** Mục 5.5 & 5.6 — kế hoạch mua và chống tính trùng. */

const snap = buildSeedSnapshot();
const idx = buildIndex(snap);
const totals = planTotals(idx);

describe("5.5 — tổng kế hoạch mua", () => {
  it("khớp bảng mục 9: tầm trung 287.700.000, tiết kiệm 204.100.000", () => {
    expect(totals.mid).toBe(287_700_000n);
    expect(totals.saving).toBe(204_100_000n);
  });

  it("đã cộng dự phòng rồi mới làm tròn tới 100.000", () => {
    expect(totals.contingencyPct).toBe(5);
    expect(totals.midRaw).toBe(274_000_000n);
    expect(totals.savingRaw).toBe(194_400_000n);
    expect(totals.mid % 100_000n).toBe(0n);
    expect(totals.saving % 100_000n).toBe(0n);
  });

  it("tổng ba đợt cộng lại bằng tổng chung (tính trên số thô)", () => {
    const midRaw = totals.phases.reduce((a, p) => a + p.midRaw, 0n);
    const savingRaw = totals.phases.reduce((a, p) => a + p.savingRaw, 0n);
    expect(midRaw).toBe(totals.midRaw);
    expect(savingRaw).toBe(totals.savingRaw);
  });

  it("chia đúng ba đợt và giữ nguyên thứ tự", () => {
    expect(totals.phases.map((p) => p.phase)).toEqual(["NOW", "INSTALL", "MOVE_IN"]);
    const count = totals.phases.reduce((a, p) => a + p.lines.length, 0);
    expect(count).toBe(snap.planLines.length);
  });

  it("giá tiết kiệm không bao giờ cao hơn giá tầm trung", () => {
    for (const p of totals.phases)
      for (const l of p.lines) expect(l.saving <= l.mid).toBe(true);
  });

  it("chỉ dòng TODO mới được cộng vào dự báo", () => {
    for (const p of totals.phases)
      for (const l of p.lines) expect(l.counted).toBe(l.line.status === "TODO");

    const todoMid = totals.phases
      .flatMap((p) => p.lines)
      .filter((l) => l.line.status === "TODO")
      .reduce((a, l) => a + l.mid, 0n);
    expect(todoMid).toBe(totals.midRaw);
  });
});

describe("5.6 — chống tính trùng", () => {
  const line = snap.planLines.find((l) => l.status === "TODO")!;

  it("đánh dấu đã mua thì dự báo giảm đúng bằng giá trị dòng đó", () => {
    const before = planTotals(idx);
    const stats = planLineStats(idx, line);

    const after = planTotals(buildIndex(withLine(snap, line.id, { status: "DONE" })));
    expect(after.midRaw).toBe(before.midRaw - stats.mid);
    expect(after.savingRaw).toBe(before.savingRaw - stats.saving);
    expect(after.doneCount).toBe(before.doneCount + 1);
    expect(after.todoCount).toBe(before.todoCount - 1);
  });

  it("dòng hoãn cũng bị loại khỏi dự báo", () => {
    const stats = planLineStats(idx, line);
    const after = planTotals(buildIndex(withLine(snap, line.id, { status: "DEFERRED" })));
    expect(after.midRaw).toBe(totals.midRaw - stats.mid);
    expect(after.deferredCount).toBe(totals.deferredCount + 1);
  });

  it("khoản chi gắn dòng kế hoạch chỉ được đếm một lần: vào Đã chi, không vào dự báo", () => {
    const stats = planLineStats(idx, line);
    const price = stats.mid;
    const paid = expenseFor(line, price);

    // Cùng một khoản chi, khác nhau ở chỗ có đánh dấu dòng kế hoạch là đã mua hay không.
    const forgot: Snapshot = { ...snap, expenses: [...snap.expenses, paid] };
    const linked: Snapshot = withLine(forgot, line.id, { status: "DONE" });

    const before = computeSummary(snap);
    const a = computeSummary(forgot);
    const b = computeSummary(linked);

    // Tiền vào "đã chi" ở cả hai trường hợp.
    expect(a.spent).toBe(before.spent + price);
    expect(b.spent).toBe(before.spent + price);

    // Nhưng chỉ khi gắn dòng kế hoạch thì phần dự báo kia mới được trừ ra.
    const planDrop = a.planRemainMid - b.planRemainMid;
    expect(planDrop).toBeGreaterThan(0n);
    expect(b.forecastDoneMid).toBe(a.forecastDoneMid - planDrop);
    expect(b.forecastDoneMid).toBe(before.forecastDoneMid + price - planDrop);
  });

  it("nếu quên gắn dòng kế hoạch thì số bị đếm hai lần — đúng vấn đề số 7", () => {
    const stats = planLineStats(idx, line);
    const price = stats.mid;
    const forgot: Snapshot = {
      ...snap,
      expenses: [...snap.expenses, expenseFor(line, price)],
    };
    const before = computeSummary(snap);
    const after = computeSummary(forgot);
    expect(after.forecastDoneMid).toBe(before.forecastDoneMid + price);
  });

  it("spent của dòng kế hoạch chỉ tính khoản đã trả và có giá", () => {
    const linked: Snapshot = {
      ...snap,
      expenses: [
        ...snap.expenses,
        expenseFor(line, 1_000_000n),
        { ...expenseFor(line, 2_000_000n), id: "x-unpaid", status: "UNPAID" },
        { ...expenseFor(line, null), id: "x-noprice" },
      ],
    };
    const stats = planLineStats(buildIndex(linked), line);
    expect(stats.spent).toBe(1_000_000n);
    expect(stats.linkedExpenseCount).toBe(3);
  });
});

describe("5.6 — gợi ý dòng kế hoạch khớp khoản chi", () => {
  it("khớp theo tên, không phân biệt dấu và hoa thường", () => {
    const target = snap.planLines.find(
      (l) => l.status === "TODO" && l.name.includes("Điện nước ngoài sân"),
    )!;
    const hits = suggestPlanLines(idx, {
      description: "dien nuoc ngoai san",
      itemId: null,
    });
    expect(hits[0]?.line.id).toBe(target.id);
  });

  it("cùng hạng mục thì được cộng điểm", () => {
    const itemId = snap.items[0]!.id;
    const withItem: Snapshot = {
      ...snap,
      planLines: snap.planLines.map((l) =>
        l.id === snap.planLines[0]!.id ? { ...l, itemId } : l,
      ),
    };
    const hits = suggestPlanLines(buildIndex(withItem), {
      description: snap.planLines[0]!.name,
      itemId,
    });
    expect(hits[0]?.score).toBeGreaterThanOrEqual(3);
  });

  it("không bao giờ gợi ý dòng đã mua hoặc đã hoãn", () => {
    const done = buildIndex(
      withLine(snap, snap.planLines[0]!.id, { status: "DONE" }),
    );
    const hits = suggestPlanLines(done, {
      description: snap.planLines[0]!.name,
      itemId: null,
    });
    expect(hits.some((h) => h.line.id === snap.planLines[0]!.id)).toBe(false);
  });

  it("không khớp gì thì trả về danh sách rỗng", () => {
    expect(suggestPlanLines(idx, { description: "xyz qrs", itemId: null })).toEqual([]);
  });

  /**
   * Gợi ý sai nguy hiểm hơn là không gợi ý: bấm "đã mua" nhầm dòng thì một món
   * vẫn phải mua lại biến mất khỏi dự báo. Những dòng dưới đây đều từng bị gợi
   * ý sai khi luật khớp còn lỏng.
   */
  it.each([
    // Trùng mỗi chữ "sơn" với "Máy nước nóng NLMT 180L (Sơn Hà / Đại Thành)".
    ["sơn chống thấm", "một từ trùng tình cờ"],
    // Trùng "phòng" + "khách" với "Rèm cửa 2 lớp + màn (4 PN + phòng khách)".
    ["đèn ốp trần phòng khách", "chỉ trùng từ chung chỉ nơi chốn"],
    ["foam chèn khe cửa", "chỉ trùng chữ cửa"],
    ["bản lề cửa", "chỉ trùng chữ cửa"],
    ["thanh ray rèm", "trùng một từ, không đủ phủ dòng kế hoạch"],
    ["ổ cắm điện", "trùng chữ điện với dòng vật tư điện nước"],
    ["keo dán gạch", "trùng chữ gạch với nêm + ke ốp gạch"],
  ])("không gợi ý bừa: %s (%s)", (description) => {
    expect(suggestPlanLines(idx, { description, itemId: null })).toEqual([]);
  });

  it("vẫn gợi ý khi trùng nhiều từ có nghĩa", () => {
    const hits = suggestPlanLines(idx, {
      description: "Lan can sắt cầu thang ban công 18tr",
      itemId: null,
    });
    expect(hits[0]?.line.name).toContain("Lan can sắt");
  });

  it("trùng một từ vẫn được gợi ý nếu cùng hạng mục", () => {
    // Dòng kế hoạch trong seed không gắn hạng mục, nên gắn tay một dòng để thử.
    const target = idx.snap.planLines.find((l) => l.status === "TODO")!;
    const itemId = idx.snap.items[0]!.id;
    const linked = buildIndex(withLine(idx.snap, target.id, { itemId }));

    // Chỉ lấy một từ của tên dòng — bình thường chừng đó là chưa đủ.
    const word = target.name.split(/[\s(+]/).find((w) => w.length >= 5)!;
    expect(suggestPlanLines(idx, { description: word, itemId: null })).toEqual([]);

    // Nhưng khoản chi nằm đúng hạng mục ấy thì một từ là đủ để hỏi.
    const hits = suggestPlanLines(linked, { description: word, itemId });
    expect(hits.some((h) => h.line.id === target.id)).toBe(true);
  });
});

function withLine(s: Snapshot, id: string, patch: Partial<FinPlanLine>): Snapshot {
  return {
    ...s,
    planLines: s.planLines.map((l) => (l.id === id ? { ...l, ...patch } : l)),
  };
}

function expenseFor(line: FinPlanLine, amount: bigint | null): FinExpense {
  return {
    id: `x-${line.id}-${amount ?? "null"}`,
    itemId: line.itemId ?? snap.items[0]!.id,
    vendorId: null,
    description: line.name,
    amount,
    date: new Date("2026-12-15"),
    status: amount === null ? "UNPAID" : "PAID",
    isDeposit: false,
    isEstimate: false,
    kind: "NORMAL",
    milestoneId: null,
    variationId: null,
    planLineId: line.id,
    allocations: [],
    note: null,
  };
}
