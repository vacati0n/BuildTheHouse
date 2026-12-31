import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkBytes, checkUpload, MAX_BYTES, sniffMime } from "@/lib/receipt/validate";
import { toReceiptDraft } from "@/lib/receipt/to-draft";
import type { RawReceipt } from "@/lib/receipt/types";
import type { RefData } from "@/lib/dto";

/**
 * Đọc ảnh biên lai.
 *
 * Chạy xanh mà KHÔNG cần ANTHROPIC_API_KEY: phần gọi mạng được giả lập, phần
 * kiểm tra và phần dựng thẻ xác nhận vốn là hàm thuần.
 *
 * Điều đáng kiểm nhất không phải "đọc được nhiều" mà là "không bịa": ảnh mờ
 * thì để trống số tiền, nội dung chung chung thì bắt chủ nhà tự chọn hạng mục.
 */

const ref: RefData = {
  items: [
    { id: "i1", code: "5.1", name: "Sơn nước", groupCode: "5", groupName: "HOÀN THIỆN" },
    { id: "i2", code: "7.3", name: "Đèn trang trí", groupCode: "7", groupName: "NỘI THẤT" },
  ],
  vendors: [{ id: "v1", name: "Cửa hàng sơn", type: "SUPPLIER", status: "ACTIVE" }],
  rules: [
    { keyword: "sơn", itemId: "i1", hits: 6 },
    { keyword: "đèn", itemId: "i2", hits: 9 },
  ],
  khoanMo: [],
};

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);

function raw(over: Partial<RawReceipt> = {}): RawReceipt {
  return {
    isReceipt: true,
    amountVnd: 1_500_000,
    transferNote: "CK tien son nha anh Tuan",
    transferDate: "2026-12-10",
    ...over,
  };
}

describe("kiểm ảnh trước khi gửi đi", () => {
  it("nhận JPG, PNG, WEBP", () => {
    expect(sniffMime(JPEG)).toBe("image/jpeg");
    expect(sniffMime(PNG)).toBe("image/png");
    expect(sniffMime(WEBP)).toBe("image/webp");
  });

  it("từ chối tệp không phải ảnh dù đuôi gì", () => {
    expect(sniffMime(PDF)).toBeNull();
    expect(checkBytes(PDF, "image/png").ok).toBe(false);
  });

  it("từ chối khi đuôi khai một đằng nội dung một nẻo", () => {
    // Đây là cái bẫy thật: trình duyệt khai gì cũng được, chỉ byte đầu mới thật.
    const res = checkBytes(JPEG, "image/png");
    expect(res.ok).toBe(false);
    expect(res.ok === false && res.error).toMatch(/không khớp/i);
  });

  it("chặn ảnh quá khổ trước khi đọc tệp", () => {
    const res = checkUpload({ type: "image/jpeg", size: MAX_BYTES + 1 });
    expect(res.ok).toBe(false);
    expect(res.ok === false && res.error).toMatch(/quá/i);
  });

  it("chặn kiểu tệp lạ ngay ở bước chọn", () => {
    expect(checkUpload({ type: "application/pdf", size: 1000 }).ok).toBe(false);
    expect(checkUpload({ type: "image/jpeg", size: 1000 }).ok).toBe(true);
  });

  it("chặn tệp rỗng", () => {
    expect(checkUpload({ type: "image/jpeg", size: 0 }).ok).toBe(false);
  });
});

describe("nội dung chuyển khoản rõ", () => {
  it("đoán được hạng mục và điền sẵn số tiền", () => {
    const draft = toReceiptDraft(raw(), ref);
    expect(draft.amount).toBe("1500000");
    expect(draft.itemId).toBe("i1");
    expect(draft.itemLabel).toBe("5.1 Sơn nước");
    expect(draft.needsItemChoice).toBe(false);
    expect(draft.date).toBe("2026-12-10");
  });

  it("giữ nguyên văn nội dung chuyển khoản để chủ nhà đối chiếu với ảnh", () => {
    const draft = toReceiptDraft(raw(), ref);
    expect(draft.transferNote).toBe("CK tien son nha anh Tuan");
  });

  it("nhận ra tiền cọc khi nội dung có dấu", () => {
    const draft = toReceiptDraft(raw({ transferNote: "cọc đèn trang trí" }), ref);
    expect(draft.isDeposit).toBe(true);
    expect(draft.itemId).toBe("i2");
  });

  /**
   * Chỗ hụt, ghi ra đây cho rõ chứ không vá bằng một bộ nhận dạng thứ hai:
   * `DEPOSIT_RE` trong `lib/parse/quick-add.ts` đòi chữ "cọc" có dấu, mà nội
   * dung chuyển khoản ngân hàng gần như luôn viết không dấu. Hạng mục vẫn đoán
   * được (bộ đoán có bỏ dấu), riêng cờ "cọc" thì chủ nhà tự bật trong popup.
   */
  it("nội dung không dấu thì vẫn ra hạng mục, nhưng cờ cọc để chủ nhà tự bật", () => {
    const draft = toReceiptDraft(raw({ transferNote: "coc den trang tri" }), ref);
    expect(draft.itemId).toBe("i2");
    expect(draft.isDeposit).toBe(false);
  });

  it("bỏ qua con số lẫn trong nội dung — số trên biên lai mới là số thật", () => {
    const draft = toReceiptDraft(
      raw({ amountVnd: 1_500_000, transferNote: "CK tien son nha 2tr" }),
      ref,
    );
    expect(draft.amount).toBe("1500000");
  });
});

