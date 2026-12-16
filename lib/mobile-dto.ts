import { buildAlerts } from "./finance/alerts";
import type { Summary } from "./finance/summary";
import type { Role } from "./auth";

/**
 * Đổi `Summary` thành JSON cho app điện thoại.
 *
 * Tách khỏi route handler là có chủ ý: hàm này thuần (vào `Summary`, ra JSON),
 * nên kiểm được bằng unit test với đúng ảnh seed mà mục 9 của REQUIREMENTS.md
 * đã chốt từng con số. Để phần ánh xạ nằm trong route thì muốn kiểm phải dựng
 * cả máy chủ HTTP và một token thật — và vì khó quá nên sẽ không ai kiểm,
 * rồi một hôm `daChi` lặng lẽ trỏ nhầm sang `forecastNow`.
 *
 * Đây cũng là chỗ duy nhất định nghĩa *giao kèo* với app điện thoại. Đổi hình
 * dạng ở đây thì phải tăng `giaoKeo` trong /api/mobile/cau-hinh và sửa
 * `TongQuan` trong mobile/src/api/goi.ts.
 */

export interface MobileSummary {
  nguoiDung: string;
  vaiTro: Role;
  duAn: { ten: string; nganSach: number };
  chiSo: {
    daChi: number;
    congNo: number;
    conPhaiTraHopDong: number;
    duBaoHienTai: number;
    duBaoHoanThien: number;
    conSoVoiNganSach: number;
    chenhLechHienTai: number;
    chenhLechHoanThien: number;
    tyLeDaDung: number | null;
    thatThoat: number;
    soKhoanChuaCoGia: number;
  };
  nhom: { ma: string; ten: string; daChi: number; conPhaiChi: number }[];
  canChuY: { mucDo: string; tieuDe: string; chiTiet: string }[];
  tinhLuc: string;
}

/**
 * Số tiền trong `lib/finance` là `bigint` — VND không có số lẻ, và cộng dồn
 * bằng float thì sai ở hàng đơn vị. JSON không có bigint, nên ra tới đây mới
 * đổi sang number: tiền một căn nhà luôn dưới 2^53, như `lib/dto.ts` đã ghi.
 */
const n = (v: bigint): number => Number(v);

export function toMobileSummary(
  s: Summary,
  caller: { username: string; role: Role },
  tinhLuc: Date = new Date(),
): MobileSummary {
  return {
    nguoiDung: caller.username,
    vaiTro: caller.role,
    duAn: { ten: s.idx.snap.project.name, nganSach: n(s.budget) },
    chiSo: {
      daChi: n(s.spent),
      congNo: n(s.debt),
      conPhaiTraHopDong: n(s.committedRemain),
      duBaoHienTai: n(s.forecastNow),
      duBaoHoanThien: n(s.forecastDoneMid),
      conSoVoiNganSach: n(s.remainingVsBudget),
      chenhLechHienTai: n(s.gapNow),
      chenhLechHoanThien: n(s.gapDoneMid),
      tyLeDaDung: s.spentPct,
      thatThoat: n(s.loss),
      soKhoanChuaCoGia: s.pendingPriceCount,
    },
    // Bỏ nhóm chưa chi đồng nào và cũng không còn phải chi: trên màn hình 6
    // inch, mỗi dòng 0 ₫ là một dòng đẩy số thật ra khỏi tầm mắt.
    nhom: s.groups
      .filter((g) => g.totals.paid > 0n || g.committedRemaining > 0n)
      .map((g) => ({
        ma: g.group.code,
        ten: g.group.name,
        daChi: n(g.totals.paid),
        conPhaiChi: n(g.committedRemaining),
      }))
      .sort((a, b) => b.daChi + b.conPhaiChi - (a.daChi + a.conPhaiChi)),
    canChuY: buildAlerts(s).map((a) => ({
      mucDo: a.level,
      tieuDe: a.title,
      chiTiet: a.detail,
    })),
    tinhLuc: tinhLuc.toISOString(),
  };
}
