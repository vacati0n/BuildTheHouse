import { mayChu } from "../cau-hinh";

/**
 * Gọi `/api/mobile/*` kèm access token.
 *
 * Nhận `layToken` làm tham số chứ không tự đọc kho token: nhờ vậy toàn bộ
 * việc làm mới token nằm gọn một chỗ trong `src/auth/phien.tsx`, kể cả phần
 * gộp các lần trùng nhau. Hàm này mà tự đi đọc kho thì sẽ có một đường làm
 * mới thứ hai không qua cái khoá kia — tức là đúng con lỗi chập chờn mà bản
 * web đã mất công sửa một lần rồi.
 */

export class LoiGoi extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** `true` khi lỗi là do phiên, không phải do mạng hay do máy chủ. */
    readonly hetPhien = false,
  ) {
    super(message);
    this.name = "LoiGoi";
  }
}

export type LayToken = () => Promise<string | null>;

async function doc<T>(res: Response): Promise<T> {
  if (res.ok) return (await res.json()) as T;
  let loi = `Máy chủ trả ${res.status}`;
  try {
    const j = (await res.json()) as { loi?: string };
    if (j.loi) loi = j.loi;
  } catch {
    // Máy chủ trả HTML (hay trả rỗng) thì giữ câu mặc định — tốt hơn là đổ
    // nguyên trang lỗi của Next.js lên màn hình điện thoại.
  }
  throw new LoiGoi(loi, res.status, res.status === 401);
}

export async function layJson<T>(duongDan: string, layToken: LayToken): Promise<T> {
  const token = await layToken();
  if (!token) throw new LoiGoi("Cần đăng nhập lại", 401, true);

  const res = await fetch(`${mayChu()}${duongDan}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
  });
  return doc<T>(res);
}

export interface AnhGui {
  uri: string;
  ten: string;
  kieu: string;
}

export async function guiAnh<T>(
  duongDan: string,
  anh: AnhGui,
  layToken: LayToken,
): Promise<T> {
  const token = await layToken();
  if (!token) throw new LoiGoi("Cần đăng nhập lại", 401, true);

  const form = new FormData();
  // React Native nhận một object `{ uri, name, type }` ở chỗ đáng lẽ là File.
  // Trông sai so với kiểu của TypeScript DOM, nhưng đây là cách chính thức
  // của RN để đính tệp mà không phải đọc cả tấm ảnh vào bộ nhớ trước —
  // ảnh 5 MB đọc thành base64 là 6,7 MB chuỗi nằm trong RAM của JS.
  form.append("anh", { uri: anh.uri, name: anh.ten, type: anh.kieu } as unknown as Blob);

  const res = await fetch(`${mayChu()}${duongDan}`, {
    method: "POST",
    // KHÔNG tự đặt Content-Type. `fetch` phải tự sinh ra nó kèm `boundary`;
    // đặt tay là mất boundary và máy chủ không tách được phần nào ra phần nào.
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    body: form,
  });
  return doc<T>(res);
}

// --- Hình dạng dữ liệu máy chủ trả về ------------------------------------
// Giữ khớp với app/api/mobile/summary/route.ts ở cây mã web.

export interface TongQuan {
  nguoiDung: string;
  vaiTro: "owner" | "viewer";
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
  canChuY: { mucDo: "danger" | "warning" | "info"; tieuDe: string; chiTiet: string }[];
  tinhLuc: string;
}

export interface BienLaiDaGui {
  id: string;
  tep: string;
  url: string;
  tenGoc: string | null;
  kieu: string;
  kichThuoc: number;
  /** `"chua-doc"` tới khi bộ đọc ảnh bên cây mã chính được cắm vào. */
  trangThaiDoc: string;
  nhanLuc: string;
}
