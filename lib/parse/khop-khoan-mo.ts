/**
 * Khoản chi vừa gõ ở ô Nhập nhanh có phải là GIÁ CHỐT của một khoản đang mở
 * trong sổ không?
 *
 * Lỗi 2026-12-31. Trong sổ có sẵn "Thiên Phát – đợt 8 (đang lấy vật tư lẻ)",
 * chưa có giá. Chủ nhà gõ "thiên phát đợt 8 đã thanh toán 16.944.818" và app
 * **thêm một dòng mới**. Hai dòng cho cùng một đợt hàng: một dòng treo mãi ở
 * danh sách "Chưa có giá", một dòng vừa trả. Công nợ với Thiên Phát từ đó sai.
 *
 * Mục 5.6 của REQUIREMENTS đã nói từ đầu: *"Dòng tạm tính của một nhà cung
 * cấp: khi nhập số chốt thật, **thay thế** dòng tạm tính, không cộng thêm."*
 * Chưa ai làm. Khoản "chưa có giá" là anh em sinh đôi của nó — cùng một việc,
 * cùng một cái bẫy.
 *
 * Luật ở đây cố ý HẸP. Gộp nhầm hai khoản là xoá mất một khoản chi thật, nên
 * chỉ gợi ý khi có đủ ba thứ cùng lúc:
 *
 *   1. Khoản cũ đang MỞ: chưa có giá, hoặc là dòng tạm tính.
 *   2. CÙNG hạng mục.
 *   3. Chữ nghĩa trùng đủ mạnh — xem `diemTrung`.
 *
 * Và ngay cả khi khớp, app vẫn **hỏi**: bảng xem trước hiện rõ "điền giá cho
 * dòng nào", đổi được về "thêm dòng mới" bằng một cú bấm. Nhập nhanh là chỗ
 * người ta gõ vội; đoán thay họ mà không hiện ra là cách làm mất tiền lặng lẽ.
 */

export interface KhoanMo {
  id: string;
  description: string;
  itemId: string;
  vendorId: string | null;
  vendorName: string | null;
  /** NULL = chưa có giá. */
  amount: number | null;
  isEstimate: boolean;
}

export interface DongVuaGo {
  description: string;
  itemId: string | null;
  amount: bigint | null;
}

/** Bỏ dấu, hạ chữ thường, cắt thành từ. */
export function tachTu(s: string): string[] {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/**
 * Những từ có mặt ở gần như mọi dòng nên không chứng minh được gì.
 *
 * "đợt" trùng nhau không có nghĩa hai dòng là một — "đợt 8" mới có nghĩa. Để
 * nguyên những từ này trong phép đếm thì hai khoản chẳng liên quan gì cũng
 * đạt ngưỡng.
 */
const TU_NHAT = new Set([
  "dot", "lan", "ky", "da", "chua", "thanh", "toan", "tra", "tien", "gia",
  "cho", "cua", "va", "voi", "mua", "ban", "hang", "so", "cong", "no",
  "dang", "lay", "vat", "tu", "le", "con", "them", "moi",
]);

/**
 * Điểm trùng giữa hai dòng chữ: đếm những từ "có sức nặng" xuất hiện ở cả hai.
 *
 * Một con số chung (8 trong "đợt 8") đáng giá hơn một chữ chung, vì số thứ tự
 * là thứ phân biệt đợt này với đợt khác.
 */
export function diemTrung(a: string, b: string): number {
  const tuA = new Set(tachTu(a).filter((t) => !TU_NHAT.has(t)));
  const tuB = tachTu(b).filter((t) => !TU_NHAT.has(t));
  let diem = 0;
  const daTinh = new Set<string>();
  for (const t of tuB) {
    if (daTinh.has(t) || !tuA.has(t)) continue;
    daTinh.add(t);
    diem += /^\d+$/.test(t) ? 2 : 1;
  }
  return diem;
}

/** Ngưỡng: dưới mức này thì coi như không liên quan. */
const NGUONG = 3;

/** Các số nguyên xuất hiện trong một dòng chữ. */
function cacSo(s: string): Set<string> {
  return new Set(tachTu(s).filter((t) => /^\d+$/.test(t)));
}

/**
 * Số thứ tự KHÁC nhau là bằng chứng CHỐNG lại, không phải chỉ là thiếu bằng chứng.
 *
 * Sổ thật có tám dòng "Thiên Phát – đợt 1..8", chỉ khác nhau mỗi con số. Chỉ
 * đếm từ trùng thì "thiên phát đợt 9" vẫn được 2 điểm từ "thiên"+"phát", cộng
 * 1 điểm tên nhà cung cấp là đủ 3 — và app sẽ chốt giá đợt hàng MỚI vào đợt 8
 * đang treo, xoá mất một khoản chi thật. Bài kiểm bắt được đúng chỗ này.
 *
 * Nên: hai bên cùng có số mà không chung số nào → loại thẳng.
 */
function soChoiNhau(a: string, b: string): boolean {
  const soA = cacSo(a);
  const soB = cacSo(b);
  if (soA.size === 0 || soB.size === 0) return false;
  for (const x of soA) if (soB.has(x)) return false;
  return true;
}

export interface KhopDuoc {
  khoan: KhoanMo;
  diem: number;
}

/**
 * Tìm khoản đang mở mà dòng vừa gõ có vẻ là giá chốt của nó.
 *
 * Trả `null` khi không đủ chắc. Hai ứng viên cùng điểm cao nhất cũng trả
 * `null`: không phân biệt được thì đừng chọn hộ.
 */
export function timKhoanMo(dong: DongVuaGo, danhSach: KhoanMo[]): KhopDuoc | null {
  // Không có số thì chẳng có gì để chốt — đây vẫn là một dòng "chưa có giá".
  if (dong.amount === null) return null;
  if (!dong.itemId) return null;

  const ungVien: KhopDuoc[] = [];
  for (const k of danhSach) {
    if (k.itemId !== dong.itemId) continue;
    if (k.amount !== null && !k.isEstimate) continue; // đã có giá chắc chắn rồi
    if (soChoiNhau(k.description, dong.description)) continue;
    let diem = diemTrung(k.description, dong.description);
    // Tên nhà cung cấp gõ trong dòng cũng là một bằng chứng.
    if (k.vendorName && diemTrung(k.vendorName, dong.description) > 0) diem += 1;
    if (diem >= NGUONG) ungVien.push({ khoan: k, diem });
  }

  if (ungVien.length === 0) return null;
  ungVien.sort((x, y) => y.diem - x.diem);
  if (ungVien.length > 1 && ungVien[0]!.diem === ungVien[1]!.diem) return null;
  return ungVien[0]!;
}
