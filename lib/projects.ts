import "server-only";
import { unscopedPrisma } from "./db";
import { mapMembershipRole, type Role } from "./auth";
import { nfc } from "./text";

/**
 * Những câu hỏi ĐI NGANG MỌI DỰ ÁN.
 *
 * Cả app chỉ có một luật về database: gọi Prisma thì phải ở trong một
 * `withProject`, và lớp bọc tự thêm `where: { projectId }`. Luật đó kín đến
 * mức quên là chương trình ném lỗi chứ không trả nhầm số.
 *
 * File này là chỗ luật đó KHÔNG áp dụng được, vì ba câu hỏi sau không thuộc dự
 * án nào cả:
 *   - "tôi là thành viên của những dự án nào?"
 *   - "tạo cho tôi một dự án mới"
 *   - "tôi có được vào dự án này không?"
 *
 * Nên mọi thứ ở đây đi bằng `unscopedPrisma` — client KHÔNG bọc, thấy sổ của
 * mọi gia chủ. Tự tay tháo lớp bảo vệ thì phải tự tay kiểm quyền, và quy tắc
 * của file này là: **mỗi lời gọi `unscopedPrisma` có một dòng ngay bên cạnh
 * nói ai được phép và đã kiểm ở đâu.**
 *
 * Một chốt chung cho cả file, đọc trước khi sửa bất cứ hàm nào: KHÔNG hàm nào
 * nhận một `projectId` rồi đọc thẳng ra dữ liệu. Mọi hàm đều bắt đầu từ
 * `accountId` của người đang đăng nhập và đi RA, qua bảng `Membership`. Dự án
 * nào không có dòng `Membership` nối tới `accountId` ấy thì không có đường nào
 * lọt vào kết quả — kể cả khi người gọi biết đúng id của nó.
 *
 * `accountId` thì lấy ở đâu cho chắc? Từ `currentAccount()` trong `lib/auth.ts`,
 * hàm này giải nó ra từ cookie ĐÃ KÝ cộng với dòng `AuthSession` trong database.
 * Không bao giờ nhận `accountId` từ tham số của một Server Action.
 *
 * `Membership` nằm trong `IDENTITY_MODELS` nên lớp bọc cố ý cho nó đi thẳng —
 * tức là `prisma.membership` và `unscopedPrisma.membership` hành xử GIỐNG HỆT
 * nhau. Ở đây cố ý viết `unscopedPrisma` cho đúng sự thật: dùng `prisma` chỉ
 * làm người đọc sau này tưởng có một lớp lọc đang chạy.
 */

export interface ProjectChoice {
  id: string;
  name: string;
  /** Vai trò của chính người đang đăng nhập trên dự án này. */
  role: Role;
  /** Chưa bấm nhận lời mời bao giờ (dòng Membership cấp tay, chẳng hạn). */
  joinedAt: Date;
}

/**
 * Danh sách dự án mà tài khoản này là thành viên.
 *
 * AI ĐƯỢC PHÉP: chính chủ tài khoản. KIỂM Ở ĐÂU: `accountId` do
 * `currentAccount()` giải từ cookie đã ký, và `where` lọc theo đúng nó — một
 * dự án không có `Membership` nối tới `accountId` này thì câu truy vấn không
 * có đường nào trả nó về.
 *
 * Vai trò lạ (không phải OWNER/EDITOR/VIEWER) thì BỎ dự án đó khỏi danh sách,
 * không đoán một vai trò mặc định — giống hệt cách `resolveProject()` xử.
 */
export async function listProjectsOf(accountId: string): Promise<ProjectChoice[]> {
  const rows = await unscopedPrisma.membership.findMany({
    where: { accountId },
    select: { role: true, invitedAt: true, project: { select: { id: true, name: true } } },
    orderBy: { invitedAt: "asc" },
  });
  const out: ProjectChoice[] = [];
  for (const r of rows) {
    const role = mapMembershipRole(r.role);
    if (!role) continue;
    out.push({ id: r.project.id, name: r.project.name, role, joinedAt: r.invitedAt });
  }
  return out;
}

/**
 * Tài khoản này có được mở dự án kia không, và với vai trò gì.
 *
 * Đây là chốt của việc chuyển dự án. `projectId` đi vào đây đến thẳng từ tay
 * người dùng (một nút bấm, hoặc một lời gọi Server Action tự chế), nên nó được
 * coi là **một lời đề nghị**, đúng như `projectId` trong cookie ở
 * `resolveProject()`. Nó chỉ thành sự thật khi có một dòng `Membership` khớp
 * cặp `(accountId, projectId)`.
 *
 * AI ĐƯỢC PHÉP: chính chủ tài khoản, và chỉ với những dự án họ là thành viên.
 * KIỂM Ở ĐÂU: ngay tại `where` dưới đây — khoá `accountId_projectId` là khoá
 * duy nhất ghép CẢ HAI, nên không có cách nào hỏi "dự án X" mà bỏ qua "của
 * tôi".
 */
export async function roleOnProject(accountId: string, projectId: string): Promise<Role | null> {
  if (!projectId) return null;
  const row = await unscopedPrisma.membership.findUnique({
    where: { accountId_projectId: { accountId, projectId } },
    select: { role: true },
  });
  if (!row) return null;
  return mapMembershipRole(row.role);
}

