/**
 * Trần số câu hỏi mỗi ngày cho trợ lý.
 *
 * Vì sao cần: từ lúc người xem cũng trò chuyện được, mỗi câu nhắn là một lượt
 * gọi API có tính tiền — và tiền đó là của chủ nhà. Link chia sẻ chỉ-xem thì
 * gửi cho ai cũng được, nên chỉ cần nó lọt ra ngoài là hoá đơn tự chạy. Trần
 * này không chống được người cố phá, nó chặn đúng cái hay xảy ra: một cái link
 * đi lạc, hoặc một vòng lặp hỏi đi hỏi lại.
 *
 * Đếm trong bộ nhớ, không ghi database. App chạy một tiến trình trên máy nhà
 * nên bộ nhớ là đủ; khởi động lại thì số đếm về 0, và đó là đánh đổi có chủ ý —
 * thêm một bảng cho việc này là trả giá bằng một lần đổi schema giữa lúc nhiều
 * người đang sửa cùng cây mã. Ngày nào bán app cho nhiều nhà thì chỗ này phải
 * viết lại, cùng lúc với mọi thứ khác phải tách theo từng khách hàng.
 */
import type { Role, Session } from "@/lib/auth";

/**
 * Chủ nhà rộng tay vì tiền là của họ và họ là người ghi sổ thật. Người xem hẹp
 * hơn hẳn: họ hỏi han là chính, mà link của họ là chỗ dễ đi lạc nhất.
 */
export const TRAN_MOI_NGAY: Record<Role, number> = {
  owner: 200,
  viewer: 30,
};

interface O {
  ngay: string;
  so: number;
}

const dem = new Map<string, O>();

/**
 * Khoá đếm phải bám vào thứ KHÔNG đổi khi mở phiên mới, nếu không thì chỉ việc
 * đăng nhập lại là số đếm về 0 và cái trần thành vô nghĩa.
 *
 * Người xem: khoá theo token của link, vì chính cái link mới là thứ bị chia đi.
 * Tài khoản Identity: khoá theo tên người dùng, không theo id phiên.
 * Đăng nhập bằng mật khẩu: chỉ có một chủ nhà nên dùng chung một khoá.
 */
function khoaCua(session: Session): string {
  if (session.token) return `link:${session.token}`;
  if (session.user) return `tk:${session.user}`;
  return "mat-khau";
}

function homNay(): string {
  return new Date().toLocaleDateString("sv-SE");
}

export interface KetQuaDem {
  ok: boolean;
  /** Còn lại bao nhiêu câu trong ngày, sau lượt này. */
  conLai: number;
  tran: number;
}

/**
 * Ghi nhận một lượt hỏi. Gọi TRƯỚC khi gọi API, vì mục đích là chặn chi phí —
 * đếm sau thì lượt vượt trần đã tốn tiền rồi.
 */
export function ghiNhanLuot(session: Session, luc = homNay()): KetQuaDem {
  const tran = TRAN_MOI_NGAY[session.role];
  const khoa = khoaCua(session);
  const cu = dem.get(khoa);

  // Sang ngày mới thì bắt đầu lại. Không cần dọn map: số khoá bằng số người
  // dùng app, mà app này phục vụ một nhà.
  const o: O = cu && cu.ngay === luc ? cu : { ngay: luc, so: 0 };

  if (o.so >= tran) {
    dem.set(khoa, o);
    return { ok: false, conLai: 0, tran };
  }

  o.so += 1;
  dem.set(khoa, o);
  return { ok: true, conLai: tran - o.so, tran };
}

/**
 * Trần riêng cho việc đọc ảnh biên lai, thấp hơn hẳn trần trò chuyện.
 *
 * Một tấm ảnh tốn gấp nhiều lần một câu chữ khi gửi lên model, nên nếu dùng
 * chung một con số thì cái trần kia canh sai hẳn chi phí thật. Chỉ chủ nhà gọi
 * được đường này, nên đây là lưới chắn cho tai nạn — bấm nhầm nhiều lần, hoặc
 * một vòng lặp gửi lại — chứ không phải chắn người cố phá.
 */
export const TRAN_ANH_MOI_NGAY = 40;

export function ghiNhanAnh(session: Session, luc = homNay()): KetQuaDem {
  const khoa = `anh:${khoaCua(session)}`;
  const cu = dem.get(khoa);
  const o: O = cu && cu.ngay === luc ? cu : { ngay: luc, so: 0 };

  if (o.so >= TRAN_ANH_MOI_NGAY) {
    dem.set(khoa, o);
    return { ok: false, conLai: 0, tran: TRAN_ANH_MOI_NGAY };
  }

  o.so += 1;
  dem.set(khoa, o);
  return { ok: true, conLai: TRAN_ANH_MOI_NGAY - o.so, tran: TRAN_ANH_MOI_NGAY };
}

export function loiChamTranAnh(tran: number): string {
  return `Hôm nay đã đọc ${tran} tấm ảnh rồi, mình tạm dừng ở đây cho khỏi tốn. Mai đọc tiếp nhé — còn nhập tay thì vẫn nhập bình thường.`;
}

/** Câu nói khi chạm trần. Nói thật lý do, đừng giả vờ hỏng. */
export function loiChamTran(role: Role, tran: number): string {
  return role === "owner"
    ? `Hôm nay bạn đã hỏi trợ lý ${tran} lần — mình tạm dừng ở đây cho khỏi tốn. Mai lại hỏi tiếp nhé, còn ghi chi thì vẫn ghi bình thường.`
    : `Hôm nay link này đã hỏi trợ lý ${tran} lần nên mình tạm dừng. Số liệu trong sổ vẫn xem được bình thường, mai hỏi tiếp nhé.`;
}

/** Chỉ dùng trong kiểm thử. */
export function xoaHetDem(): void {
  dem.clear();
}
