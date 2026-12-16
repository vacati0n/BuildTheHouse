import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "./db";

/**
 * Xác thực tối giản cho 1 chủ sở hữu + link chia sẻ chỉ xem (mục 2, 6.8, 7).
 * Cookie ký HMAC, HttpOnly, SameSite=Lax.
 */

export type Role = "owner" | "viewer";
export interface Session {
  role: Role;
  /** token của link chia sẻ, nếu là người xem. */
  token?: string;
  /** id dòng AuthSession, nếu đăng nhập bằng Keycloak. */
  sid?: string;
  /** tên hiển thị, chỉ có khi đăng nhập bằng Keycloak. */
  user?: string;
}

/**
 * Vai trò trong realm Keycloak đổi sang vai trò của app.
 *
 * Trả null nghĩa là tài khoản có thật nhưng không được vào — tốt hơn là mặc
 * định cho xem: thêm một người vào realm cho một ứng dụng khác mà vô tình mở
 * luôn sổ chi của nhà này thì tệ.
 */
export function mapRealmRoles(roles: string[]): Role | null {
  if (roles.includes("owner")) return "owner";
  if (roles.includes("viewer")) return "viewer";
  return null;
}

const COOKIE = "qlxn_session";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 ngày

/**
 * Hạn tuyệt đối của một phiên Keycloak, tính từ lúc đăng nhập.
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
interface CookiePayload extends Session {
  iat: number;
}

function serialize(session: Session): string {
  const body: CookiePayload = { ...session, iat: Date.now() };
  const payload = Buffer.from(JSON.stringify(body)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function deserialize(raw: string | undefined): Session | null {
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

    return parsed as Session;
  } catch {
    return null;
  }
}

export async function getSession(): Promise<Session | null> {
  const store = await cookies();
  const session = deserialize(store.get(COOKIE)?.value);
  if (!session) return null;

  // Phiên Keycloak sống chừng nào dòng AuthSession còn đó. Xoá dòng là phiên
  // chết ngay, kể cả khi cookie vẫn còn hạn trong trình duyệt.
  if (session.sid) {
    const row = await prisma.authSession.findUnique({
      where: { id: session.sid },
      select: { id: true, roles: true, createdAt: true },
    });
    if (!row) return null;

    // Vai trò lấy từ DATABASE, không lấy từ cookie. Cookie được ký nên không
    // giả được, nhưng nó ghi lại vai trò ở thời điểm ĐĂNG NHẬP và không bao
    // giờ tự đổi. Tin nó nghĩa là hạ quyền một người trong Keycloak xong họ
    // vẫn giữ nguyên quyền cũ cho tới khi cookie hết hạn — tức là chủ nhà mất
    // hẳn khả năng thu hồi, mà lại tưởng đã thu hồi xong.
    const vaiTro = mapRealmRoles(row.roles.split(",").filter(Boolean));
    if (!vaiTro) return null;

    // Hạn tuyệt đối. Không có nó thì một phiên mở ra là sống đủ 30 ngày của
    // cookie, bất kể Keycloak nghĩ gì — realm đặt ssoSessionMaxLifespan 10
    // tiếng mà app không đọc con số đó, nên app phải tự có trần của mình.
    if (Date.now() - row.createdAt.getTime() > HAN_PHIEN_MS) {
      await prisma.authSession.deleteMany({ where: { id: session.sid } });
      return null;
    }

    return { ...session, role: vaiTro };
  }

  // Link chia sẻ có thể bị thu hồi bất cứ lúc nào.
  if (session.role === "viewer") {
    if (!session.token) return null;
    const link = await prisma.shareLink.findUnique({ where: { token: session.token } });
    if (!link || link.revokedAt) return null;
  }
  return session;
}

export async function startSession(session: Session): Promise<void> {
  const store = await cookies();

  // Cookie sắp trỏ sang chỗ khác. Dòng AuthSession mà nó đang trỏ tới sẽ
  // không còn đường nào với tới được: không ai đọc được nữa, endSession cũng
  // không chạm tới — mà refresh token nằm trong đó thì vẫn sống nguyên. Đó là
  // một chiếc chìa khoá còn dùng được bị bỏ quên trong ngăn kéo. Dọn ngay đây.
  //
  // Hay gặp nhất khi quay vòng SSO: đang đăng nhập mà đi lại /login/keycloak
  // thì Keycloak trả về ngay, và app mở thêm một phiên nữa. Luồng đặt lại mật
  // khẩu làm chuyện này xảy ra thường xuyên hơn hẳn, vì đặt xong người ta
  // thường đăng nhập lại luôn.
  //
  // Chỉ dọn ĐÚNG dòng của cookie này, không dọn mọi phiên cùng tên người dùng:
  // chủ nhà mở sổ trên máy tính ở nhà không có lý do gì phải đá cái điện thoại
  // đang dùng ngoài công trường ra ngoài.
  //
  // Chỉ dọn khi phiên MỚI cũng là phiên Keycloak. Nếu không có điều kiện này
  // thì một cú bấm vào link chia sẻ sẽ xoá phiên đăng nhập của chủ nhà: cookie
  // SameSite=Lax vẫn được gửi trong điều hướng cấp cao nhất, nên chỉ cần gửi
  // cho họ cái link là đá được họ ra ngoài và hạ họ xuống chỉ-xem. Phiên link
  // chia sẻ không có `sid`, nên nó chẳng bỏ lại refresh token nào — không có
  // gì để dọn, và cũng không có quyền dọn thứ của người khác.
  const truoc = deserialize(store.get(COOKIE)?.value);
  if (session.sid && truoc?.sid && truoc.sid !== session.sid) {
    await prisma.authSession.deleteMany({ where: { id: truoc.sid } });
  }

  store.set(COOKIE, serialize(session), {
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

export async function isReadOnly(): Promise<boolean> {
  return (await getSession())?.role !== "owner";
}

export function newShareToken(): string {
  return randomBytes(24).toString("base64url");
}
