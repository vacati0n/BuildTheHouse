import "server-only";
import { cookies } from "next/headers";
import { prisma, unscopedPrisma, withProject } from "./db";
import { hashInviteToken, newInviteToken } from "./invite-token";

// Hai hàm thuần nằm ở `./invite-token` để bài kiểm chạy bằng Node thuần nạp
// được (file này có `server-only`). Re-export để chỗ gọi cũ không phải đổi.
export { hashInviteToken, newInviteToken };

/**
 * Link mời vào dự án: sinh, tra, nhận.
 *
 * Link mời KHÁC link chia sẻ ở một điểm quyết định mọi thứ còn lại: nó NÂNG
 * QUYỀN. Link chia sẻ cho người lạ xem số; link mời biến người lạ thành thành
 * viên, có khi thành chủ nhà sửa được sổ. Nên bốn luật dưới đây không phải để
 * cho chặt chẽ, mà là để một cái link rơi ra ngoài không thành một cánh cửa mở:
 *
 *  1. Token sinh bằng `crypto.randomBytes`, 32 byte. KHÔNG `Math.random` —
 *     `Math.random` là bộ sinh giả, đoán được trạng thái từ vài giá trị đã thấy.
 *  2. Database chỉ giữ SHA-256 của token, không giữ token. Ai đọc được file
 *     dữ liệu (bản sao lưu, máy bị mượn) cũng không dựng lại được một link
 *     dùng được.
 *  3. Có hạn. Hết hạn là hết, không gia hạn.
 *  4. Dùng một lần. Cú "nhận" là một `updateMany` CÓ ĐIỀU KIỆN trong giao dịch,
 *     không phải đọc-rồi-ghi: hai người bấm cùng lúc thì đúng một người được.
 *
 * Và một luật về chỗ KHÔNG được ghi: token không bao giờ đi vào `console`, vào
 * `AuditLog`, hay vào `Invite.label`. Nó hiện đúng một lần trên màn hình người
 * tạo ra nó, rồi thôi.
 */

/** Lý do một link mời không dùng được. Nói rõ từng lý do, đừng gộp một câu. */
export type InviteProblem = "khong-co" | "het-han" | "da-dung" | "da-thu-hoi";

export const INVITE_PROBLEM_TEXT: Record<InviteProblem, string> = {
  "khong-co": "Link mời này không tồn tại. Có thể bạn chép thiếu một đoạn.",
  "het-han": "Link mời này đã hết hạn. Nhờ chủ nhà tạo link mới.",
  "da-dung": "Link mời này đã có người dùng rồi. Mỗi link chỉ dùng được một lần.",
  "da-thu-hoi": "Link mời này đã bị chủ nhà thu hồi.",
};

/** Hạn mặc định, và trần cho phép chọn. */
export const INVITE_DAYS_DEFAULT = 7;
export const INVITE_DAYS_MAX = 30;

/** Token thật, chỉ tồn tại trong bộ nhớ và trên màn hình người tạo. */


/**
 * Băm token để tra và để cất.
 *
 * SHA-256 trần, không bcrypt/argon: token này là 32 byte ngẫu nhiên thật, không
 * phải mật khẩu người tự nghĩ ra. Không có từ điển nào dò được 256 bit, nên
 * hàm băm chậm chỉ làm mỗi lượt mở link chậm đi mà không mua thêm gì.
 */


export interface InviteFound {
  id: string;
  projectId: string;
  projectName: string;
  role: string;
  problem: InviteProblem | null;
}

/**
 * Tra một token ra lời mời, và nói luôn nó còn dùng được không.
 *
 * ĐI BẰNG CLIENT KHÔNG BỌC — và đây là chỗ nguy hiểm nhất của cả đợt, nên viết
 * rõ: *ai được phép làm việc này?* **Bất cứ ai cầm token.** Chính cái token là
 * giấy phép, y hệt `ShareLink` — tra nó LÀ cách tìm ra dự án, nên không có
 * `projectId` nào để lọc trước. Chốt chặn không nằm ở quyền người gọi mà nằm ở
 * chỗ khác: tra theo `tokenHash` là khoá DUY NHẤT, nên câu này trả về đúng một
 * dòng hoặc không dòng nào — không có đường nào liệt kê, dò, hay mở rộng ra dự
 * án khác. Hàm này cũng không trả về gì ngoài tên dự án và vai trò sẽ cấp.
 */
export async function findInviteByToken(token: string): Promise<InviteFound | null> {
  if (!token) return null;
  const row = await unscopedPrisma.invite.findUnique({
    where: { tokenHash: hashInviteToken(token) },
    select: {
      id: true,
      projectId: true,
      role: true,
      expiresAt: true,
      revokedAt: true,
      usedAt: true,
      project: { select: { name: true } },
    },
  });
  if (!row) return null;

  // Thứ tự nói lý do: thu hồi là hành động của chủ nhà nên nói trước; đã dùng
  // rồi thì chuyện hết hạn không còn ý nghĩa gì.
  const problem: InviteProblem | null = row.revokedAt
    ? "da-thu-hoi"
    : row.usedAt
      ? "da-dung"
      : row.expiresAt.getTime() <= Date.now()
        ? "het-han"
        : null;

  return {
    id: row.id,
    projectId: row.projectId,
    projectName: row.project.name,
    role: row.role,
    problem,
  };
}

