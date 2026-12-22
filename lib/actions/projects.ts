"use server";

import { requireAccount, startSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { nfc } from "@/lib/text";
import { parseMoneyInput } from "@/lib/parse/money";
import {
  createProjectFor,
  listMembers,
  listProjectsOf,
  removeMember,
  roleOnProject,
  type ProjectChoice,
} from "@/lib/projects";
import {
  hashInviteToken,
  newInviteToken,
  redeemInvite,
  takeRememberedInvite,
  INVITE_DAYS_DEFAULT,
  INVITE_DAYS_MAX,
  INVITE_PROBLEM_TEXT,
} from "@/lib/invites";
import { accountAction, ownerAction, revalidateAll, type ActionResult } from "./shared";

/**
 * Bốn việc của trang "Dự án & thành viên", chia làm hai nhóm theo CỔNG QUYỀN
 * mà chúng phải đi qua — và nhầm cổng là cả lỗ hổng:
 *
 *  `accountAction` (đi ngang mọi dự án, KHÔNG có lớp lọc):
 *      chuyển dự án, tạo dự án mới
 *  `ownerAction`   (gọn trong dự án đang mở, có lớp lọc):
 *      tạo link mời, thu hồi link mời, gỡ thành viên
 *
 * Nhóm trên tự tay kiểm quyền qua `lib/projects.ts`. Nhóm dưới để lớp bọc kiểm
 * hộ: `prisma.invite.*` tự thêm `where: { projectId }` nên chủ nhà A không có
 * đường chạm vào link mời của chủ nhà B, kể cả khi biết đúng id.
 */

/* --- Chuyển dự án ------------------------------------------------------- */

/**
 * Mở sổ của một dự án khác.
 *
 * `projectId` đến thẳng từ tay người dùng, nên nó là MỘT LỜI ĐỀ NGHỊ, y như
 * `projectId` trong cookie. `roleOnProject()` là chỗ nó thành sự thật — hoặc
 * không. Gọi thẳng action này với id của nhà người khác thì dừng ở đó.
 *
 * Chú ý chỗ này: không nói "dự án không tồn tại" mà cũng không nói "bạn không
 * có quyền" — một câu chung cho cả hai, để người dò không đoán được id nào có
 * thật trên hệ thống.
 */
export async function switchProjectAction(projectId: string): Promise<ActionResult> {
  return accountAction(async (acc) => {
    const role = await roleOnProject(acc.accountId, projectId);
    if (!role) throw new Error("Bạn không phải thành viên của dự án này.");

    // Ghi dự án mới vào cookie. `getSessionState()` vẫn đối chiếu lại với
    // `Membership` ở MỌI request sau đó, nên cookie này không phải là giấy
    // thông hành vĩnh viễn: quyền bị gỡ lúc nào là mất lúc ấy.
    await startSession({ role: acc.role, sid: acc.sid, user: acc.user, projectId });
    revalidateAll();
    return { ok: true };
  });
}

/** Danh sách dự án của chính người đang đăng nhập — dùng cho trang /du-an. */
export async function myProjectsAction(): Promise<ActionResult<ProjectChoice[]>> {
  return accountAction(async (acc) => ({
    ok: true,
    data: await listProjectsOf(acc.accountId),
  }));
}

/* --- Tạo dự án mới ------------------------------------------------------ */

/**
 * Tạo dự án mới; người tạo thành OWNER của nó, rồi mở luôn sổ đó.
 *
 * Chặn vai trò realm `viewer`: một tài khoản chỉ-xem mà tạo được dự án thì nó
 * tự nâng mình thành chủ nhà, chỉ là chủ nhà của một cuốn sổ trống. Chuyện ấy
 * không phá được dữ liệu của ai, nhưng nó biến "chỉ xem" thành một lời nói
 * suông, và app có bao nhiêu dự án là bấy nhiêu người lạ tạo ra.
 */
export async function createProjectAction(input: {
  name: string;
  budget: string | number;
}): Promise<ActionResult<{ projectId: string }>> {
  return accountAction(async (acc) => {
    if (acc.role !== "owner") {
      throw new Error("Tài khoản chỉ-xem không tạo được dự án mới.");
    }

    const budget = parseMoneyInput(String(input.budget));
    if (budget === null) throw new Error("Ngân sách không hợp lệ");

    const projectId = await createProjectFor(acc.accountId, input.name, budget);

    // Mở luôn sổ vừa tạo: người ta bấm "Tạo dự án" là để vào đó làm việc,
    // không phải để nhìn thêm một dòng trong danh sách.
    await startSession({ role: acc.role, sid: acc.sid, user: acc.user, projectId });
    revalidateAll();
    return { ok: true, data: { projectId } };
  });
}

/* --- Link mời ----------------------------------------------------------- */

/**
 * Tạo một link mời dùng một lần cho DỰ ÁN ĐANG MỞ.
 *
 * Đi bằng `ownerAction` nên hai thứ có sẵn: người gọi chắc chắn là chủ nhà, và
 * `prisma.invite.create` tự đóng dấu `projectId` của dự án đang mở. Không có
 * tham số `projectId` nào ở đây — thêm nó vào là mở ra đúng cái lỗ mà lớp bọc
 * đang bịt.
 *
 * Token trả về cho người gọi NHƯNG KHÔNG vào database (chỉ hash vào), và
 * KHÔNG vào `AuditLog`: dòng nhật ký chỉ ghi "đã tạo một lời mời vai trò X cho
 * ai", không ghi cái link. Nhật ký là thứ người ta xuất ra, gửi đi, dán vào
 * tin nhắn khi đi hỏi lỗi — một bí mật nằm trong đó là một bí mật đã rò.
 */
export async function createInviteAction(input: {
  role: "OWNER" | "VIEWER";
  label?: string;
  days?: number;
}): Promise<ActionResult<{ token: string }>> {
  return ownerAction(async () => {
    if (input.role !== "OWNER" && input.role !== "VIEWER") {
      throw new Error("Vai trò không hợp lệ");
    }
    const days = Math.round(input.days ?? INVITE_DAYS_DEFAULT);
    if (!Number.isFinite(days) || days < 1 || days > INVITE_DAYS_MAX) {
      throw new Error(`Hạn dùng phải từ 1 đến ${INVITE_DAYS_MAX} ngày`);
    }

    // Dọn lời mời đã chết hẳn của dự án này trước khi thêm cái mới.
    //
    // Chỉ xoá thứ đã chết QUÁ LÂU (30 ngày), không xoá mọi thứ đã chết: chủ nhà
    // còn muốn thấy "link gửi cho anh Tuấn đã có người dùng hôm kia". Một bảng
    // sạch mà xoá mất vết ai đã vào bằng đường nào thì không đáng.
    //
    // Gắn ở đây chứ không ở một lịch chạy nền: dọn đúng lúc bảng sắp dài thêm,
    // và không phải nuôi thêm một thứ chạy ngầm chỉ để xoá vài dòng. Đổi lại,
    // dự án không ai mời ai nữa thì không bao giờ được dọn — chấp nhận, vì khi
    // ấy bảng cũng không dài thêm.
    const HAN_GIU = 30 * 24 * 60 * 60 * 1000;
    const cat = new Date(Date.now() - HAN_GIU);
    await prisma.invite.deleteMany({
      where: {
        OR: [{ expiresAt: { lt: cat } }, { usedAt: { lt: cat } }, { revokedAt: { lt: cat } }],
      },
    });

    const token = newInviteToken();
    const invite = await prisma.invite.create({
      data: {
        tokenHash: hashInviteToken(token),
        role: input.role,
        label: nfc(input.label?.trim() ?? "").slice(0, 80),
        expiresAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000),
      },
    });

    await writeAudit({
      entity: "Invite",
      entityId: invite.id,
      action: "CREATE",
      // Cố ý KHÔNG có token, và cũng không có `before`/`after` của cả dòng —
      // `after` sẽ kéo theo `tokenHash` vào nhật ký.
      summary: `Tạo link mời (${input.role === "OWNER" ? "chủ nhà" : "chỉ xem"}), hạn ${days} ngày`,
    });

    revalidateAll();
    return { ok: true, data: { token } };
  });
}

