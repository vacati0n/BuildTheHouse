import "server-only";
import { createPublicKey, createVerify, type KeyObject } from "node:crypto";
import { mapRealmRoles, type Role } from "./auth";
import { keycloakConfig } from "./oidc";

/**
 * Nhận access token do **điện thoại** gửi lên, và kiểm chữ ký thật.
 *
 * DECISIONS.md có một mục tên "Không kiểm chữ ký token ở phía web", và lý do
 * ở đó vẫn đúng nguyên: token của bản web đến thẳng từ Keycloak qua kênh
 * máy-chủ-tới-máy-chủ trong `exchangeCode()`, trình duyệt không bao giờ chạm
 * vào. Cái gì mình tự đi lấy thì không cần hỏi lại xem có phải của mình không.
 *
 * Ở đây thì ngược hẳn. App điện thoại tự nói chuyện với Keycloak, giữ token
 * trong Keychain/Keystore của máy, rồi gửi lên qua header `Authorization`.
 * Thứ đi vào từ ngoài mạng, do một chương trình mình không kiểm soát gửi tới.
 * Bỏ kiểm chữ ký ở đây nghĩa là ai cũng tự bịa được một JWT có
 * `realm_access.roles = ["owner"]` và ghi đè sổ chi — tức là không còn đăng
 * nhập nữa. Nên đường này **bắt buộc** kiểm, dù đường kia không.
 *
 * Backend .NET cũng kiểm chữ ký, nhưng nó không thay được chỗ này: các route
 * `/api/mobile/*` đọc SQLite của chính app Next.js, không đi qua backend.
 */

export interface MobileCaller {
  username: string;
  role: Role;
}

/** Một khoá công khai của realm, đã chuyển sang dạng Node dùng được. */
interface CachedKey {
  key: KeyObject;
  alg: string;
}

// Keycloak xoay khoá ký, nhưng hiếm — vài tháng một lần, hoặc khi quản trị
// viên bấm tay. Tải JWKS ở mỗi request là thêm một lượt mạng vào mọi màn hình
// của điện thoại, và thêm một chỗ để hỏng khi Keycloak bận. Nên cache, và
// tải lại khi gặp `kid` lạ — đó đúng là dấu hiệu khoá vừa xoay.
let cache = new Map<string, CachedKey>();
let cacheAt = 0;
/** Chặn bão: nhiều request cùng gặp kid lạ thì chỉ một lượt tải JWKS. */
let dangTai: Promise<Map<string, CachedKey>> | null = null;
const CACHE_TOI_DA_MS = 60 * 60 * 1000;

interface Jwk {
  kid?: string;
  kty?: string;
  alg?: string;
  use?: string;
  [k: string]: unknown;
}