export type RedeemResult =
  | { ok: true; projectId: string; projectName: string; daLaThanhVien: boolean }
  | { ok: false; problem: InviteProblem };

/**
 * Nhận lời mời: biến token thành một dòng `Membership`.
 *
 * Cú "đánh dấu đã dùng" là một `updateMany` CÓ ĐIỀU KIỆN (`usedAt: null`,
 * chưa thu hồi, chưa hết hạn) chứ không phải đọc-rồi-ghi. Đọc-rồi-ghi thì hai
 * người bấm cùng một giây đều thấy "chưa dùng" và cả hai cùng vào — mà link
 * này đã nói rõ là dùng một lần. Đếm số dòng đổi được: khác 1 là người kia
 * nhanh tay hơn, và mình phải ra về.
 *
 * `prisma.membership` KHÔNG được lớp bọc lọc (Membership nằm trong
 * `IDENTITY_MODELS`), nên `projectId` ở đây phải tự viết. Nó lấy từ chính dòng
 * `Invite` vừa tra ra, không lấy từ bất cứ thứ gì người dùng gửi lên.
 */
export async function redeemInvite(token: string, accountId: string): Promise<RedeemResult> {
  const invite = await findInviteByToken(token);
  if (!invite) return { ok: false, problem: "khong-co" };
  if (invite.problem) return { ok: false, problem: invite.problem };

  const bayGio = new Date();
  const daLaThanhVien = await withProject(invite.projectId, async () =>
    prisma.$transaction(async (tx) => {
      const claim = await tx.invite.updateMany({
        where: { id: invite.id, usedAt: null, revokedAt: null, expiresAt: { gt: bayGio } },
        data: { usedAt: bayGio, usedByAccountId: accountId },
      });
      if (claim.count !== 1) throw new MatLuotError();

      const cu = await tx.membership.findUnique({
        where: { accountId_projectId: { accountId, projectId: invite.projectId } },
        select: { id: true },
      });
      if (cu) {
        // Đã là thành viên rồi thì lời mời KHÔNG đổi vai trò — không nâng, mà
        // cũng không hạ. Đổi quyền của một người là việc chủ nhà làm trên
        // trang thành viên, nhìn thấy mặt danh sách; không phải việc của một
        // cái link mà ai cầm cũng bấm được.
        await tx.membership.update({ where: { id: cu.id }, data: { acceptedAt: bayGio } });
        return true;
      }
      await tx.membership.create({
        data: { accountId, projectId: invite.projectId, role: invite.role, acceptedAt: bayGio },
      });
      return false;
    }),
  ).catch((e: unknown) => {
    if (e instanceof MatLuotError) return null;
    throw e;
  });

  if (daLaThanhVien === null) return { ok: false, problem: "da-dung" };
  return {
    ok: true,
    projectId: invite.projectId,
    projectName: invite.projectName,
    daLaThanhVien,
  };
}

/** Thua cuộc đua giành lượt dùng duy nhất của một link mời. */
class MatLuotError extends Error {
  constructor() {
    super("Link mời vừa có người khác dùng mất.");
    this.name = "MatLuotError";
  }
}

/* ---------------------------------------------------------------------------
 * Lời mời đang chờ đăng nhập.
 *
 * Người được mời hầu như luôn bấm link TRƯỚC khi đăng nhập — họ mở Zalo, bấm
 * vào, và app chưa biết họ là ai. Không có chỗ nhớ thì đường đi là: bấm link →
 * bị đẩy về trang đăng nhập → đăng nhập xong → phải lục lại Zalo bấm link lần
 * nữa. Lần thứ hai ấy là chỗ người ta bỏ cuộc.
 *
 * Nên token được cất vào một cookie ngắn hạn, và `startSession()` tiêu nó ngay
 * khi biết người đăng nhập là ai.
 *
 * Cookie này mang một bí mật, nên: HttpOnly (JavaScript trong trang không đọc
 * được), SameSite=Lax, sống 30 phút, và bị XOÁ ngay lần đọc đầu tiên dù việc
 * nhận lời mời thành công hay không. Không để một bí mật nằm lại trong trình
 * duyệt lâu hơn mức nó cần.
 * ------------------------------------------------------------------------- */

const INVITE_COOKIE = "qlxn_moi";
const INVITE_COOKIE_MAX_AGE = 30 * 60;

export async function rememberInvite(token: string): Promise<void> {
  const store = await cookies();
  store.set(INVITE_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: INVITE_COOKIE_MAX_AGE,
  });
}

/**
 * Đọc mà KHÔNG xoá — chỉ để trang `/moi` biết đang mời vào dự án nào.
 *
 * Trang là Server Component nên không xoá cookie được kể cả khi muốn; tách
 * thành hàm riêng để chỗ gọi nói rõ ý định, chứ không phải để lách.
 */
export async function peekRememberedInvite(): Promise<string | null> {
  const store = await cookies();
  return store.get(INVITE_COOKIE)?.value ?? null;
}

/** Đọc MỘT LẦN rồi xoá. Gọi hai lần thì lần sau không còn gì. */
export async function takeRememberedInvite(): Promise<string | null> {
  const store = await cookies();
  const token = store.get(INVITE_COOKIE)?.value;
  if (!token) return null;
  store.delete(INVITE_COOKIE);
  return token;
}
