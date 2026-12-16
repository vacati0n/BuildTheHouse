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

function serialize(session: Session): string {
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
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
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Session;
    return parsed.role === "owner" || parsed.role === "viewer" ? parsed : null;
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
      select: { id: true },
    });
    if (!row) return null;
    return session;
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
  const truoc = deserialize(store.get(COOKIE)?.value);
  if (truoc?.sid && truoc.sid !== session.sid) {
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
