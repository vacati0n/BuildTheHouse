import "server-only";
import { createHash, randomBytes } from "node:crypto";

/**
 * Đăng nhập qua Keycloak — OpenID Connect, luồng authorization code + PKCE.
 *
 * Mọi thứ ở đây chạy phía máy chủ. Trình duyệt không bao giờ thấy access token
 * hay refresh token: nó chỉ giữ một cookie trỏ tới dòng AuthSession trong
 * database. Token lọt ra JavaScript phía client là mất luôn, vì bất kỳ script
 * nào trên trang cũng đọc được.
 */

export interface KeycloakConfig {
  issuer: string;
  clientId: string;
}

export interface TokenSet {
  accessToken: string;
  refreshToken: string;
  idToken: string;
  /** Số giây access token còn sống, tính từ lúc Keycloak trả về. */
  expiresIn: number;
}

export interface TokenClaims {
  username: string;
  roles: string[];
}

/**
 * Keycloak chỉ bật khi cấu hình đủ. Thiếu thì app quay về đăng nhập bằng mật
 * khẩu như cũ — để vẫn mở được sổ chi lúc Docker chưa chạy, hoặc trên máy
 * không dựng backend.
 */
export function keycloakConfig(): KeycloakConfig | null {
  const issuer = process.env.KEYCLOAK_ISSUER?.replace(/\/$/, "");
  const clientId = process.env.KEYCLOAK_CLIENT_ID;
  if (!issuer || !clientId) return null;
  return { issuer, clientId };
}

export function oidcEnabled(): boolean {
  return keycloakConfig() !== null;
}

/** Địa chỉ app, để dựng redirect_uri. */
export function appUrl(): string {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

export function redirectUri(): string {
  return `${appUrl()}/api/auth/callback`;
}

// --- PKCE ---------------------------------------------------------------
// Client công khai không có bí mật, nên chỉ mã code thôi là chưa đủ: ai chặn
// được code có thể đem đi đổi token. PKCE buộc bên đổi token phải chứng minh
// mình cũng là bên đã bắt đầu đăng nhập.

export function newVerifier(): string {
  return randomBytes(32).toString("base64url");
}

export function challengeOf(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

export function newState(): string {
  return randomBytes(16).toString("base64url");
}

// --- Các endpoint của Keycloak ------------------------------------------
// Dựng thẳng theo quy ước đường dẫn của Keycloak thay vì gọi
// .well-known/openid-configuration: bớt một lượt mạng ở mỗi lần đăng nhập, và
// không có thêm một điểm hỏng lúc khởi động.

function endpoints(cfg: KeycloakConfig) {
  const base = `${cfg.issuer}/protocol/openid-connect`;
  return {
    authorize: `${base}/auth`,
    // Cùng một luồng authorization code, chỉ khác chỗ Keycloak mở ra trước:
    // form đăng ký thay vì form đăng nhập. Đăng ký xong Keycloak tự đưa người
    // dùng tiếp tục đúng luồng ấy và quay về redirect_uri như thường.
    register: `${base}/registrations`,
    token: `${base}/token`,
    logout: `${base}/logout`,
  };
}

function authorizeUrl(endpoint: string, args: { state: string; verifier: string }): string {
  const cfg = keycloakConfig();
  if (!cfg) throw new Error("Chưa cấu hình Keycloak");
  const url = new URL(endpoint);
  url.searchParams.set("client_id", cfg.clientId);
  url.searchParams.set("redirect_uri", redirectUri());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid profile email");
  url.searchParams.set("state", args.state);
  url.searchParams.set("code_challenge", challengeOf(args.verifier));
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

export function buildAuthUrl(args: { state: string; verifier: string }): string {
  const cfg = keycloakConfig();
  if (!cfg) throw new Error("Chưa cấu hình Keycloak");
  return authorizeUrl(endpoints(cfg).authorize, args);
}

/**
 * Trang tự đăng ký của Keycloak.
 *
 * Giống hệt `buildAuthUrl` trừ đường dẫn cuối. App không tự dựng form nhập mật
 * khẩu: chính sách mật khẩu, xác thực email và chống dò đều nằm ở realm, làm
 * lại một bản thứ hai ở đây chỉ tạo ra chỗ để sai.
 */
export function buildRegisterUrl(args: { state: string; verifier: string }): string {
  const cfg = keycloakConfig();
  if (!cfg) throw new Error("Chưa cấu hình Keycloak");
  return authorizeUrl(endpoints(cfg).register, args);
}

export function buildLogoutUrl(idToken: string): string {
  const cfg = keycloakConfig();
  if (!cfg) throw new Error("Chưa cấu hình Keycloak");
  const url = new URL(endpoints(cfg).logout);
  // id_token_hint cho Keycloak biết đang thoát phiên nào, nên nó thoát thẳng
  // thay vì hiện trang "bạn có chắc không".
  url.searchParams.set("id_token_hint", idToken);
  url.searchParams.set("post_logout_redirect_uri", `${appUrl()}/login`);
  return url.toString();
}

async function postToken(body: URLSearchParams): Promise<TokenSet> {
  const cfg = keycloakConfig();
  if (!cfg) throw new Error("Chưa cấu hình Keycloak");
  body.set("client_id", cfg.clientId);

  const res = await fetch(endpoints(cfg).token, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
  });

  if (!res.ok) {
    // Chi tiết vào nhật ký máy chủ, không ném ra trình duyệt: thông điệp lỗi
    // của Keycloak có thể nói rõ tài khoản có tồn tại hay không.
    const detail = await res.text().catch(() => "");
    console.error(`[oidc] đổi token hỏng ${res.status}: ${detail.slice(0, 400)}`);
    throw new Error("Không lấy được token từ Keycloak");
  }

  const json = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    id_token?: string;
    expires_in?: number;
  };
  if (!json.access_token || !json.refresh_token) {
    throw new Error("Keycloak trả về thiếu token");
  }
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    idToken: json.id_token ?? "",
    expiresIn: json.expires_in ?? 300,
  };
}

export async function exchangeCode(code: string, verifier: string): Promise<TokenSet> {
  return postToken(
    new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri(),
      code_verifier: verifier,
    }),
  );
}

export async function refreshTokens(refreshToken: string): Promise<TokenSet> {
  return postToken(
    new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken }),
  );
}

/**
 * Đọc tên người dùng và vai trò từ access token.
 *
 * KHÔNG kiểm chữ ký ở đây, và điều đó an toàn vì token này đến thẳng từ
 * Keycloak qua kênh máy-chủ-tới-máy-chủ vừa rồi, chứ không phải do trình duyệt
 * đưa lên. Backend .NET mới là nơi kiểm chữ ký, và nó kiểm thật — token bịa
 * hay token sửa chữ ký đều bị nó trả 401.
 */
export function readClaims(accessToken: string): TokenClaims {
  const [, body] = accessToken.split(".");
  if (!body) throw new Error("Access token không đúng dạng JWT");
  const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as {
    preferred_username?: string;
    realm_access?: { roles?: string[] };
  };
  return {
    username: payload.preferred_username ?? "?",
    roles: payload.realm_access?.roles ?? [],
  };
}
