/**
 * Chặn dò mật khẩu ở đường đăng nhập.
 *
 * Bài đáng giá nhất là bài đổi IP: `x-forwarded-for` do bên gửi đặt, nên đếm
 * theo IP một mình là thứ né được bằng cách đổi một dòng tiêu đề. Bộ đếm chung
 * mới là cái chặn thật.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ip = { gia_tri: "10.0.0.1" };

vi.mock("next/headers", () => ({
  headers: async () => new Map([["x-forwarded-for", ip.gia_tri]]),
}));

const {
  CAU_HINH,
  ghiNhanDung,
  ghiNhanSai,
  kiemTruocKhiThu,
  xoaHetKhoa,
} = await import("@/lib/login-guard");

const GIO = Date.UTC(2026, 11, 16, 9, 0, 0);

beforeEach(() => {
  xoaHetKhoa();
  ip.gia_tri = "10.0.0.1";
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

/** `ghiNhanSai` có chờ một nhịp; đẩy đồng hồ giả qua cho khỏi treo bài test. */
async function sai(gio: number): Promise<void> {
  const xong = ghiNhanSai(gio);
  await vi.runAllTimersAsync();
  await xong;
}

describe("khoá sau khi sai nhiều lần", () => {
  it("cho thử tới đúng trần rồi khoá", async () => {
    for (let i = 0; i < CAU_HINH.SO_LAN_TOI_DA; i++) {
      expect((await kiemTruocKhiThu(GIO)).khoa).toBe(false);
      await sai(GIO);
    }

    const sauCung = await kiemTruocKhiThu(GIO);
    expect(sauCung.khoa).toBe(true);
    expect(sauCung.phutConLai).toBeGreaterThan(0);
  });

  it("hết cửa sổ thì mở lại", async () => {
    for (let i = 0; i < CAU_HINH.SO_LAN_TOI_DA; i++) await sai(GIO);
    expect((await kiemTruocKhiThu(GIO)).khoa).toBe(true);

    const sauDo = GIO + CAU_HINH.CUA_SO_MS + 1000;
    expect((await kiemTruocKhiThu(sauDo)).khoa).toBe(false);
  });

  it("đăng nhập đúng thì xoá dấu vết, người gõ nhầm không bị phạt oan", async () => {
    for (let i = 0; i < CAU_HINH.SO_LAN_TOI_DA - 1; i++) await sai(GIO);
    await ghiNhanDung();

    for (let i = 0; i < CAU_HINH.SO_LAN_TOI_DA - 1; i++) {
      expect((await kiemTruocKhiThu(GIO)).khoa).toBe(false);
      await sai(GIO);
    }
  });
});

describe("đổi IP không né được", () => {
  it("bộ đếm chung vẫn chặn khi mỗi lần thử một địa chỉ khác", async () => {
    // x-forwarded-for do bên gửi đặt. Nếu chỉ đếm theo IP thì vòng lặp này
    // chạy vô hạn mà không bao giờ bị khoá.
    for (let i = 0; i < CAU_HINH.TOI_DA_CHUNG; i++) {
      ip.gia_tri = `10.0.0.${i % 250}`;
      await sai(GIO);
    }

    ip.gia_tri = "10.0.0.250";
    expect((await kiemTruocKhiThu(GIO)).khoa).toBe(true);
  });

  it("trần chung rộng hơn trần theo IP, để kẻ dò không khoá được cửa của chủ nhà", () => {
    expect(CAU_HINH.TOI_DA_CHUNG).toBeGreaterThan(CAU_HINH.SO_LAN_TOI_DA);
  });
});
