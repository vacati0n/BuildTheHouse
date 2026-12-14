import { describe, expect, it } from "vitest";
import { filterExpenses, parseExpenseFilter } from "@/lib/filters";
import { buildSeedSnapshot } from "./helpers/seed-snapshot";

const snap = buildSeedSnapshot();
const itemById = new Map(snap.items.map((i) => [i.id, i]));
const group = (id: string) => itemById.get(id)?.groupId;
const label = (id: string) => {
  const i = itemById.get(id);
  return i ? `${i.code} ${i.name}` : "";
};

describe("Bộ lọc sổ chi", () => {
  it("lọc Chưa có giá ra đúng 2 khoản", () => {
    const r = filterExpenses(snap.expenses, { status: "NO_PRICE" }, group, label);
    expect(r).toHaveLength(2);
    expect(r.every((e) => e.amount === null)).toBe(true);
  });

  it("lọc Chưa thanh toán chỉ lấy khoản đã có giá", () => {
    const r = filterExpenses(snap.expenses, { status: "UNPAID" }, group, label);
    expect(r.every((e) => e.status === "UNPAID" && e.amount !== null)).toBe(true);
    expect(r.reduce((a, e) => a + e.amount!, 0n)).toBe(26_745_000n);
  });

  it("lọc Cọc", () => {
    const r = filterExpenses(snap.expenses, { status: "DEPOSIT" }, group, label);
    expect(r).toHaveLength(2);
  });

  it("tìm không dấu", () => {
    const r = filterExpenses(snap.expenses, { q: "son chong tham" }, group, label);
    expect(r.length).toBeGreaterThan(0);
  });

  it("lọc theo khoảng tiền", () => {
    const r = filterExpenses(
      snap.expenses,
      { min: 100_000_000, max: 250_000_000 },
      group,
      label,
    );
    expect(r.every((e) => e.amount! >= 100_000_000n && e.amount! <= 250_000_000n)).toBe(true);
  });

  it("lọc theo nhóm", () => {
    const r = filterExpenses(snap.expenses, { groupId: "g2" }, group, label);
    expect(r.reduce((a, e) => a + (e.amount ?? 0n), 0n)).toBe(1_576_014_858n);
  });

  it("đọc bộ lọc từ query string", () => {
    const f = parseExpenseFilter({ status: "NO_PRICE", min: "1.000.000", q: "đèn" });
    expect(f.status).toBe("NO_PRICE");
    expect(f.min).toBe(1_000_000);
    expect(f.q).toBe("đèn");
  });

  it("status lạ thì coi như tất cả", () => {
    expect(parseExpenseFilter({ status: "XYZ" }).status).toBe("ALL");
  });
});
