import { describe, expect, it } from "vitest";
import { findMoneyAtEnd, parseMoneyInput } from "@/lib/parse/money";
import { makeGuesser, parseLine, parseQuickAdd } from "@/lib/parse/quick-add";

describe("Đọc số tiền tiếng Việt (mục 6.2)", () => {
  const cases: [string, bigint][] = [
    ["đèn tròn tường 252500", 252_500n],
    ["ống nước 1.231.056", 1_231_056n],
    ["cọc đá bếp 10 triệu", 10_000_000n],
    ["sơn lót 10tr", 10_000_000n],
    ["lavabo master 2tr5", 2_500_000n],
    ["bồn cầu 1tr1", 1_100_000n],
    ["ke ốp gạch 450k", 450_000n],
    ["dây điện 450 k", 450_000n],
    ["gạch 2,5tr", 2_500_000n],
    ["gạch 2.5 triệu", 2_500_000n],
    ["nhà thầu 1,5 tỷ", 1_500_000_000n],
    ["ổ cắm 161250", 161_250n],
    ["2 foam đen : 294000", 294_000n],
    ["vật tư 12.490.000 đ", 12_490_000n],
    ["bơm 2.500.000₫", 2_500_000n],
    ["thạch cao 3tr25", 3_250_000n],
    ["xi măng 45 nghìn", 45_000n],
    ["tiền nước 200 ngàn", 200_000n],
  ];

  for (const [input, expected] of cases) {
    it(`"${input}" → ${expected}`, () => {
      expect(findMoneyAtEnd(input)?.amount).toBe(expected);
    });
  }

  it("không có số thì trả null", () => {
    expect(findMoneyAtEnd("nêm + ke ốp gạch")).toBeNull();
  });

  it("số nhỏ như 250 được hiểu là 250.000 và báo để hỏi lại", () => {
    const m = findMoneyAtEnd("vận chuyển 250");
    expect(m?.amount).toBe(250_000n);
    expect(m?.confidence).toBe("assumed");
    expect(m?.assumption).toContain("250.000");
  });

  it("số 4 chữ số vẫn hiểu đúng mặt chữ nhưng được đánh dấu", () => {
    const m = findMoneyAtEnd("ốc vít 5000");
    expect(m?.amount).toBe(5_000n);
    expect(m?.confidence).toBe("assumed");
  });

  it("không nhầm số lượng đầu dòng thành số tiền", () => {
    expect(findMoneyAtEnd("3 bộ vòi sen 1.800.000")?.amount).toBe(1_800_000n);
  });

  it("parseMoneyInput cho ô nhập", () => {
    expect(parseMoneyInput("2tr5")).toBe(2_500_000n);
    expect(parseMoneyInput("  ")).toBeNull();
    expect(parseMoneyInput("7.000.000")).toBe(7_000_000n);
  });
});

describe("Tách dòng nhập nhanh", () => {
  it("nhận ra tiền cọc", () => {
    const l = parseLine("Cọc đá bếp 10 triệu", 0);
    expect(l.isDeposit).toBe(true);
    expect(l.amount).toBe(10_000_000n);
    expect(l.description).toBe("Cọc đá bếp");
  });

  it("nhận ra chưa thanh toán", () => {
    const l = parseLine("sơn chống thấm 13.740.000 chưa thanh toán", 0);
    expect(l.status).toBe("UNPAID");
  });

  it("nhận ra chưa có giá → số tiền để trống", () => {
    const l = parseLine("nêm + ke ốp gạch, chưa có giá", 0);
    expect(l.amount).toBeNull();
    expect(l.status).toBe("UNPAID");
    expect(l.flags.some((f) => f.code === "NO_PRICE")).toBe(true);
  });

  it("nhận ra tạm tính", () => {
    expect(parseLine("sơn các đợt sau – TẠM TÍNH 13.005.000", 0).isEstimate).toBe(true);
  });

  it("lấy số lượng ở đầu dòng nhưng giữ nguyên diễn giải", () => {
    const l = parseLine("2 foam đen : 294000", 0);
    expect(l.qty).toBe(2);
    expect(l.amount).toBe(294_000n);
    expect(l.description).toBe("2 foam đen");
  });

  it("dòng không có số tiền được đánh dấu để hỏi lại", () => {
    const l = parseLine("ke ốp gạch", 0);
    expect(l.amount).toBeNull();
    expect(l.flags.some((f) => f.code === "NO_AMOUNT" && f.ask)).toBe(true);
  });
});

describe("Dán nhiều dòng", () => {
  const input = `đèn tròn tường 252500
2 foam đen : 294000
cọc đá bếp 10 triệu
lavabo master 2tr5
ổ cắm 161250
keo dán gạch 450k
nêm + ke ốp gạch chưa có giá
sơn chống thấm 13.740.000 chưa trả
vận chuyển 250`;

  it("tách đủ 9 dòng và cộng đúng tổng đợt này", () => {
    const r = parseQuickAdd(input);
    expect(r.lines).toHaveLength(9);
    const expected =
      252_500n + 294_000n + 10_000_000n + 2_500_000n + 161_250n + 450_000n + 13_740_000n + 250_000n;
    expect(r.total).toBe(expected);
  });

  it("đếm đúng số dòng chưa có giá", () => {
    const r = parseQuickAdd(input);
    expect(r.pendingPriceCount).toBe(1);
  });

  it("bỏ qua dòng trống", () => {
    expect(parseQuickAdd("a 1000\n\n\n  \nb 2000").lines).toHaveLength(2);
  });
});

describe("Đoán hạng mục", () => {
  const items = [
    { id: "i3.3", code: "3.3", name: "Đèn" },
    { id: "i3.2", code: "3.2", name: "Ổ cắm, công tắc" },
    { id: "i4.3", code: "4.3", name: "Keo dán gạch, ron" },
  ];
  const rules = [
    { keyword: "đèn", itemId: "i3.3", hits: 9 },
    { keyword: "ổ cắm", itemId: "i3.2", hits: 6 },
    { keyword: "keo", itemId: "i4.3", hits: 4 },
    { keyword: "keo dán", itemId: "i4.3", hits: 4 },
  ];
  const guess = makeGuesser(rules, items);

  it("đèn tròn tường → mục Đèn", () => {
    expect(guess("đèn tròn tường")?.itemId).toBe("i3.3");
  });

  it("không phân biệt dấu", () => {
    expect(guess("o cam am tuong")?.itemId).toBe("i3.2");
  });

  it("keo dán gạch → mục keo", () => {
    expect(guess("keo dán gạch")?.itemId).toBe("i4.3");
  });

  it("không đoán bừa khi không có manh mối", () => {
    expect(guess("abcxyz")).toBeNull();
  });

  it("dùng được trong parseQuickAdd", () => {
    const r = parseQuickAdd("đèn tròn tường 252500\nabcxyz 1000", { guessItem: guess });
    expect(r.lines[0]!.itemId).toBe("i3.3");
    expect(r.lines[1]!.itemId).toBeNull();
    expect(r.lines[1]!.flags.some((f) => f.code === "NO_ITEM")).toBe(true);
  });
});
