import "server-only";
import { randomBytes } from "node:crypto";
import { prisma } from "./db";
import { readClaims, refreshTokens, type TokenSet } from "./oidc";

/** Làm mới sớm trước hạn 30 giây, để không có request nào chết vì token vừa hết. */
const REFRESH_SKEW_MS = 30_000;

/**
 * Mỗi phiên chỉ được làm mới một lần tại một thời điểm.
 *
 * Một trang có thể gọi backend nhiều lần song song (Promise.all). Nếu cả hai
 * cùng thấy token hết hạn, cả hai sẽ đem CÙNG một refresh token đi đổi. Realm
 * bật xoay vòng (revokeRefreshToken, maxReuse 0) nên lần thứ hai bị Keycloak
 * từ chối — và trước khi sửa, cú từ chối đó xoá luôn cả phiên, đá người dùng
 * ra ngoài. Lỗi này chỉ xuất hiện khi token vừa hết hạn đúng lúc có hai
 * request, tức là chập chờn, tức là loại khó lần ra nhất.
 *
 * Map này nằm trong bộ nhớ của một tiến trình. Chạy nhiều bản Next.js song
 * song thì phải khoá ở tầng database; xem backend/DECISIONS.md.
 */
const dangLamMoi = new Map<string, Promise<string | null>>();

export async function createAuthSession(tokens: TokenSet): Promise<{
  sid: string;
  username: string;
  roles: string[];
}> {
  const { username, roles } = readClaims(tokens.accessToken);
  const sid = randomBytes(24).toString("base64url");
  await prisma.authSession.create({
    data: {
      id: sid,
      username,
      roles: roles.join(","),
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      idToken: tokens.idToken,
      expiresAt: new Date(Date.now() + tokens.expiresIn * 1000),
    },
  });
  return { sid, username, roles };
}

/**
 * Access token còn dùng được của một phiên, tự làm mới khi sắp hết hạn.
 *
 * Trả null nghĩa là phiên hỏng hẳn (refresh token bị thu hồi, hết hạn, hoặc
 * Keycloak không trả lời) — chỗ gọi phải bắt đăng nhập lại.
 */
export async function validAccessToken(sid: string): Promise<string | null> {
  const row = await prisma.authSession.findUnique({ where: { id: sid } });
  if (!row) return null;

  if (row.expiresAt.getTime() - Date.now() > REFRESH_SKEW_MS) {
    return row.accessToken;
  }

  // Có người đang làm mới phiên này rồi thì chờ kết quả của họ, đừng đổi lần nữa.
  const dangCho = dangLamMoi.get(sid);
  if (dangCho) return dangCho;

  const viec = doRefresh(sid, row.refreshToken, row.idToken);
  dangLamMoi.set(sid, viec);
  try {
    return await viec;
  } finally {
    dangLamMoi.delete(sid);
  }
}

async function doRefresh(
  sid: string,
  refreshToken: string,
  idTokenCu: string,
): Promise<string | null> {
  try {
    const fresh = await refreshTokens(refreshToken);
    await prisma.authSession.update({
      where: { id: sid },
      data: {
        accessToken: fresh.accessToken,
        // Realm bật xoay vòng refresh token (revokeRefreshToken, maxReuse 0),
        // nên token cũ chết ngay khi dùng. Không ghi đè cái mới là lần sau
        // không làm mới được nữa.
        refreshToken: fresh.refreshToken,
        idToken: fresh.idToken || idTokenCu,
        expiresAt: new Date(Date.now() + fresh.expiresIn * 1000),
        lastSeen: new Date(),
      },
    });
    return fresh.accessToken;
  } catch (err) {
    console.error("[oidc] làm mới token hỏng, xoá phiên:", err);
    await prisma.authSession.deleteMany({ where: { id: sid } });
    return null;
  }
}

export async function sessionIdToken(sid: string): Promise<string | null> {
  const row = await prisma.authSession.findUnique({
    where: { id: sid },
    select: { idToken: true },
  });
  return row?.idToken || null;
}
