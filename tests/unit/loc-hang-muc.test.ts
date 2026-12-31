import { describe, expect, it } from "vitest";
import { locHangMuc, TRAN_HIEN } from "@/lib/loc-hang-muc";
import type { ItemRef } from "@/lib/dto";

/**
 * Lỗi 2026-12-31: ô chọn hạng mục cắt ở mục thứ 60. Sổ thật có 76 mục, nên
 * danh sách dừng ở 7.5 và mục 7.7 — "Gỗ tự nhiên làm lại" — không chọn được.
 * Chủ nhà nhập 5 khoản thợ gỗ vào nhầm 7.2 rồi mắc kẹt ở đó.
 *
 * Bài kiểm dựng đúng 76 mục của sổ thật, và hỏi thẳng: 7.7 có trong danh sách
 * khi chưa gõ gì không?
 */

const NHOM = [
  ["1", "CHUẨN BỊ", 4],
  ["2", "HĐ TRỌN GÓI", 12],
  ["3", "ĐIỆN NƯỚC", 8],
  ["4", "XÂY THÔ", 10],
  ["5", "HOÀN THIỆN", 14],
  ["6", "VỆ SINH", 8],
  ["7", "NỘI THẤT", 8],
  ["8", "NGOẠI THẤT", 12],
] as const;

/** 76 hạng mục, đúng số lượng và đúng thứ tự của sổ thật. */
const SO_THAT: ItemRef[] = NHOM.flatMap(([ma, tenNhom, soMuc]) =>
  Array.from({ length: soMuc }, (_, k) => ({
    id: `i-${ma}-${k + 1}`,
    code: `${ma}.${k + 1}`,
    name: ma === "7" && k + 1 === 7 ? "Gỗ tự nhiên làm lại – tự mua gỗ + thuê thợ" : `Mục ${ma}.${k + 1}`,
    groupCode: ma,
    groupName: tenNhom,
  })),
);

describe("Sổ thật 76 hạng mục", () => {
  it("dựng đúng 76 mục", () => {
    expect(SO_THAT).toHaveLength(76);
  });

  it("chưa gõ gì vẫn thấy 7.7 — chính là mục đã bị giấu", () => {
    const { hien, biCat } = locHangMuc(SO_THAT, "");
    expect(hien.map((i) => i.code)).toContain("7.7");
    expect(biCat).toBe(0);
  });

  it("chưa gõ gì thì thấy HẾT, không sót mục nào", () => {
    expect(locHangMuc(SO_THAT, "").hien).toHaveLength(76);
  });

  it("gõ không dấu vẫn tìm ra", () => {
    const { hien } = locHangMuc(SO_THAT, "go tu nhien");
    expect(hien.map((i) => i.code)).toEqual(["7.7"]);
  });

  it("tìm theo mã mục", () => {
    expect(locHangMuc(SO_THAT, "7.7").hien.map((i) => i.code)).toContain("7.7");
  });

  it("tìm theo tên nhóm", () => {
    const { hien } = locHangMuc(SO_THAT, "nội thất");
    expect(hien).toHaveLength(8);
    expect(hien.every((i) => i.groupCode === "7")).toBe(true);
  });
});

describe("Chạm trần thì phải NÓI RA", () => {
  const nhieu: ItemRef[] = Array.from({ length: TRAN_HIEN + 25 }, (_, k) => ({
    id: `i${k}`,
    code: `9.${k}`,
    name: `Mục ${k}`,
    groupCode: "9",
    groupName: "RẤT NHIỀU",
  }));

  it("cắt đúng trần và báo còn bao nhiêu", () => {
    const { hien, biCat } = locHangMuc(nhieu, "");
    expect(hien).toHaveLength(TRAN_HIEN);
    // Con số này đi thẳng lên màn hình: "Còn 25 mục nữa — gõ để tìm."
    expect(biCat).toBe(25);
  });

  it("lọc xong còn ít hơn trần thì không báo gì", () => {
    expect(locHangMuc(nhieu, "9.7").biCat).toBe(0);
  });

  it("danh sách rỗng thì không báo gì", () => {
    expect(locHangMuc([], "")).toEqual({ hien: [], biCat: 0 });
  });

  it("không khớp gì thì rỗng, không phải cả danh sách", () => {
    expect(locHangMuc(SO_THAT, "xyzzy").hien).toHaveLength(0);
  });
});
