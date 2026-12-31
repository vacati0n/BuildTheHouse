import { describe, expect, it } from "vitest";
import { looksConversational, runParser } from "@/lib/chat/parser-pass";
import { toDraft, type RawDraft } from "@/lib/chat/map-draft";
import type { RefData } from "@/lib/dto";

/**
 * Lượt 1 của trợ lý — bộ phân tích sẵn có.
 *
 * Phần quan trọng nhất không phải "hiểu được nhiều" mà là "biết lúc nào mình
 * KHÔNG hiểu": câu nào nó không chắc thì phải nhường cho Claude, chứ đoán bừa
 * rồi ghi vào sổ là hỏng đúng cái app này sinh ra để tránh.
 */

const ref: RefData = {
  items: [
    { id: "i1", code: "7.3", name: "Đèn trang trí", groupCode: "7", groupName: "NỘI THẤT" },
    { id: "i2", code: "3.1", name: "Vật tư điện nước", groupCode: "3", groupName: "ĐIỆN NƯỚC" },
    { id: "i3", code: "6.2", name: "Thiết bị vệ sinh", groupCode: "6", groupName: "VỆ SINH" },
  ],
  vendors: [{ id: "v1", name: "Cửa hàng sơn", type: "SUPPLIER", status: "ACTIVE" }],
  rules: [
    { keyword: "đèn", itemId: "i1", hits: 9 },
    { keyword: "ổ cắm", itemId: "i2", hits: 5 },
    { keyword: "lavabo", itemId: "i3", hits: 4 },
  ],
  khoanMo: [],
};

describe("nhận ra câu trò chuyện", () => {
  it.each([
    "chào bạn",
    "mình còn bao nhiêu tiền?",
    "làm sao để xem công nợ",
    "cái này tính thế nào",
  ])("coi %s là trò chuyện, không phải khoản chi", (text) => {
    expect(looksConversational(text)).toBe(true);
  });

  it.each(["đèn ốp trần 2.500.000", "ổ cắm điện 450k"])(
    "coi %s là khoản chi",
    (text) => {
      expect(looksConversational(text)).toBe(false);
    },
  );
});

describe("bộ phân tích tự tin khi nào", () => {
  it("hiểu trọn câu có đủ tên món và số tiền", () => {
    const pass = runParser("đèn ốp trần phòng khách 2.500.000", ref);
    expect(pass.confident).toBe(true);
    expect(pass.drafts).toHaveLength(1);
    expect(pass.drafts[0]!.amount).toBe("2500000");
    expect(pass.drafts[0]!.itemId).toBe("i1");
    expect(pass.drafts[0]!.source).toBe("parser");
  });

  it("hiểu nhiều dòng một lúc", () => {
    const pass = runParser("đèn ốp trần 2.500.000\nổ cắm điện 450k", ref);
    expect(pass.confident).toBe(true);
    expect(pass.drafts.map((d) => d.amount)).toEqual(["2500000", "450000"]);
  });

  it("giữ nguyên trạng thái chưa trả", () => {
    const pass = runParser("lavabo 2tr5 chưa trả", ref);
    expect(pass.drafts[0]!.status).toBe("UNPAID");
    expect(pass.drafts[0]!.amount).toBe("2500000");
  });

  it("KHÔNG tự tin khi đoán không ra hạng mục", () => {
    const pass = runParser("cọc đá bếp 3tr", ref);
    expect(pass.confident).toBe(false);
  });

  it("KHÔNG tự tin khi câu không có số tiền", () => {
    const pass = runParser("hôm qua mua đèn ở chỗ anh Tuấn", ref);
    expect(pass.confident).toBe(false);
  });

  it("vẫn tự tin khi người dùng nói rõ là chưa có giá", () => {
    const pass = runParser("đèn trang trí chưa có giá", ref);
    expect(pass.confident).toBe(true);
    expect(pass.drafts[0]!.amount).toBeNull();
    expect(pass.drafts[0]!.status).toBe("UNPAID");
  });

  it("nói ra chỗ nó phải đoán", () => {
    // "250" được hiểu là 250.000 — phải báo để người dùng kiểm.
    const pass = runParser("đèn bàn 250", ref);
    expect(pass.drafts[0]!.warnings.join(" ")).toMatch(/250/);
  });

  it("câu trò chuyện thì không ra khoản chi nào", () => {
    const pass = runParser("mình còn bao nhiêu tiền?", ref);
    expect(pass.drafts).toEqual([]);
    expect(pass.confident).toBe(false);
  });

  it("số tiền luôn là chuỗi chữ số, không bao giờ là số thực", () => {
    const pass = runParser("đèn ốp trần 1tr1", ref);
    const amount = pass.drafts[0]!.amount;
    expect(typeof amount).toBe("string");
    expect(amount).toBe("1100000");
    expect(BigInt(amount!)).toBe(1_100_000n);
  });
});