/**
 * Tạo một dự án mới và cấp OWNER cho người tạo.
 *
 * AI ĐƯỢC PHÉP: bất kỳ tài khoản nào đã đăng nhập và có vai trò realm "owner".
 * KIỂM Ở ĐÂU: ở `createProjectAction` trong `lib/actions/projects.ts`, trước
 * khi gọi xuống đây — hàm này không tự kiểm được vì nó không nhìn thấy cookie.
 * Đổi lại, nó không đọc của ai cả: nó chỉ GHI, và chỉ ghi hai dòng mới.
 *
 * Hai dòng ấy phải cùng sống hoặc cùng chết. Dự án không có OWNER là một dự án
 * không ai vào được, kể cả người vừa tạo ra nó — và cũng không ai xoá được.
 * Nên chúng đi trong một giao dịch.
 */
export async function createProjectFor(
  accountId: string,
  name: string,
  budget: bigint,
): Promise<string> {
  const ten = nfc(name.trim());
  if (!ten) throw new Error("Tên dự án không được để trống");
  if (budget <= 0n) throw new Error("Ngân sách phải lớn hơn 0");

  // Ghi hai dòng mới, không đọc dòng nào của ai. `project.create` bắt buộc đi
  // bằng client không bọc: lớp bọc lọc `Project` theo dự án ĐANG MỞ, nên trong
  // ngữ cảnh ấy không có đường nào tạo ra một dự án thứ hai.
  const id = await unscopedPrisma.$transaction(async (tx) => {
    const p = await tx.project.create({ data: { name: ten, budget } });
    await tx.membership.create({
      data: { accountId, projectId: p.id, role: "OWNER", acceptedAt: new Date() },
    });
    return p.id;
  });
  return id;
}

export interface MemberRow {
  membershipId: string;
  accountId: string;
  /** Tên hiển thị nếu có, nếu không thì `subject` của nhà cung cấp danh tính. */
  ten: string;
  email: string | null;
  /** OWNER | EDITOR | VIEWER — nguyên văn trong database. */
  role: string;
  invitedAt: Date;
  acceptedAt: Date | null;
  /** Chính là người đang xem trang. */
  laToi: boolean;
}

/**
 * Tên để in ra màn hình.
 *
 * Cửa mật khẩu `OWNER_PASSWORD` không đi qua nhà cung cấp danh tính nào, nên
 * nó mang danh tính tổng hợp `local/owner` (xem `identityOf` trong
 * `lib/auth.ts`). In thẳng `subject` ra thì danh sách thành viên hiện một dòng
 * ghi "owner" — đúng về mặt dữ liệu, vô nghĩa với người đọc.
 */
function tenHienThi(acc: { name: string | null; subject: string; issuer: string }): string {
  const dat = acc.name?.trim();
  if (dat) return dat;
  if (acc.issuer === "local" && acc.subject === "owner") return "Chủ nhà (đăng nhập bằng mật khẩu)";
  return acc.subject;
}

/**
 * Danh sách thành viên của MỘT dự án.
 *
 * AI ĐƯỢC PHÉP: chủ nhà của chính dự án ấy. KIỂM Ở ĐÂU: người gọi là
 * `ownerAction()`, hàm này đã chặn người chỉ-xem, và `projectId` truyền xuống
 * đây là `session.projectId` — tức là dự án mà `resolveProject()` đã đối chiếu
 * với `Membership` ở đầu mỗi request, KHÔNG phải một id người dùng gửi lên.
 */
export async function listMembers(projectId: string, toiLaAi: string | null): Promise<MemberRow[]> {
  const rows = await unscopedPrisma.membership.findMany({
    where: { projectId },
    select: {
      id: true,
      role: true,
      invitedAt: true,
      acceptedAt: true,
      account: { select: { id: true, name: true, email: true, subject: true, issuer: true } },
    },
    orderBy: { invitedAt: "asc" },
  });
  return rows.map((r) => ({
    membershipId: r.id,
    accountId: r.account.id,
    ten: tenHienThi(r.account),
    email: r.account.email,
    role: r.role,
    invitedAt: r.invitedAt,
    acceptedAt: r.acceptedAt,
    laToi: r.account.id === toiLaAi,
  }));
}

/**
 * Gỡ một thành viên khỏi dự án.
 *
 * AI ĐƯỢC PHÉP: chủ nhà của chính dự án ấy — xem ghi chú của `listMembers`,
 * cùng một đường kiểm. KIỂM Ở ĐÂU: `where` dưới đây mang CẢ `id` lẫn
 * `projectId`, và `projectId` đến từ phiên chứ không từ tham số. Thiếu nó thì
 * chủ nhà A chỉ cần đoán đúng một id là gỡ được người của chủ nhà B.
 *
 * Dùng `deleteMany` chứ không `delete`: `delete` tìm theo khoá chính nên không
 * nhận thêm điều kiện `projectId`, và nó ném lỗi khi không thấy dòng — tức là
 * phân biệt được "id không tồn tại" với "id tồn tại nhưng của nhà khác", một
 * kiểu rò rỉ nho nhỏ. `deleteMany` trả về 0 cho cả hai trường hợp.
 *
 * Không cho gỡ người OWNER cuối cùng: một dự án không còn chủ nhà nào là một
 * dự án không ai mời được ai, không ai sửa được gì, và cũng không ai xoá được.
 */
export async function removeMember(projectId: string, membershipId: string): Promise<void> {
  const row = await unscopedPrisma.membership.findFirst({
    where: { id: membershipId, projectId },
    select: { role: true },
  });
  if (!row) throw new Error("Không tìm thấy thành viên này trong dự án.");

  if (row.role === "OWNER") {
    const conLai = await unscopedPrisma.membership.count({
      where: { projectId, role: "OWNER", id: { not: membershipId } },
    });
    if (conLai === 0) {
      throw new Error(
        "Đây là chủ nhà duy nhất của dự án. Mời thêm một chủ nhà nữa rồi hãy gỡ người này.",
      );
    }
  }

  await unscopedPrisma.membership.deleteMany({ where: { id: membershipId, projectId } });
}
