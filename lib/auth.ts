import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma, unscopedPrisma, withProject } from "./db";
import { redeemInvite, takeRememberedInvite } from "./invites";

/**
 * Xác thực tối giản cho 1 chủ sở hữu + link chia sẻ chỉ xem (mục 2, 6.8, 7).
 * Cookie ký HMAC, HttpOnly, SameSite=Lax.
 */

export type Role = "owner" | "viewer";
export interface Session {
  role: Role;
  /** token của link chia sẻ, nếu là người xem. */
  token?: string;
  /** id dòng AuthSession, nếu đăng nhập bằng tài khoản Identity. */
  sid?: string;
  /** tên hiển thị, chỉ có khi đăng nhập bằng tài khoản Identity. */
  user?: string;
  /**
   * Dự án đang mở. Luôn có mặt khi `getSession()` trả về khác null — không có
   * dự án thì không có phiên, vì mọi dữ liệu sổ đều thuộc về một dự án.
   */
  projectId: string;
}

/**
 * Phiên lúc mới mở, trước khi biết dự án nào.
 *
 * `startSession` nhận kiểu này chứ không nhận `Session`: các chỗ gọi nó nằm ở
 * trang đăng nhập, trang đăng ký và luồng Entra, đều chỉ biết vai trò chứ
 * chưa biết dự án. Tự giải ra dự án ở trong `startSession` thì những chỗ đó
 * không phải sửa một dòng nào.
 */
export type SessionInput = Omit<Session, "projectId"> & { projectId?: string };

/** Vai trò ghi trong `Membership.role` đổi sang vai trò của app. */
export function mapMembershipRole(role: string): Role | null {
  if (role === "OWNER" || role === "EDITOR") return "owner";
  if (role === "VIEWER") return "viewer";
  return null;
}

/** Hai cổng đều phải qua: hẹp hơn thì thắng. */
function narrower(a: Role, b: Role): Role {
  return a === "viewer" || b === "viewer" ? "viewer" : "owner";
}

/**
 * Vai trò trong token Identity đổi sang vai trò của app.
 *
 * Trả null nghĩa là tài khoản có thật nhưng không được vào — tốt hơn là mặc
 * định cho xem: Identity phát token cho MỌI tài khoản đăng ký được, kể cả
 * người vừa tự đăng ký xong và chưa ai cấp quyền (chỉ tài khoản ĐẦU TIÊN của
 * hệ thống tự thành chủ nhà). Mặc định cho xem ở đây nghĩa là ai đăng ký
 * cũng đọc được sổ chi của nhà này.
 *
 * Tham số là mảng đã chuẩn hoá ở `lib/identity.ts#readClaims`. Đừng truyền
 * thẳng thứ đọc từ JSON vào đây: một CHUỖI cũng có `.includes`, nên
 * `"owners".includes("owner")` ra true và người lạ thành chủ nhà.
 */
export function mapVaiTro(roles: string[]): Role | null {
  if (roles.includes("owner")) return "owner";
  if (roles.includes("viewer")) return "viewer";
  return null;
}

const COOKIE = "qlxn_session";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 ngày

/**
 * Hạn tuyệt đối của một phiên Identity, tính từ lúc đăng nhập.
 *
 * Cookie sống 30 ngày để người dùng khỏi phải đăng nhập lại mỗi lần mở app,
 * nhưng một phiên thì không nên sống lâu như thế: càng lâu thì khoảng thời
 * gian giữa "thu hồi quyền" và "quyền thật sự mất" càng dài. Bảy ngày là chỗ
 * đứng giữa — vẫn tiện, mà kẻ bị cắt quyền không giữ được quyền cả tháng.
 */
const HAN_PHIEN_MS = 7 * 24 * 60 * 60 * 1000;

function secret(): string {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) {
    throw new Error("Thiếu AUTH_SECRET (ít nhất 16 ký tự) trong .env");
  }
  return s;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

/**
 * Cookie mang theo thời điểm phát (`iat`).
 *
 * Không có nó thì một cookie đã ký là **vĩnh viễn**: lộ một lần là dùng được
 * mãi mãi, bấm Đăng xuất không ảnh hưởng gì (đăng xuất chỉ xoá cookie ở máy
 * người dùng, bản sao của kẻ khác vẫn sống), đổi mật khẩu cũng không, và cách
 * duy nhất cắt được là đổi AUTH_SECRET — tức đá luôn mọi phiên đang chạy.
 * Riêng phiên đăng nhập bằng mật khẩu không có dòng nào trong database để mà
 * xoá, nên `iat` là chốt duy nhất của nó.
 */