/**
 * Nhận lời mời đang chờ trong cookie (người dùng vừa bấm nút trên `/moi`).
 *
 * `accountAction` chứ không `ownerAction`: người nhận lời mời rất thường là
 * người CHƯA thuộc dự án nào, nên họ không có `session.projectId` để
 * `ownerAction` mở ngữ cảnh. Và họ không cần — cả việc này nằm ngoài mọi dự
 * án cho tới đúng dòng `Membership` được tạo ra.
 *
 * Token lấy từ cookie HttpOnly chứ không từ tham số: tham số của một Server
 * Action là thứ trang web khác gọi được (Next.js có chốt Origin, nhưng không
 * nên dựa vào mình nó). Cookie `SameSite=Lax` thì không đi theo một POST từ
 * trang lạ.
 */
export async function acceptInviteAction(): Promise<ActionResult<{ projectName: string }>> {
  return accountAction(async (acc) => {
    const token = await takeRememberedInvite();
    if (!token) throw new Error("Không còn lời mời nào đang chờ. Hãy mở lại link mời.");

    const nhan = await redeemInvite(token, acc.accountId);
    if (!nhan.ok) throw new Error(INVITE_PROBLEM_TEXT[nhan.problem]);

    await startSession({
      role: acc.role,
      sid: acc.sid,
      user: acc.user,
      projectId: nhan.projectId,
    });
    revalidateAll();
    return { ok: true, data: { projectName: nhan.projectName } };
  });
}

