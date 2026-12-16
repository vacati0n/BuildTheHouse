/**
 * Trần số lượt gọi trợ lý.
 *
 * Bài đáng giá nhất ở đây là bài khoá đếm: nếu khoá bám vào id phiên thì chỉ
 * cần đăng nhập lại là số đếm về 0 và cái trần thành đồ trang trí. Mấy bài kia
 * chỉ đếm cho đúng.
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { Session } from "@/lib/auth";
import {
  TRAN_ANH_MOI_NGAY,
  TRAN_MOI_NGAY,
  ghiNhanAnh,
  ghiNhanLuot,
  loiChamTran,
  loiChamTranAnh,
  xoaHetDem,
} from "@/lib/chat/rate-limit";

/** Trần đếm theo người, không theo dự án — mọi phiên ở đây cùng một nhà. */
const DU_AN = "du-an-1";

const chuNha: Session = { role: "owner", user: "chunha", sid: "phien-1", projectId: DU_AN };
const nguoiXem: Session = { role: "viewer", token: "token-abc", projectId: DU_AN };

beforeEach(() => xoaHetDem());

describe("đếm lượt theo ngày", () => {
  it("cho qua tới đúng trần rồi chặn", () => {
    for (let i = 1; i <= TRAN_MOI_NGAY.viewer; i++) {
      const r = ghiNhanLuot(nguoiXem, "2026-12-16");
      expect(r.ok).toBe(true);
      expect(r.conLai).toBe(TRAN_MOI_NGAY.viewer - i);
    }

    const qua = ghiNhanLuot(nguoiXem, "2026-12-16");
    expect(qua.ok).toBe(false);
    expect(qua.conLai).toBe(0);
  });

  it("sang ngày mới thì đếm lại từ đầu", () => {
    for (let i = 0; i < TRAN_MOI_NGAY.viewer; i++) ghiNhanLuot(nguoiXem, "2026-12-16");
    expect(ghiNhanLuot(nguoiXem, "2026-12-16").ok).toBe(false);

    const maiSau = ghiNhanLuot(nguoiXem, "2026-12-17");
    expect(maiSau.ok).toBe(true);
    expect(maiSau.conLai).toBe(TRAN_MOI_NGAY.viewer - 1);
  });

  it("chủ nhà rộng tay hơn người xem", () => {
    expect(TRAN_MOI_NGAY.owner).toBeGreaterThan(TRAN_MOI_NGAY.viewer);
  });
});

describe("khoá đếm bám vào thứ không đổi khi mở phiên mới", () => {
  it("người xem: đổi phiên nhưng cùng link thì vẫn chung một sổ đếm", () => {
    // Đây là chỗ dễ sai nhất. Nếu khoá theo id phiên thì kẻ cầm link chỉ việc
    // mở lại link là được cấp hạn mức mới, và cái trần không chặn được gì.
    for (let i = 0; i < TRAN_MOI_NGAY.viewer; i++) {
      ghiNhanLuot({ role: "viewer", token: "token-abc", sid: `phien-${i}`, projectId: DU_AN }, "2026-12-16");
    }

    const phienHoanToanMoi: Session = {
      role: "viewer",
      token: "token-abc",
      sid: "phien-vua-tao",
      projectId: DU_AN,
    };
    expect(ghiNhanLuot(phienHoanToanMoi, "2026-12-16").ok).toBe(false);
  });

  it("hai link khác nhau đếm riêng", () => {
    for (let i = 0; i < TRAN_MOI_NGAY.viewer; i++) {
      ghiNhanLuot({ role: "viewer", token: "link-mot", projectId: DU_AN }, "2026-12-16");
    }
    expect(ghiNhanLuot({ role: "viewer", token: "link-mot", projectId: DU_AN }, "2026-12-16").ok).toBe(false);
    expect(ghiNhanLuot({ role: "viewer", token: "link-hai", projectId: DU_AN }, "2026-12-16").ok).toBe(true);
  });

  it("Keycloak: khoá theo tên người dùng, không theo id phiên", () => {
    ghiNhanLuot({ role: "owner", user: "chunha", sid: "phien-cu", projectId: DU_AN }, "2026-12-16");
    const sau = ghiNhanLuot({ role: "owner", user: "chunha", sid: "phien-moi", projectId: DU_AN }, "2026-12-16");
    expect(sau.conLai).toBe(TRAN_MOI_NGAY.owner - 2);
  });
});

describe("trần đọc ảnh tính riêng", () => {
  it("không ăn vào trần trò chuyện", () => {
    for (let i = 0; i < TRAN_ANH_MOI_NGAY; i++) ghiNhanAnh(chuNha, "2026-12-16");
    expect(ghiNhanAnh(chuNha, "2026-12-16").ok).toBe(false);

    // Hết lượt ảnh nhưng vẫn hỏi han được: hai thứ tốn tiền khác hẳn nhau.
    expect(ghiNhanLuot(chuNha, "2026-12-16").ok).toBe(true);
  });

  it("thấp hơn trần trò chuyện vì một tấm ảnh tốn hơn một câu chữ", () => {
    expect(TRAN_ANH_MOI_NGAY).toBeLessThan(TRAN_MOI_NGAY.owner);
  });
});

describe("câu nói khi chạm trần", () => {
  it("nói thật lý do và chỉ đường còn làm được gì", () => {
    const choChuNha = loiChamTran("owner", TRAN_MOI_NGAY.owner);
    expect(choChuNha).toContain(String(TRAN_MOI_NGAY.owner));
    expect(choChuNha).toContain("ghi chi");

    const choNguoiXem = loiChamTran("viewer", TRAN_MOI_NGAY.viewer);
    expect(choNguoiXem).toContain("xem được");

    expect(loiChamTranAnh(TRAN_ANH_MOI_NGAY)).toContain("nhập tay");
  });
});