/**
 * Lượt 2 — kiểm tra lại câu trả lời của Claude.
 * Model có thể trả về số vô lý hay mã hạng mục không tồn tại; không giá trị nào
 * được đi thẳng vào sổ.
 */
describe("kiểm tra câu trả lời của Claude", () => {
  const base: RawDraft = {
    description: "Đèn ốp trần phòng khách",
    amountVnd: 2_500_000,
    itemCode: "7.3",
    vendorName: null,
    status: "PAID",
    isDeposit: false,
    isEstimate: false,
    date: null,
    note: null,
  };

  it("chuyển đúng một khoản bình thường", () => {
    const d = toDraft(base, 0, ref)!;
    expect(d.amount).toBe("2500000");
    expect(d.itemId).toBe("i1");
    expect(d.itemLabel).toBe("7.3 Đèn trang trí");
    expect(d.status).toBe("PAID");
    expect(d.source).toBe("claude");
    expect(d.warnings).toEqual([]);
  });

  it.each([
    ["số thực", 2_500_000.7],
    ["số âm", -5_000_000],
    ["số không", 0],
    ["lớn vô lý", 5_000_000_000_000],
    ["NaN", Number.NaN],
    ["vô cùng", Number.POSITIVE_INFINITY],
  ])("bỏ trống số tiền khi model trả về %s", (_label, amountVnd) => {
    const d = toDraft({ ...base, amountVnd }, 0, ref)!;
    expect(d.amount).toBeNull();
    expect(d.warnings.join(" ")).toMatch(/số tiền/i);
    // Chưa có giá thì phải là chưa thanh toán, không được là "đã trả 0đ".
    expect(d.status).toBe("UNPAID");
  });

  it("không bịa hạng mục khi model trả mã lạ", () => {
    const d = toDraft({ ...base, itemCode: "99.9" }, 0, ref)!;
    expect(d.itemId).toBeNull();
    expect(d.warnings.join(" ")).toMatch(/hạng mục/i);
  });

  it("khớp hạng mục theo tên nếu model trả tên thay vì mã", () => {
    const d = toDraft({ ...base, itemCode: "Đèn trang trí" }, 0, ref)!;
    expect(d.itemId).toBe("i1");
  });

  it("chỉ nối nhà cung cấp đã có trong sổ, không tạo mới", () => {
    const known = toDraft({ ...base, vendorName: "cửa hàng sơn" }, 0, ref)!;
    expect(known.vendorId).toBe("v1");
    expect(known.warnings).toEqual([]);

    const unknown = toDraft({ ...base, vendorName: "Anh Tuấn" }, 0, ref)!;
    expect(unknown.vendorId).toBeNull();
    expect(unknown.warnings.join(" ")).toMatch(/Anh Tuấn/);
  });

  it("bỏ ngày sai định dạng thay vì đoán", () => {
    expect(toDraft({ ...base, date: "hôm qua" }, 0, ref)!.date).toBeNull();
    expect(toDraft({ ...base, date: "2026-12-14" }, 0, ref)!.date).toBe("2026-12-14");
  });

  it("bỏ hẳn dòng không có diễn giải", () => {
    expect(toDraft({ ...base, description: "   " }, 0, ref)).toBeNull();
  });

  it("chưa có giá thì luôn là chưa thanh toán", () => {
    const d = toDraft({ ...base, amountVnd: null, status: "PAID" }, 0, ref)!;
    expect(d.amount).toBeNull();
    expect(d.status).toBe("UNPAID");
    // Không có số thì cũng không có cảnh báo — người dùng cố ý để trống.
    expect(d.warnings).toEqual([]);
  });
});
