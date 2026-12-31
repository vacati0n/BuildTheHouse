import { describe, expect, it } from "vitest";
import { diemTrung, tachTu, timKhoanMo, type KhoanMo } from "@/lib/parse/khop-khoan-mo";

/**
 * Lỗi 2026-12-31, chủ nhà báo kèm ảnh màn hình: trong sổ đã có
 * "Thiên Phát – đợt 8 (đang lấy vật tư lẻ)" chưa có giá; gõ
 * "thiên phát đợt 8 đã thanh toán 16.944.818" ở Nhập nhanh thì app thêm một
 * dòng thứ hai thay vì điền giá vào dòng đang treo.
 *
 * Dữ liệu dưới đây lấy nguyên từ sổ thật — bảy đợt Thiên Phát đã trả, một đợt
 * đang treo — vì cái bẫy nằm đúng ở chỗ đó: tám dòng na ná nhau, chỉ khác số
 * thứ tự. Một bộ khớp lỏng tay sẽ chốt giá đợt 8 vào đợt 3.
 */

const MUC_DIEN_NUOC = "i-3-1";
const MUC_SON = "i-5-1";

const DOT_8: KhoanMo = {
  id: "e-dot-8",
  description: "Thiên Phát – đợt 8 (đang lấy vật tư lẻ)",
  itemId: MUC_DIEN_NUOC,
  vendorId: "v-thien-phat",
  vendorName: "Thiên Phát",
  amount: null,
  isEstimate: false,
};

const TAM_TINH_SON: KhoanMo = {
  id: "e-son",
  description: "Sơn Dulux – tạm tính cả công trình",
  itemId: MUC_SON,
  vendorId: "v-son",
  vendorName: "Cửa hàng sơn",
  amount: 60_000_000,
  isEstimate: true,
};

describe("Tách từ bỏ dấu", () => {
  it("bỏ dấu tiếng Việt và cắt theo ký tự không phải chữ số", () => {
    expect(tachTu("Thiên Phát – đợt 8 (đang lấy vật tư lẻ)")).toEqual([
      "thien", "phat", "dot", "8", "dang", "lay", "vat", "tu", "le",
    ]);
  });
});

describe("Điểm trùng", () => {
  it("số thứ tự nặng hơn chữ, vì nó là thứ phân biệt đợt này với đợt khác", () => {
    // "thien" + "phat" = 2, "8" = 2 → 4
    expect(diemTrung("Thiên Phát – đợt 8", "thiên phát đợt 8 đã thanh toán")).toBe(4);
    // cùng chữ, khác số → chỉ còn 2
    expect(diemTrung("Thiên Phát – đợt 8", "thiên phát đợt 3 đã thanh toán")).toBe(2);
  });

  it("những từ có ở mọi dòng không được tính", () => {
    // "đợt", "đã", "thanh toán", "tiền" — trùng nhau mà chẳng chứng minh gì.
    expect(diemTrung("đợt đã thanh toán tiền", "đợt đã thanh toán tiền")).toBe(0);
  });
});

describe("Đúng cảnh chủ nhà gặp", () => {
  const sach: KhoanMo[] = [DOT_8, TAM_TINH_SON];

  it("gõ 'thiên phát đợt 8 đã thanh toán 16.944.818' thì điền giá cho đợt 8", () => {
    const khop = timKhoanMo(
      {
        description: "thiên phát đợt 8 đã thanh toán",
        itemId: MUC_DIEN_NUOC,
        amount: 16_944_818n,
      },
      sach,
    );
    expect(khop?.khoan.id).toBe("e-dot-8");
  });

  it("gõ 'thiên phát đợt 9' thì KHÔNG đụng vào đợt 8", () => {
    // Đây là đợt hàng mới. Chốt nhầm vào đợt 8 là mất một khoản chi thật.
    expect(
      timKhoanMo(
        { description: "thiên phát đợt 9", itemId: MUC_DIEN_NUOC, amount: 5_000_000n },
        sach,
      ),
    ).toBeNull();
  });

  it("dòng tạm tính được chốt số thật (mục 5.6)", () => {
    const khop = timKhoanMo(
      { description: "sơn dulux chốt 58tr", itemId: MUC_SON, amount: 58_000_000n },
      sach,
    );
    expect(khop?.khoan.id).toBe("e-son");
  });
});

describe("Những lúc phải im lặng", () => {
  const sach = [DOT_8];

  it("dòng vừa gõ cũng chưa có giá thì không chốt gì", () => {
    expect(
      timKhoanMo(
        { description: "thiên phát đợt 8 chưa báo số", itemId: MUC_DIEN_NUOC, amount: null },
        sach,
      ),
    ).toBeNull();
  });

  it("khác hạng mục thì không khớp, dù chữ trùng hết", () => {
    expect(
      timKhoanMo(
        { description: "thiên phát đợt 8 đã thanh toán", itemId: MUC_SON, amount: 16_944_818n },
        sach,
      ),
    ).toBeNull();
  });

  it("chưa chọn hạng mục thì không khớp", () => {
    expect(
      timKhoanMo(
        { description: "thiên phát đợt 8 đã thanh toán", itemId: null, amount: 16_944_818n },
        sach,
      ),
    ).toBeNull();
  });

  it("khoản đã có giá chắc chắn thì không ai được chốt lại", () => {
    const daTra: KhoanMo = { ...DOT_8, id: "e-da-tra", amount: 31_145_605, isEstimate: false };
    expect(
      timKhoanMo(
        { description: "thiên phát đợt 8 đã thanh toán", itemId: MUC_DIEN_NUOC, amount: 1n },
        [daTra],
      ),
    ).toBeNull();
  });

  it("hai khoản treo giống hệt nhau thì không chọn hộ", () => {
    // Không phân biệt được thì để chủ nhà tự quyết, đừng bốc một cái.
    const doi: KhoanMo[] = [DOT_8, { ...DOT_8, id: "e-dot-8-bis" }];
    expect(
      timKhoanMo(
        { description: "thiên phát đợt 8 đã thanh toán", itemId: MUC_DIEN_NUOC, amount: 1n },
        doi,
      ),
    ).toBeNull();
  });

  it("trùng mỗi một chữ, dù là tên nhà cung cấp, vẫn chưa đủ", () => {
    // "phát" trùng + tên nhà cung cấp có mặt = 2 điểm. Ngưỡng là 3, và đây
    // chính là lý do có ngưỡng: một chữ chung thì hai dòng vẫn có thể là hai
    // món hoàn toàn khác nhau.
    expect(
      timKhoanMo(
        { description: "phát sinh ống nước tầng 3", itemId: MUC_DIEN_NUOC, amount: 900_000n },
        [{ ...DOT_8, description: "Thiên Phát – vật tư lẻ" }],
      ),
    ).toBeNull();
  });

  it("chữ trùng quá ít thì không khớp", () => {
    expect(
      timKhoanMo(
        { description: "ống nước 200k", itemId: MUC_DIEN_NUOC, amount: 200_000n },
        sach,
      ),
    ).toBeNull();
  });

  it("sổ trống thì không khớp", () => {
    expect(
      timKhoanMo(
        { description: "thiên phát đợt 8 đã thanh toán", itemId: MUC_DIEN_NUOC, amount: 1n },
        [],
      ),
    ).toBeNull();
  });
});
