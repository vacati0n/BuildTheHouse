import "server-only";
import { randomBytes } from "node:crypto";
import { prisma } from "./db";
import { readEntraClaims, refreshEntraTokens, type EntraTokenSet } from "./entra";

/**
 * BẢN MẪU — giữ phiên Entra ở phía máy chủ.
 *
 * KẾT QUẢ ĐÁNG CHÚ Ý: bảng `AuthSession` DÙNG LẠI ĐƯỢC NGUYÊN XI, không phải
 * thêm hay sửa một cột nào. Cả ba lý do khiến nó ra đời (token vượt 4KB cookie,
 * Next.js không cho ghi cookie từ Server Component, cần thu hồi phiên được
 * thật) đúng với Entra y như với Keycloak. Nghĩa là phần tốn công nhất của
 * đợt làm Keycloak — thiết kế chỗ cất token — không phải làm lại.
 *
 * Chỉ có ba chỗ khác, và cả ba đều nhỏ:
 *
 * 1. Vai trò đọc từ ID token (`roles`), không phải access token
 *    (`realm_access.roles`).
 * 2. Entra KHÔNG xoay vòng refresh token theo mặc định như realm `xaynha`
 *    đang đặt. Nên cái bẫy "hai request song song cùng đem một refresh token
 *    đi đổi rồi giết luôn phiên" có thể không xảy ra. Nhưng khoá chống đua ở
 *    đây vẫn giữ nguyên: dựa vào việc nhà cung cấp dễ tính là đánh cược vào
 *    một hành vi không được bảo đảm, và nếu Microsoft bật xoay vòng thì lỗi
 *    quay lại đúng dạng chập chờn cũ.
 * 3. Access token mặc định của Entra sống ~60–90 phút thay vì 5 phút của
 *    realm hiện tại. Biên làm mới 30 giây vẫn đủ.
 */

const REFRESH_SKEW_MS = 30_000;

/** Cùng lý do với `lib/oidc-session.ts`: một phiên chỉ được làm mới một lần. */
const dangLamMoi = new Map<string, Promise<string | null>>();

export async function createEntraSession(tokens: EntraTokenSet): Promise<{
  sid: string;
  username: string;
  roles: string[];
  subject: string;
}> {
  const { username, roles, subject } = readEntraClaims(tokens.idToken);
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
  return { sid, username, roles, subject };
}

/**
 * Access token còn dùng được của một phiên Entra, tự làm mới khi sắp hết hạn.
 *
 * Trả null nghĩa là phiên hỏng hẳn; chỗ gọi phải bắt đăng nhập lại.
 */
export async function validEntraAccessToken(sid: string): Promise<string | null> {
  const row = await prisma.authSession.findUnique({ where: { id: sid } });
  if (!row) return null;
  if (row.expiresAt.getTime() - Date.now() > REFRESH_SKEW_MS) return row.accessToken;

  // Không có refresh token thì không có gì để làm mới. Thường là do thiếu
  // scope `offline_access` lúc đăng nhập — đã cảnh báo ở lib/entra.ts.
  if (!row.refreshToken) {
    console.error("[entra] phiên không có refresh token, xoá. Kiểm tra scope offline_access.");
    await prisma.authSession.deleteMany({ where: { id: sid } });
    return null;
  }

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
    const fresh = await refreshEntraTokens(refreshToken);
    await prisma.authSession.update({
      where: { id: sid },
      data: {
        accessToken: fresh.accessToken,
        // Entra có thể trả lại chính refresh token cũ thay vì cái mới. Ghi đè
        // bằng chuỗi rỗng là tự giết phiên, nên chỉ ghi khi thật sự có cái mới.
        refreshToken: fresh.refreshToken || refreshToken,
        idToken: fresh.idToken || idTokenCu,
        expiresAt: new Date(Date.now() + fresh.expiresIn * 1000),
        lastSeen: new Date(),
      },
    });
    return fresh.accessToken;
  } catch (err) {
    console.error("[entra] làm mới token hỏng, xoá phiên:", err);
    await prisma.authSession.deleteMany({ where: { id: sid } });
    return null;
  }
}

export async function entraSessionIdToken(sid: string): Promise<string | null> {
  const row = await prisma.authSession.findUnique({
    where: { id: sid },
    select: { idToken: true },
  });
  return row?.idToken || null;
}
