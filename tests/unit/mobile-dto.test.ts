import { describe, expect, it } from "vitest";
import { computeSummary } from "@/lib/finance/summary";
import { toMobileSummary } from "@/lib/mobile-dto";
import { buildSeedSnapshot, raw } from "./helpers/seed-snapshot";

/**
 * Giao kèo JSON giữa máy chủ và app điện thoại.
 *
 * Bộ này canh đúng một chuyện: màn hình Tổng quan trên điện thoại hiện ra
 * **cùng những con số** mà mục 9 của REQUIREMENTS.md đã chốt cho bản web.
 * Hai màn hình nói hai số khác nhau cho cùng một khoản chi là thứ hỏng tệ
 * nhất mà dự án này có thể gặp — tệ hơn hẳn một màn hình không chạy, vì
 * màn hình không chạy thì ai cũng thấy.
 *
 * Chỗ dễ sai nhất không phải phép tính (lib/finance đã có 188 bài canh) mà
 * là phép **gán tên**: `duBaoHoanThien` trỏ nhầm sang `forecastNow` thì
 * TypeScript không kêu gì, cả hai đều là bigint.
 */

const s = computeSummary(buildSeedSnapshot());
const kpi = raw.expected_kpis;
const dto = toMobileSummary(s, { username: "chunha", role: "owner" }, new Date("2026-12-16T00:00:00Z"));

describe("toMobileSummary — số phải khớp mục 9", () => {
  it("Đã chi = 2.243.690.810", () => {
    expect(dto.chiSo.daChi).toBe(2_243_690_810);
    expect(dto.chiSo.daChi).toBe(kpi["Đã chi"]);
  });

  it("Công nợ = 26.745.000", () => {
    expect(dto.chiSo.congNo).toBe(26_745_000);
    expect(dto.chiSo.congNo).toBe(kpi["Công nợ: đã lấy hàng chưa thanh toán"]);
  });

  it("Còn lại so với ngân sách = 256.309.190", () => {
    expect(dto.chiSo.conSoVoiNganSach).toBe(256_309_190);
    expect(dto.chiSo.conSoVoiNganSach).toBe(kpi["Còn lại so với ngân sách"]);
  });

  it("Còn phải trả theo HĐ / dự toán = 470.861.330", () => {
    expect(dto.chiSo.conPhaiTraHopDong).toBe(470_861_330);
  });

  it("Số khoản chưa có giá = 2", () => {
    expect(dto.chiSo.soKhoanChuaCoGia).toBe(2);
  });

  it("% đã dùng ra 89,75% như bản web", () => {
    expect(dto.chiSo.tyLeDaDung).not.toBeNull();
    expect((dto.chiSo.tyLeDaDung! * 100).toFixed(2)).toBe("89.75");
  });

  it("không trộn lẫn hai loại dự báo", () => {
    // `duBaoHienTai` chưa gồm kế hoạch mua còn lại, `duBaoHoanThien` thì có.
    // Gán nhầm nhau là con số vẫn "hợp lý" nên rất dễ lọt.
    expect(dto.chiSo.duBaoHienTai).toBe(Number(s.forecastNow));
    expect(dto.chiSo.duBaoHoanThien).toBe(Number(s.forecastDoneMid));
    expect(dto.chiSo.duBaoHoanThien).toBeGreaterThan(dto.chiSo.duBaoHienTai);
  });
});

describe("toMobileSummary — hình dạng JSON", () => {
  it("mọi số tiền là number, không còn bigint nào lọt ra", () => {
    // `JSON.stringify` ném lỗi khi gặp bigint. Một trường bị quên đổi kiểu
    // sẽ làm cả route trả 500, và lỗi đó chỉ hiện ra lúc chạy thật.
    expect(() => JSON.stringify(dto)).not.toThrow();
    for (const [ten, gia] of Object.entries(dto.chiSo)) {
      if (ten === "tyLeDaDung") continue;
      expect(typeof gia, `chiSo.${ten}`).toBe("number");
    }
  });

  it("bỏ nhóm không chi và cũng không còn phải chi", () => {
    expect(dto.nhom.every((g) => g.daChi > 0 || g.conPhaiChi > 0)).toBe(true);
  });

  it("nhóm xếp từ lớn xuống nhỏ", () => {
    const tong = dto.nhom.map((g) => g.daChi + g.conPhaiChi);
    expect(tong).toEqual([...tong].sort((a, b) => b - a));
  });

  it("vai trò và tên người dùng đi theo người gọi, không lấy từ dữ liệu", () => {
    const khach = toMobileSummary(s, { username: "khach", role: "viewer" });
    expect(khach.vaiTro).toBe("viewer");
    expect(khach.nguoiDung).toBe("khach");
  });
});