/** Thu hồi: link mất tác dụng ngay, kể cả khi người kia đang mở nó. */
export async function revokeInviteAction(id: string): Promise<ActionResult> {
  return ownerAction(async () => {
    // Lớp bọc thêm `projectId` của dự án đang mở vào `where`, nên id của nhà
    // khác ra `null` chứ không ra dòng của họ.
    const before = await prisma.invite.findUnique({
      where: { id },
      select: { id: true, label: true, role: true, revokedAt: true },
    });
    if (!before) throw new Error("Không tìm thấy link mời");
    if (before.revokedAt) return { ok: true };

    await prisma.invite.update({ where: { id }, data: { revokedAt: new Date() } });
    await writeAudit({
      entity: "Invite",
      entityId: id,
      action: "UPDATE",
      summary: `Thu hồi link mời${before.label ? ` "${before.label}"` : ""}`,
    });
    revalidateAll();
    return { ok: true };
  });
}

/* --- Thành viên --------------------------------------------------------- */

/**
 * Gỡ một người khỏi dự án đang mở.
 *
 * `membershipId` là của người dùng gửi lên, nên `removeMember()` ghép nó với
 * `session.projectId` trong `where`. `session.projectId` thì đã qua
 * `resolveProjectState()` ở đầu request, nên nó là dự án thật của người này.
 *
 * Chủ nhà gỡ CHÍNH MÌNH là chuyện hợp lệ (miễn không phải chủ nhà cuối cùng) —
 * đó cũng là cách duy nhất để rời một dự án. Nhưng nếu chỉ xoá dòng
 * `Membership` rồi thôi thì cookie vẫn trỏ vào dự án vừa rời, và request kế
 * tiếp `resolveProjectState()` trả `denied` → mất phiên → bị đá về `/login`,
 * trông y như app vừa hỏng. Nên phải dời cookie sang chỗ khác ngay tại đây.
 */
export async function removeMemberAction(membershipId: string): Promise<ActionResult> {
  return ownerAction(async (session) => {
    // Giải danh tính TRƯỚC khi xoá, và giữ lại dùng sau.
    //
    // Không phải để tiết kiệm một câu truy vấn. Gọi `requireAccount()` SAU cú
    // xoá thì nó hỏng: `getSessionState()` đối chiếu `projectId` trong cookie
    // với bảng `Membership`, mà dòng Membership vừa bị chính mình xoá xong —
    // nên nó trả `denied`, rồi `requireAccount()` ném "cần một tài khoản đăng
    // nhập". Người vừa bấm "Rời dự án" sẽ thấy một câu vô nghĩa, và cookie thì
    // vẫn trỏ vào dự án họ không còn ở trong.
    const acc = await requireAccount();
    const truoc = await listMembers(session.projectId, null);
    const dong = truoc.find((m) => m.membershipId === membershipId);
    const laChinhMinh = dong !== undefined && dong.accountId === acc.accountId;

    await removeMember(session.projectId, membershipId);
    await writeAudit({
      entity: "Membership",
      entityId: membershipId,
      action: "DELETE",
      summary: laChinhMinh ? "Tự rời khỏi dự án" : "Gỡ một thành viên khỏi dự án",
    });

    if (laChinhMinh) {
      const conLai = (await listProjectsOf(acc.accountId)).find((p) => p.id !== session.projectId);
      // Không còn dự án nào thì cookie không mang `projectId`, và phiên rơi
      // về trạng thái "chưa có dự án" — `/chua-co-du-an` nói rõ, không trắng.
      await startSession({
        role: acc.role,
        sid: acc.sid,
        user: acc.user,
        projectId: conLai?.id,
      });
    }

    revalidateAll();
    return { ok: true };
  });
}