describe("nội dung chung chung", () => {
  it.each(["CHUYEN TIEN", "IBFT", "FT24120512345678", "CK", "chuyen khoan"])(
    "“%s” thì bắt chủ nhà tự chọn hạng mục",
    (note) => {
      const draft = toReceiptDraft(raw({ transferNote: note }), ref);
      expect(draft.needsItemChoice).toBe(true);
      expect(draft.itemId).toBeNull();
      expect(draft.warnings.join(" ")).toMatch(/chọn hạng mục/i);
    },
  );

  it("vẫn luôn tự điền số tiền, vì số trên biên lai là thứ chắc chắn nhất", () => {
    const draft = toReceiptDraft(raw({ transferNote: "CHUYEN TIEN" }), ref);
    expect(draft.amount).toBe("1500000");
  });

  it("đặt diễn giải tạm thay vì chép lại mã giao dịch vô nghĩa", () => {
    const draft = toReceiptDraft(raw({ transferNote: "FT24120512345678" }), ref);
    expect(draft.description).toBe("Chuyển khoản ngân hàng");
  });
});

describe("không bịa số tiền", () => {
  it("đọc không ra thì để trống và nói thẳng", () => {
    const draft = toReceiptDraft(raw({ amountVnd: null }), ref);
    expect(draft.amount).toBeNull();
    expect(draft.warnings.join(" ")).toMatch(/không đọc được số tiền/i);
  });

  it.each([-1, 0, 1.5, 2_000_000_000_000])("vứt số vô lý %s", (amountVnd) => {
    const draft = toReceiptDraft(raw({ amountVnd }), ref);
    expect(draft.amount).toBeNull();
    expect(draft.warnings.length).toBeGreaterThan(0);
  });

  it("bỏ ngày sai định dạng thay vì cố hiểu", () => {
    expect(toReceiptDraft(raw({ transferDate: "10/12/2026" }), ref).date).toBeNull();
  });

  it("nói ra khi ảnh không phải biên lai", () => {
    const draft = toReceiptDraft(raw({ isReceipt: false }), ref);
    expect(draft.warnings.join(" ")).toMatch(/không giống biên lai/i);
  });
});

/** Phần gọi mạng — giả lập SDK nên không cần khoá API. */
const parseMock = vi.fn();
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { parse: parseMock };
  },
}));

describe("gọi Claude đọc ảnh", () => {
  const before = process.env.ANTHROPIC_API_KEY;

  beforeEach(() => {
    parseMock.mockReset();
  });
  afterEach(() => {
    process.env.ANTHROPIC_API_KEY = before;
  });

  it("hasClaude() đọc đúng trạng thái khoá", async () => {
    const { hasClaude } = await import("@/lib/receipt/read");
    process.env.ANTHROPIC_API_KEY = "";
    expect(hasClaude()).toBe(false);
    process.env.ANTHROPIC_API_KEY = "   ";
    expect(hasClaude()).toBe(false);
    process.env.ANTHROPIC_API_KEY = "sk-test";
    expect(hasClaude()).toBe(true);
  });

  it("gửi ảnh dạng base64 kèm đúng kiểu thật, không kèm gì khác", async () => {
    const { readReceipt } = await import("@/lib/receipt/read");
    parseMock.mockResolvedValue({ parsed_output: raw() });

    await readReceipt({ bytes: JPEG, mime: "image/jpeg" });

    const req = parseMock.mock.calls[0]![0] as {
      model: string;
      messages: { content: { type: string; source?: { media_type: string; data: string } }[] }[];
    };
    expect(req.model).toBe("claude-opus-5-5");
    expect(req.messages).toHaveLength(1);
    const image = req.messages[0]!.content.find((c) => c.type === "image");
    expect(image?.source?.media_type).toBe("image/jpeg");
    expect(image?.source?.data).toBe(Buffer.from(JPEG).toString("base64"));
  });

  it("model trả về không đọc được thì báo lỗi chứ không dựng thẻ rỗng", async () => {
    const { readReceipt, ReceiptReadError } = await import("@/lib/receipt/read");
    parseMock.mockResolvedValue({ parsed_output: null });
    await expect(readReceipt({ bytes: PNG, mime: "image/png" })).rejects.toBeInstanceOf(
      ReceiptReadError,
    );
  });
});