async function taiJwks(): Promise<Map<string, CachedKey>> {
  const cfg = keycloakConfig();
  if (!cfg) throw new Error("Chưa cấu hình Keycloak");

  const res = await fetch(`${cfg.issuer}/protocol/openid-connect/certs`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Không tải được JWKS từ Keycloak (${res.status})`);
  const json = (await res.json()) as { keys?: Jwk[] };

  const map = new Map<string, CachedKey>();
  for (const jwk of json.keys ?? []) {
    // Realm phát cả khoá mã hoá (`enc`) lẫn khoá ký (`sig`). Chỉ khoá ký mới
    // dùng để xác minh; lẫn khoá kia vào là xác minh luôn trượt.
    if (jwk.kty !== "RSA" || (jwk.use && jwk.use !== "sig")) continue;
    if (!jwk.kid) continue;
    try {
      map.set(jwk.kid, {
        key: createPublicKey({ key: jwk as never, format: "jwk" }),
        alg: typeof jwk.alg === "string" ? jwk.alg : "RS256",
      });
    } catch {
      // Khoá lạ dạng không đọc được thì bỏ qua, đừng làm hỏng cả JWKS.
    }
  }
  return map;
}

async function layKhoa(kid: string): Promise<CachedKey | null> {
  const quaHan = Date.now() - cacheAt > CACHE_TOI_DA_MS;
  if (!quaHan && cache.has(kid)) return cache.get(kid)!;

  if (!dangTai) {
    dangTai = taiJwks().finally(() => {
      dangTai = null;
    });
  }
  try {
    cache = await dangTai;
    cacheAt = Date.now();
  } catch (err) {
    console.error("[mobile-auth] tải JWKS hỏng:", err);
    // Còn cache cũ thì vẫn dùng: Keycloak chập chờn một phút không có lý do
    // gì phải đá cả cái điện thoại ngoài công trường ra ngoài.
    return cache.get(kid) ?? null;
  }
  return cache.get(kid) ?? null;
}

/** Chỉ cho RS256/384/512. Đặc biệt KHÔNG cho `none` — bẫy kinh điển của JWT. */
const ALG_SANG_HASH: Record<string, string> = {
  RS256: "RSA-SHA256",
  RS384: "RSA-SHA384",
  RS512: "RSA-SHA512",
};

interface Payload {
  iss?: string;
  exp?: number;
  nbf?: number;
  azp?: string;
  aud?: string | string[];
  typ?: string;
  preferred_username?: string;
  realm_access?: { roles?: string[] };
}

/**
 * Kiểm một access token rồi trả về người gọi, hoặc `null` nếu không hợp lệ.
 *
 * Không bao giờ nói ra *vì sao* trượt cho phía gọi: "chữ ký sai" và "hết hạn"
 * là hai câu trả lời khác nhau, và chênh lệch đó đủ để người dò đoán ra mình
 * đang cầm token thật hay token bịa. Chi tiết chỉ vào nhật ký máy chủ.
 */
export async function verifyAccessToken(token: string): Promise<MobileCaller | null> {
  const cfg = keycloakConfig();
  if (!cfg) return null;

  const phan = token.split(".");
  if (phan.length !== 3) return null;
  const rawHeader = phan[0] ?? "";
  const rawPayload = phan[1] ?? "";
  const rawSig = phan[2] ?? "";
  if (!rawHeader || !rawPayload || !rawSig) return null;

  let header: { alg?: string; kid?: string };
  let payload: Payload;
  try {
    header = JSON.parse(Buffer.from(rawHeader, "base64url").toString("utf8"));
    payload = JSON.parse(Buffer.from(rawPayload, "base64url").toString("utf8"));
  } catch {
    return null;
  }

  const hash = header.alg ? ALG_SANG_HASH[header.alg] : undefined;
  if (!hash || !header.kid) {
    console.warn(`[mobile-auth] từ chối thuật toán ${header.alg ?? "?"}`);
    return null;
  }

  const khoa = await layKhoa(header.kid);
  if (!khoa) return null;
  // Thuật toán phải khớp cả khoá: cầm token ghi alg=RS256 đi xác minh bằng
  // khoá realm khai là RS512 thì có chỗ để lách.
  if (khoa.alg !== header.alg) return null;

  const ok = createVerify(hash)
    .update(`${rawHeader}.${rawPayload}`)
    .verify(khoa.key, Buffer.from(rawSig, "base64url"));
  if (!ok) {
    console.warn("[mobile-auth] chữ ký token không khớp khoá của realm");
    return null;
  }

  // --- Chữ ký đúng rồi mới xét nội dung ----------------------------------
  const gio = Math.floor(Date.now() / 1000);
  // Lệch đồng hồ giữa máy chủ và container Keycloak vài giây là chuyện thường,
  // nhất là sau khi máy ngủ dậy. 30 giây đủ rộng mà vẫn không kéo dài token.
  const LECH = 30;
  if (typeof payload.exp !== "number" || payload.exp + LECH < gio) return null;
  if (typeof payload.nbf === "number" && payload.nbf - LECH > gio) return null;

  // Issuer phải khớp đúng realm này. Keycloak có thể có nhiều realm, và token
  // của realm khác cũng ký hợp lệ — chỉ là không phải của sổ chi nhà này.
  if (payload.iss !== cfg.issuer) {
    console.warn(`[mobile-auth] issuer lạ: ${payload.iss}`);
    return null;
  }

  // Token phải được phát CHO client này. Realm còn cấp token cho ba service
  // .NET phía sau; một token của `planning-worker` ký đúng y như token của
  // chủ nhà, nhưng nó không phải người và không được mở sổ chi.
  const aud = Array.isArray(payload.aud) ? payload.aud : payload.aud ? [payload.aud] : [];
  if (payload.azp !== cfg.clientId && !aud.includes(cfg.clientId)) {
    console.warn(`[mobile-auth] token không dành cho ${cfg.clientId} (azp=${payload.azp})`);
    return null;
  }

  // `typ: "Refresh"` cũng ký bằng cùng khoá realm. Nhận nhầm refresh token
  // làm access token nghĩa là cấp quyền dài hơn hẳn mức đáng cấp.
  if (payload.typ && payload.typ !== "Bearer") return null;

  const role = mapRealmRoles(payload.realm_access?.roles ?? []);
  // Giống hệt quy tắc của bản web: tài khoản có thật trong realm mà không có
  // `owner`/`viewer` thì vẫn không vào được sổ chi của nhà này.
  if (!role) return null;

  return { username: payload.preferred_username ?? "?", role };
}

/** Đọc `Authorization: Bearer <token>` rồi kiểm. */
export async function callerFromRequest(req: Request): Promise<MobileCaller | null> {
  const raw = req.headers.get("authorization") ?? req.headers.get("Authorization");
  if (!raw) return null;
  const phan = raw.split(" ");
  const kieu = phan[0] ?? "";
  const token = phan[1] ?? "";
  if (!token || kieu.toLowerCase() !== "bearer") return null;
  return verifyAccessToken(token.trim());
}

/** Chỉ dùng trong test: quên hết khoá đã nhớ. */
export function _resetJwksCache(): void {
  cache = new Map();
  cacheAt = 0;
  dangTai = null;
}
