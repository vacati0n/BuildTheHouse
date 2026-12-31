import "server-only";
import { randomBytes } from "node:crypto";
import { mapVaiTro, startSession } from "./auth";
import { prisma } from "./db";
import { lamMoi, readClaims, type TokenSet } from "./identity";

/** Làm mới sớm trước hạn 30 giây, để không có request nào chết vì token vừa hết. */
const REFRESH_SKEW_MS = 30_000;

/**
 * Mỗi phiên chỉ được làm mới một lần tại một thời điểm.
 *
 * Một trang có thể gọi backend nhiều lần song song (Promise.all). Nếu cả hai
 * cùng thấy token hết hạn, cả hai sẽ đem CÙNG một refresh token đi đổi.
 * Identity xoay vòng refresh token nên lần thứ hai bị từ chối (401) — và nó
 * còn huỷ cả chuỗi, vì một token bị đem đi đổi hai lần thì không ai biết
 * trong hai bên ai là kẻ trộm. Trước khi có khoá này, cú từ chối đó xoá luôn
 * cả phiên, đá người dùng ra ngoài. Lỗi chỉ xuất hiện khi token vừa hết hạn
 * đúng lúc có hai request, tức là chập chờn, tức là loại khó lần ra nhất.
 *
 * Đổi nhà cung cấp KHÔNG gỡ được khoá này. Keycloak bật xoay vòng bằng cấu
 * hình realm nên còn có đường tắt nó đi; Identity thì xoay vòng là chuyện đã
 * nướng sẵn vào `BoRefreshToken`, không có công tắc nào cả.
 *
 * Map này nằm trong bộ nhớ của một tiến trình. Chạy nhiều bản Next.js song
 * song thì phải khoá ở tầng database; xem backend/DECISIONS.md.
 */
const dangLamMoi = new Map<string, Promise<string | null>>();

export async function createAuthSession(tokens: TokenSet): Promise<{
  sid: string;
  username: string;
  subject: string;
  roles: string[];
}> {
  // Đây là chỗ DUY NHẤT đọc vai trò ra khỏi token, và đó là cố ý. Từ giây
  // này trở đi vai trò sống trong `AuthSession.roles`, và `getSessionState()`
  // đọc từ đó — xem ghi chú ở `lib/auth.ts`: vai trò phải tra lại mỗi
  // request, không được tin cookie, để thu hồi quyền có tác dụng ngay.
  const { username, subject, roles } = readClaims(tokens.accessToken);
  const sid = randomBytes(24).toString("base64url");
  await prisma.authSession.create({
    data: {
      id: sid,
      username,
      roles: roles.join(","),
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      // Identity không phát id_token — nó không phải OIDC provider đầy đủ, và
      // đăng xuất bên đó nhận refresh token chứ không nhận id_token_hint. Cột
      // vẫn còn vì đường Entra (lib/entra-session.ts) đang dùng thật.
      idToken: "",
      expiresAt: new Date(Date.now() + tokens.expiresIn * 1000),
    },
  });
  return { sid, username, subject, roles };
}

/**
 * Kết quả của một lần đổi token thành phiên đăng nhập.
 *
 * `vaitro` KHÔNG phải lỗi của người dùng: họ vừa đăng nhập đúng, Identity vừa
 * phát token thật. Họ chỉ chưa được cấp quyền vào sổ chi của nhà này. Trả về
 * kèm `ma` (khoá tài khoản bên Identity) để trang đăng nhập đưa cho họ chép
 * gửi chủ nhà — không có mã đó thì chủ nhà không có cách nào biết phải cấp
 * quyền cho ai, vì Identity không có endpoint liệt kê người dùng.
 */
export type KetQuaMoPhien = { ok: true } | { ok: false; lyDo: "vaitro"; ma: string };

/**
 * Cặp token vừa lấy được đổi thành một phiên đăng nhập.
 *
 * Dùng chung cho trang đăng nhập và trang đăng ký. Hai trang đó chỉ khác nhau
 * ở lời gọi Identity đầu tiên; từ lúc có token trở đi mọi bước phải giống hệt
 * — gồm cả bước DỌN PHIÊN khi tài khoản không có vai trò. Chép đôi đoạn này
 * rồi quên dọn ở một bên là để lại một dòng AuthSession mang refresh token
 * sống, của một người vừa bị từ chối cho vào.
 */
export async function moPhienTuToken(tokens: TokenSet): Promise<KetQuaMoPhien> {
  const { sid, username, subject, roles } = await createAuthSession(tokens);
  const role = mapVaiTro(roles);
  if (!role) {
    await prisma.authSession.deleteMany({ where: { id: sid } });
    console.warn(`[identity] ${username} không có vai trò owner/viewer, từ chối vào`);
    return { ok: false, lyDo: "vaitro", ma: subject };
  }

  await startSession({ role, sid, user: username });
  return { ok: true };
}

/**
 * Access token còn dùng được của một phiên, tự làm mới khi sắp hết hạn.
 *
 * Trả null nghĩa là phiên hỏng hẳn (refresh token bị thu hồi, hết hạn, hoặc
 * Identity không trả lời) — chỗ gọi phải bắt đăng nhập lại.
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

  const viec = doRefresh(sid, row.refreshToken);
  dangLamMoi.set(sid, viec);
  try {
    return await viec;
  } finally {
    dangLamMoi.delete(sid);
  }
}

async function doRefresh(sid: string, refreshToken: string): Promise<string | null> {
  try {
    const fresh = await lamMoi(refreshToken);
    await prisma.authSession.update({
      where: { id: sid },
      data: {
        accessToken: fresh.accessToken,
        // Identity xoay vòng refresh token, nên token cũ chết ngay khi dùng.
        // Không ghi đè cái mới là lần sau không làm mới được nữa.
        refreshToken: fresh.refreshToken,
        expiresAt: new Date(Date.now() + fresh.expiresIn * 1000),
        lastSeen: new Date(),
      },
    });
    return fresh.accessToken;
  } catch (err) {
    console.error("[identity] làm mới token hỏng, xoá phiên:", err);
    await prisma.authSession.deleteMany({ where: { id: sid } });
    return null;
  }
}

/**
 * Refresh token của một phiên, để đăng xuất báo được cho Identity.
 *
 * Phải lấy RA TRƯỚC khi `endSession()` chạy: hàm đó xoá dòng AuthSession, mà
 * refresh token nằm trong đó. Đảo thứ tự thì app quên token còn Identity vẫn
 * giữ chuỗi sống nguyên 14 ngày.
 */
export async function sessionRefreshToken(sid: string): Promise<string | null> {
  const row = await prisma.authSession.findUnique({
    where: { id: sid },
    select: { refreshToken: true },
  });
  return row?.refreshToken || null;
}