interface CookiePayload extends SessionInput {
  iat: number;
}

function serialize(session: SessionInput): string {
  const body: CookiePayload = { ...session, iat: Date.now() };
  const payload = Buffer.from(JSON.stringify(body)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function deserialize(raw: string | undefined): SessionInput | null {
  if (!raw) return null;
  const dot = raw.lastIndexOf(".");
  if (dot <= 0) return null;
  const payload = raw.slice(0, dot);
  const mac = raw.slice(dot + 1);
  if (!safeEqual(mac, sign(payload))) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as Partial<CookiePayload>;
    if (parsed.role !== "owner" && parsed.role !== "viewer") return null;

    // Cookie cũ (phát trước khi có `iat`) coi như hết hạn: thà bắt đăng nhập
    // lại một lần còn hơn để một cookie không hạn sống tiếp.
    if (typeof parsed.iat !== "number") return null;
    if (Date.now() - parsed.iat > MAX_AGE * 1000) return null;

    return parsed as SessionInput;
  } catch {
    return null;
  }
}

const LOCAL_ISSUER = "local";
const LOCAL_SUBJECT = "owner";

/**
 * Danh tính của một phiên, dưới dạng cặp `(issuer, subject)` của `Account`.
 *
 * Cửa mật khẩu `OWNER_PASSWORD` không đi qua nhà cung cấp danh tính nào cả, nên
 * nó được gán một danh tính tổng hợp `local/owner` — đúng một tài khoản, vì
 * đúng một mật khẩu. Nhờ vậy cả hai cửa đi chung một đường kiểm `Membership`,
 * không phải viết hai nhánh rồi quên vá một nhánh.
 *
 * CẨN THẬN khi gọi hàm này từ chỗ mới. Nó KHÔNG nhận ra người xem qua link
 * chia sẻ: phiên ấy không có `sid`, nên hàm rơi vào nhánh cuối và trả về danh
 * tính `local/owner` — tức là tài khoản của cửa mật khẩu, một người hoàn toàn
 * khác. Hôm nay vô hại vì `getSessionState()` xử nhánh link chia sẻ TRƯỚC khi
 * tới đây, nhưng đó là một chốt nằm ở chỗ khác, không nằm trong hàm này.
 * Chỗ gọi mới phải tự loại phiên link chia sẻ ra trước — `requireAccount()`
 * làm đúng thế, bằng cách đi qua `getSessionState()` chứ không gọi thẳng.
 */
function identityOf(sid: string | undefined, username: string | undefined):
  | { issuer: string; subject: string }
  | null {
  if (sid) {
    if (!username) return null;
    return { issuer: process.env.IDENTITY_URL || "identity", subject: username };
  }
  return { issuer: LOCAL_ISSUER, subject: LOCAL_SUBJECT };
}

/**
 * Tài khoản của một danh tính, tạo nếu chưa có.
 *
 * `Account` và `Membership` là tầng danh tính — lớp bọc ở `lib/project-scope.ts`
 * cố ý cho chúng đi thẳng, vì đây chính là chỗ người ta TÌM RA mình thuộc dự án
 * nào. Lọc ở đây là con gà và quả trứng.
 */
async function accountFor(issuer: string, subject: string): Promise<string> {
  const row = await prisma.account.upsert({
    where: { issuer_subject: { issuer, subject } },
    update: {},
    create: { issuer, subject },
    select: { id: true },
  });
  return row.id;
}

/**
 * Cấp dự án đầu tiên cho một tài khoản chưa có `Membership` nào.
 *
 * Chỉ cấp khi database có ĐÚNG MỘT dự án. Đó là thế giới hiện tại — một ngôi
 * nhà — và luật này giữ nguyên hành vi cũ: ai qua được cổng vai trò của
 * Identity thì vào được sổ, y như trước.
 *
 * Ngày có dự án thứ hai, luật tự tắt: người mới đăng nhập sẽ không có dự án nào
 * và phải được mời. Đó là hành vi đúng, và nó bật lên mà không cần ai nhớ sửa
 * chỗ này — thà không cho vào còn hơn đoán xem họ thuộc nhà ai.
 *
 * ĐỢT GIAO DIỆN DỰ ÁN: luật này không đổi một dòng, nhưng HẬU QUẢ của nó thì
 * đổi hẳn, vì nay app tạo được dự án thứ hai ngay trên màn hình. Trước đợt
 * này, "không ra được dự án nào" trôi thẳng thành `getSession() === null`, và
 * người dùng bị đá về `/login` mà không hiểu vì sao — họ vừa đăng nhập xong
 * cơ mà. Nên `getSessionState()` bên dưới tách hẳn trường hợp ấy ra thành một
 * trạng thái riêng, `"no-project"`, để trang `/chua-co-du-an` nói rõ họ đang
 * thiếu cái gì (một lời mời) chứ không im lặng đẩy họ đi.
 */
async function bootstrapMembership(accountId: string, role: Role): Promise<string | null> {
  // Đếm dự án là câu hỏi đi ngang mọi dự án, nên phải hỏi bằng client không bọc.
  const projects = await unscopedPrisma.project.findMany({ select: { id: true }, take: 2 });
  if (projects.length !== 1) return null;

  const projectId = projects[0]!.id;
  await prisma.membership.upsert({
    where: { accountId_projectId: { accountId, projectId } },
    update: {},
    create: { accountId, projectId, role: role === "owner" ? "OWNER" : "VIEWER", acceptedAt: new Date() },
  });
  return projectId;
}

interface Resolved {
  projectId: string;
  role: Role;
}

/**
 * Ba kết cục của một lần giải dự án — và chúng KHÔNG được gộp làm một.
 *
 * Trước đợt này cả ba đều là `null`, nên tầng trên chỉ biết "không vào được"
 * mà không biết vì sao. Hai trong ba lý do dẫn tới hai màn hình khác hẳn nhau:
 *
 *  - `denied`  — có dự án, nhưng không phải cái cookie đang xin (cookie bị sửa
 *                tay, hoặc quyền vừa bị thu hồi). Phải MẤT PHIÊN. Nếu lặng lẽ
 *                tụt về dự án của chính họ thì ta đang dạy người ta rằng sửa
 *                cookie chẳng mất gì.
 *  - `no-project` — danh tính có thật, đăng nhập thật, nhưng chưa ai mời vào
 *                đâu cả. Đây KHÔNG phải lỗi, và tống họ về `/login` là một lỗi
 *                câm: họ vừa đăng nhập xong, đăng nhập lại cũng ra đúng chỗ
 *                này. Họ cần một lời mời, và phải có người nói ra điều đó.
 */
export type ProjectResolution =
  | ({ kind: "ok"; accountId: string } & Resolved)
  | { kind: "no-project"; accountId: string }
  | { kind: "denied" };

/**
 * Dự án mà phiên này được phép mở, và vai trò thật trên dự án đó.
 *
 * Đây là chốt chống IDOR. `projectId` nằm trong cookie, mà cookie thì do phía
 * người dùng giữ — dù đã ký thì nó vẫn chỉ chứng minh "chính app phát ra cái
 * này", không chứng minh "người này còn được vào đó". Nên con số trong cookie
 * chỉ là MỘT LỜI ĐỀ NGHỊ: nó phải khớp với một dòng `Membership` có thật thì
 * mới được dùng.
 *
 * Không khớp thì trả `null` — tức là mất phiên, phải đăng nhập lại — chứ KHÔNG
 * lặng lẽ đổi sang dự án của chính họ. Nếu quyền vừa bị thu hồi thì đúng là họ
 * phải ra ngoài; còn nếu cookie bị sửa tay thì im lặng chiều theo là dạy cho
 * người ta rằng sửa cookie không mất gì.
 *
 * Xuất ra ngoài để `tests/unit/project-context.test.ts` hỏi thẳng nó. Chốt
 * chống IDOR mà chỉ kiểm được gián tiếp qua trình duyệt thì sớm muộn cũng
 * không còn ai kiểm.
 */
export async function resolveProject(
  vaiTroToken: Role,
  sid: string | undefined,
  username: string | undefined,
  wanted: string | undefined,
): Promise<Resolved | null> {
  const r = await resolveProjectState(vaiTroToken, sid, username, wanted);
  return r.kind === "ok" ? { projectId: r.projectId, role: r.role } : null;
}

/**
 * Như `resolveProject`, nhưng nói rõ VÌ SAO khi không mở được.
 *
 * Toàn bộ phần kiểm quyền nằm ở đây; `resolveProject` chỉ là lớp mỏng bóp ba
 * kết cục xuống còn `Resolved | null` cho 4 chỗ gọi cũ (và cho bộ kiểm
 * `tests/unit/project-context.test.ts`, vốn hỏi thẳng nó).
 *
 * `prisma.membership` ở dưới KHÔNG được lớp bọc lọc — `Membership` nằm trong
 * `IDENTITY_MODELS`, vì đây chính là chỗ người ta TÌM RA mình thuộc dự án nào.
 * Chốt thay thế: câu truy vấn lọc theo `accountId`, và `accountId` giải ra từ
 * `(issuer, subject)` của phiên, không phải từ thứ gì người dùng gửi lên.
 */
export async function resolveProjectState(
  vaiTroToken: Role,
  sid: string | undefined,
  username: string | undefined,
  wanted: string | undefined,
): Promise<ProjectResolution> {
  const identity = identityOf(sid, username);
  if (!identity) return { kind: "denied" };

  const accountId = await accountFor(identity.issuer, identity.subject);
  let rows = await prisma.membership.findMany({
    where: { accountId },
    select: { projectId: true, role: true },
    orderBy: { invitedAt: "asc" },
  });

  if (rows.length === 0) {
    const first = await bootstrapMembership(accountId, vaiTroToken);
    // Chưa thuộc dự án nào, mà hệ thống có 0 hoặc ≥2 dự án nên luật cấp-dự-án
    // -đầu-tiên không bật. Đây là người cần một lời mời, không phải kẻ gian.
    if (!first) return { kind: "no-project", accountId };
    rows = [{ projectId: first, role: vaiTroToken === "owner" ? "OWNER" : "VIEWER" }];
  }

  const chosen = wanted ? rows.find((r) => r.projectId === wanted) : rows[0];
  // CÓ dự án, nhưng không phải cái đang xin. Khác hẳn trường hợp trên.
  if (!chosen) return { kind: "denied" };

  const memberRole = mapMembershipRole(chosen.role);
  if (!memberRole) return { kind: "denied" };

  return {
    kind: "ok",
    accountId,
    projectId: chosen.projectId,
    role: narrower(vaiTroToken, memberRole),
  };
}

/**
 * Ba trạng thái của một người mở app. Xem `ProjectResolution` để biết vì sao
 * "chưa đăng nhập" và "đăng nhập rồi nhưng chưa thuộc dự án nào" phải là hai
 * thứ khác nhau.
 *
 * `accountId` đi kèm vì những việc ĐI NGANG MỌI DỰ ÁN (xem `lib/projects.ts`)
 * đều cần nó, và nó phải được giải ra ở đây — từ cookie đã ký cộng dòng
 * `AuthSession` — chứ không bao giờ nhận từ tham số của một Server Action.
 * `null` nghĩa là phiên này không có tài khoản nào: người xem qua link chia sẻ.
 */
export type SessionState =
  | { kind: "none" }
  | { kind: "no-project"; accountId: string; role: Role; sid?: string; user?: string }
  | { kind: "ok"; session: Session; accountId: string | null };

export async function getSession(): Promise<Session | null> {
  const state = await getSessionState();
  return state.kind === "ok" ? state.session : null;
}

export async function getSessionState(): Promise<SessionState> {
  const store = await cookies();
  const session = deserialize(store.get(COOKIE)?.value);
  if (!session) return { kind: "none" };

  // Phiên Identity sống chừng nào dòng AuthSession còn đó. Xoá dòng là phiên
  // chết ngay, kể cả khi cookie vẫn còn hạn trong trình duyệt.
  if (session.sid) {
    const row = await prisma.authSession.findUnique({
      where: { id: session.sid },
      select: { id: true, roles: true, createdAt: true, username: true },
    });
    if (!row) return { kind: "none" };

    // Vai trò lấy từ DATABASE, không lấy từ cookie. Cookie được ký nên không
    // giả được, nhưng nó ghi lại vai trò ở thời điểm ĐĂNG NHẬP và không bao
    // giờ tự đổi. Tin nó nghĩa là hạ quyền một người trong Identity xong họ
    // vẫn giữ nguyên quyền cũ cho tới khi cookie hết hạn — tức là chủ nhà mất
    // hẳn khả năng thu hồi, mà lại tưởng đã thu hồi xong.
    const vaiTro = mapVaiTro(row.roles.split(",").filter(Boolean));
    if (!vaiTro) return { kind: "none" };

    // Hạn tuyệt đối. Không có nó thì một phiên mở ra là sống đủ 30 ngày của
    // cookie, bất kể Identity nghĩ gì — refresh token bên đó sống 14 ngày mà
    // app không đọc con số đó, nên app phải tự có trần của mình.
    if (Date.now() - row.createdAt.getTime() > HAN_PHIEN_MS) {
      await prisma.authSession.deleteMany({ where: { id: session.sid } });
      return { kind: "none" };
    }

    const open = await resolveProjectState(vaiTro, session.sid, row.username, session.projectId);
    if (open.kind === "denied") return { kind: "none" };
    if (open.kind === "no-project") {
      return {
        kind: "no-project",
        accountId: open.accountId,
        role: vaiTro,
        sid: session.sid,
        user: row.username,
      };
    }
    return {
      kind: "ok",
      accountId: open.accountId,
      session: { ...session, role: open.role, projectId: open.projectId },
    };
  }

  // Link chia sẻ có thể bị thu hồi bất cứ lúc nào.
  if (session.role === "viewer") {
    if (!session.token) return { kind: "none" };
    // Tra token là cách TÌM RA dự án, nên nó phải đi bằng client không bọc —
    // lọc theo dự án ở đây là con gà và quả trứng. Đây là lời gọi `shareLink`
    // duy nhất trong cây mã được phép không lọc, cùng với lời gọi sinh đôi của
    // nó ở `app/share/[token]/route.ts`.
    const link = await unscopedPrisma.shareLink.findUnique({
      where: { token: session.token },
      select: { projectId: true, revokedAt: true },
    });
    if (!link || link.revokedAt) return { kind: "none" };
    // Dự án lấy từ chính dòng link, không lấy từ cookie: cái token là giấy
    // phép, và nó chỉ mở được đúng một cánh cửa.
    //
    // `accountId: null` — người xem qua link chia sẻ KHÔNG có tài khoản, và
    // cũng không cần. Hệ quả: mọi việc đi ngang dự án (chuyển dự án, tạo dự
    // án, mời người) đều từ chối họ ngay ở `requireAccount()`, chứ không phải
    // từ chối muộn ở tầng database. Xem ghi chú ở `identityOf()`.
    return {
      kind: "ok",
      accountId: null,
      session: { ...session, role: "viewer", projectId: link.projectId },
    };
  }

  // Cửa mật khẩu `OWNER_PASSWORD`.
  const open = await resolveProjectState("owner", undefined, undefined, session.projectId);
  if (open.kind === "denied") return { kind: "none" };
  if (open.kind === "no-project") {
    return { kind: "no-project", accountId: open.accountId, role: "owner" };
  }
  return {
    kind: "ok",
    accountId: open.accountId,
    session: { ...session, role: open.role, projectId: open.projectId },
  };
}

export async function startSession(session: SessionInput): Promise<void> {
  const store = await cookies();

  // Cookie sắp trỏ sang chỗ khác. Dòng AuthSession mà nó đang trỏ tới sẽ
  // không còn đường nào với tới được: không ai đọc được nữa, endSession cũng
  // không chạm tới — mà refresh token nằm trong đó thì vẫn sống nguyên. Đó là
  // một chiếc chìa khoá còn dùng được bị bỏ quên trong ngăn kéo. Dọn ngay đây.
  //
  // Hay gặp nhất khi đang đăng nhập rồi lại gửi form đăng nhập lần nữa: app
  // mở thêm một phiên nữa, và phiên cũ thành chiếc chìa khoá bỏ quên.
  //
  // Chỉ dọn ĐÚNG dòng của cookie này, không dọn mọi phiên cùng tên người dùng:
  // chủ nhà mở sổ trên máy tính ở nhà không có lý do gì phải đá cái điện thoại
  // đang dùng ngoài công trường ra ngoài.
  //
  // Chỉ dọn khi phiên MỚI cũng là phiên Identity. Nếu không có điều kiện này
  // thì một cú bấm vào link chia sẻ sẽ xoá phiên đăng nhập của chủ nhà: cookie
  // SameSite=Lax vẫn được gửi trong điều hướng cấp cao nhất, nên chỉ cần gửi
  // cho họ cái link là đá được họ ra ngoài và hạ họ xuống chỉ-xem. Phiên link
  // chia sẻ không có `sid`, nên nó chẳng bỏ lại refresh token nào — không có
  // gì để dọn, và cũng không có quyền dọn thứ của người khác.
  const truoc = deserialize(store.get(COOKIE)?.value);
  if (session.sid && truoc?.sid && truoc.sid !== session.sid) {
    await prisma.authSession.deleteMany({ where: { id: truoc.sid } });
  }

  // Chốt dự án ngay lúc mở phiên, và ghi nó vào cookie. Không bắt buộc phải ra
  // được một dự án: các chỗ gọi hàm này nằm ở trang đăng nhập, trang đăng ký
  // và luồng Entra, đều không có đường báo lỗi tử tế cho người dùng. Không ra
  // thì cookie không mang `projectId`, và `getSession()` sẽ thử lại ở request
  // sau — nếu vẫn không ra thì người dùng về trang đăng nhập.
  const chotDuAn = async (): Promise<string | undefined> => {
    if (session.projectId) return session.projectId;
    if (session.token) {
      const link = await unscopedPrisma.shareLink.findUnique({
        where: { token: session.token },
        select: { projectId: true },
      });
      return link?.projectId;
    }

    // Vừa bấm vào một link mời rồi mới đăng nhập? Tiêu nó ở đây.
    //
    // Đây là chỗ đúng chứ không phải chỗ tiện: "phiên này mở dự án nào" được
    // quyết đúng một lần, ngay tại đây, và một lời mời vừa nhận chính là câu
    // trả lời mới cho câu hỏi ấy. Nhét việc này vào trang đăng nhập thì phải
    // nhét vào CẢ BA trang (mật khẩu, đăng nhập, đăng ký) rồi quên một.
    //
    // `takeRememberedInvite()` xoá cookie ngay lần đọc đầu, nên dù nhận hỏng
    // cũng không còn một bí mật nằm lại trong trình duyệt. Nhận hỏng thì đi
    // tiếp xuống `resolveProjectState` như không có gì — người dùng sẽ thấy lý
    // do thật khi họ mở lại chính cái link đó.
    const tokenMoi = await takeRememberedInvite();
    if (tokenMoi) {
      const identity = identityOf(session.sid, session.user);
      if (identity) {
        const accountId = await accountFor(identity.issuer, identity.subject);
        const nhan = await redeemInvite(tokenMoi, accountId);
        if (nhan.ok) return nhan.projectId;
      }
    }

    const open = await resolveProject(session.role, session.sid, session.user, undefined);
    return open?.projectId;
  };

  store.set(COOKIE, serialize({ ...session, projectId: await chotDuAn() }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function endSession(): Promise<void> {
  const store = await cookies();
  const session = deserialize(store.get(COOKIE)?.value);
  // Xoá luôn token phía máy chủ, đừng chỉ bỏ cookie: refresh token còn trong
  // database là cái cửa vẫn mở.
  if (session?.sid) {
    await prisma.authSession.deleteMany({ where: { id: session.sid } });
  }
  store.delete(COOKIE);
}

export function checkOwnerPassword(input: string): boolean {
  const expected = process.env.OWNER_PASSWORD;
  if (!expected) throw new Error("Thiếu OWNER_PASSWORD trong .env");
  return safeEqual(input, expected);
}

/**
 * Cửa sau `OWNER_PASSWORD` có mở được không.
 *
 * Tách ra khỏi `checkOwnerPassword` vì nó NÉM khi thiếu biến môi trường, mà
 * trang đăng nhập cần hỏi "có cửa sau không" ở đúng cái lúc Identity đang
 * hỏng — chỗ tệ nhất để nhận thêm một lỗi 500. Hỏi trước, so sau.
 */
export function ownerPasswordEnabled(): boolean {
  return Boolean(process.env.OWNER_PASSWORD);
}

/** Dùng ở layout: chưa đăng nhập thì về trang đăng nhập. */
export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

/** Mọi Server Action ghi dữ liệu phải gọi hàm này trước. */
/**
 * Chặn mọi thứ không phải chủ nhà, và trả luôn phiên cho người gọi.
 *
 * Trả về phiên chứ không trả `void`: phần lớn chỗ gọi hàm này xong lại gọi
 * `getSession()` ngay sau đó để biết mình đang phục vụ ai, tức là đọc
 * database hai lần cho cùng một câu hỏi.
 */
export async function requireOwner(): Promise<Session> {
  const session = await getSession();
  if (session?.role !== "owner") {
    throw new Error("Link chia sẻ chỉ xem — không sửa được dữ liệu.");
  }
  return session;
}

/**
 * Danh tính của người đang đăng nhập, KHÔNG kèm dự án nào.
 *
 * Mọi việc đi ngang mọi dự án đều bắt đầu từ đây: liệt kê dự án của tôi,
 * chuyển dự án, tạo dự án mới. Những việc ấy không dùng được `ownerAction()`
 * vì `ownerAction` mở `withProject(session.projectId)` — mà người chưa thuộc
 * dự án nào thì không có `session.projectId`, và "tạo dự án mới" thì theo định
 * nghĩa nằm ngoài mọi dự án.
 *
 * Nên `requireAccount()` là cái cổng thay thế, và nó phải chặn đủ ba thứ:
 *  1. chưa đăng nhập;
 *  2. đang xem qua LINK CHIA SẺ — phiên ấy không có tài khoản nào cả, và nếu
 *     không chặn ở đây thì `identityOf()` sẽ gán nhầm cho nó danh tính
 *     `local/owner` của cửa mật khẩu (xem ghi chú ở `identityOf`);
 *  3. vai trò realm không cho sửa — chuyện ấy để người gọi tự quyết, vì "xem
 *     danh sách dự án của tôi" thì người chỉ-xem vẫn được, còn "tạo dự án
 *     mới" thì không.
 */
export interface AccountHandle {
  accountId: string;
  /** Vai trò realm/mật khẩu, CHƯA giao với vai trò trên dự án nào. */
  role: Role;
  sid?: string;
  user?: string;
  /** Dự án đang mở, nếu có. `undefined` khi tài khoản chưa thuộc dự án nào. */
  projectId?: string;
}

export async function currentAccount(): Promise<AccountHandle | null> {
  const state = await getSessionState();
  if (state.kind === "none") return null;
  if (state.kind === "no-project") {
    return {
      accountId: state.accountId,
      role: state.role,
      sid: state.sid,
      user: state.user,
    };
  }
  // Người xem qua link chia sẻ: `accountId` là null, không có tài khoản nào.
  if (state.accountId === null) return null;
  return {
    accountId: state.accountId,
    role: state.session.role,
    sid: state.session.sid,
    user: state.session.user,
    projectId: state.session.projectId,
  };
}

export async function requireAccount(): Promise<AccountHandle> {
  const acc = await currentAccount();
  if (!acc) {
    throw new Error(
      "Việc này cần một tài khoản đăng nhập. Link chia sẻ chỉ xem được số, không vào được dự án.",
    );
  }
  return acc;
}

export async function isReadOnly(): Promise<boolean> {
  return (await getSession())?.role !== "owner";
}

export function newShareToken(): string {
  return randomBytes(24).toString("base64url");
}

/**
 * Mở ngữ cảnh dự án của phiên hiện tại rồi chạy `fn`.
 *
 * Đây là một trong hai cửa duy nhất để code của app chạm vào database. Mọi lời
 * gọi Prisma bên trong `fn` tự lọc theo dự án đang mở; gọi ở ngoài thì lớp bọc
 * ném lỗi (xem `lib/project-scope.ts`).
 *
 * Vì sao phải truyền hàm vào chứ không chỉ gọi `openProject()` rồi viết tiếp:
 * ngữ cảnh đi bằng `AsyncLocalStorage`, và `enterWith()` — cách duy nhất đặt
 * ngữ cảnh mà không cần callback — KHÔNG lan ngược lên người gọi trên Node 24
 * (đã thử: `getStore()` ở người gọi vẫn `undefined`). Nên callback là cách duy
 * nhất chạy được, chứ không phải một lựa chọn về khẩu vị.
 */
export async function withCurrentProject<T>(fn: (session: Session) => Promise<T>): Promise<T> {
  const session = await requireSession();
  return withProject(session.projectId, () => fn(session));
}

/** Như `withCurrentProject`, nhưng chặn người chỉ-xem. Dùng cho mọi đường ghi. */
export async function withOwnerProject<T>(fn: (session: Session) => Promise<T>): Promise<T> {
  const session = await requireOwner();
  return withProject(session.projectId, () => fn(session));
}
