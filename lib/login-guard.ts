import "server-only";
import { headers } from "next/headers";

/**
 * Chặn dò mật khẩu ở đường đăng nhập bằng `OWNER_PASSWORD`.
 *
 * Đường này là cửa vào mặc định khi chưa dựng Keycloak, tức là cấu hình app
 * chạy phần lớn thời gian. Trước khi có file này, không có gì ngăn ai đó gửi
 * lặp hàng nghìn lần thử: `checkOwnerPassword` so chuỗi an toàn về mặt thời
 * gian nhưng không đếm, không khoá, không chậm lại.
 *
 * Realm Keycloak đã có `bruteForceProtected` nên đường kia được che; chỗ hở
 * đúng là đường mật khẩu, và nó lại là đường dễ đoán nhất vì mật khẩu do người
 * tự đặt.
 *
 * Đếm trong bộ nhớ như `lib/chat/rate-limit.ts`, vì cùng một lý do: app chạy
 * một tiến trình trên máy nhà. Khởi động lại thì quên — chấp nhận được, vì kẻ
 * dò không biết khi nào máy chủ khởi động lại.
 */

/** Sai quá ngần này lần trong một cửa sổ thì khoá. */
const SO_LAN_TOI_DA = 8;

/** Cửa sổ đếm, và cũng là thời gian khoá. */
const CUA_SO_MS = 15 * 60 * 1000;

/**
 * Mỗi lần sai đều chờ ngần này trước khi trả lời.
 *
 * Một phần tư giây không ai gõ tay nhận ra, nhưng nó cắt tốc độ dò xuống còn
 * bốn lần một giây ngay cả trước khi chạm trần — và làm thời gian đáp của lần
 * sai không còn nói lên điều gì về độ dài mật khẩu.
 */
const CHO_KHI_SAI_MS = 250;

interface Dem {
  so: number;
  /** Lần sai đầu tiên của cửa sổ hiện tại. */
  tu: number;
}

const theoNguon = new Map<string, Dem>();

/**
 * Một bộ đếm chung cho mọi nguồn.
 *
 * Đếm theo IP một mình là chưa đủ: địa chỉ trong `x-forwarded-for` do bên gửi
 * đặt, nên kẻ dò chỉ cần đổi số mỗi lần gửi là qua được. Bộ đếm chung thì
 * không né bằng cách đó. Đổi lại nó rộng tay hơn nhiều, để một kẻ dò không
 * khoá được cửa của chủ nhà thật — chặn đăng nhập của chính chủ cũng là một
 * kiểu phá hoại.
 */
const chung: Dem = { so: 0, tu: 0 };
const TOI_DA_CHUNG = 40;

async function nguonGoi(): Promise<string> {
  const h = await headers();
  const xff = h.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]!.trim();
  return h.get("x-real-ip") ?? "khong-ro";
}

function conKhoa(d: Dem, gio: number, tran: number): boolean {
  if (gio - d.tu > CUA_SO_MS) return false;
  return d.so >= tran;
}

function ghiSai(d: Dem, gio: number): void {
  if (gio - d.tu > CUA_SO_MS) {
    d.so = 1;
    d.tu = gio;
    return;
  }
  d.so += 1;
}

export interface KetQuaKhoa {
  khoa: boolean;
  /** Còn phải chờ bao nhiêu phút, làm tròn lên. */
  phutConLai: number;
}

/** Gọi TRƯỚC khi so mật khẩu. Đang bị khoá thì đừng so, cũng đừng cho biết gì thêm. */
export async function kiemTruocKhiThu(gio = Date.now()): Promise<KetQuaKhoa> {
  const nguon = await nguonGoi();
  const rieng = theoNguon.get(nguon);

  for (const [d, tran] of [
    [rieng, SO_LAN_TOI_DA] as const,
    [chung, TOI_DA_CHUNG] as const,
  ]) {
    if (d && conKhoa(d, gio, tran)) {
      return { khoa: true, phutConLai: Math.ceil((CUA_SO_MS - (gio - d.tu)) / 60000) };
    }
  }

  return { khoa: false, phutConLai: 0 };
}

/** Gọi khi mật khẩu sai. Tự chờ một nhịp trước khi trả về. */
export async function ghiNhanSai(gio = Date.now()): Promise<void> {
  const nguon = await nguonGoi();
  const d = theoNguon.get(nguon) ?? { so: 0, tu: gio };
  ghiSai(d, gio);
  theoNguon.set(nguon, d);
  ghiSai(chung, gio);

  await new Promise((xong) => setTimeout(xong, CHO_KHI_SAI_MS));
}

/** Gọi khi đăng nhập đúng: xoá dấu vết để người gõ nhầm vài lần không bị phạt oan. */
export async function ghiNhanDung(): Promise<void> {
  theoNguon.delete(await nguonGoi());
}

/** Chỉ dùng trong kiểm thử. */
export function xoaHetKhoa(): void {
  theoNguon.clear();
  chung.so = 0;
  chung.tu = 0;
}

export const CAU_HINH = { SO_LAN_TOI_DA, CUA_SO_MS, TOI_DA_CHUNG };
