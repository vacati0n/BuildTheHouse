import "server-only";
import { createHash, randomBytes } from "node:crypto";

/**
 * BẢN MẪU — đăng nhập bằng Microsoft Entra External ID (tên cũ: Azure AD B2C).
 *
 * File này cố tình là một BẢN SAO SONG SONG của `lib/oidc.ts`, không phải bản
 * thay thế. `lib/oidc.ts` đang gánh 11 bài kiểm thử đầu-cuối chạy trên Keycloak
 * thật; sửa nó để "dùng chung cho cả hai nhà cung cấp" là cách nhanh nhất để
 * làm hỏng thứ đang chạy được, đổi lấy một thứ chưa ai thử.
 *
 * Trùng lặp ở đây là có chủ ý và có hạn: nếu quyết định chuyển thật, hai file
 * mới gộp làm một; nếu quyết định ở lại Keycloak, xoá nguyên file này là xong,
 * không để lại dấu vết nào trong đường đăng nhập đang chạy.
 *
 * ---
 *
 * BỐN CHỖ KHÁC KEYCLOAK, đọc trước khi sửa gì:
 *
 * 1. VAI TRÒ NẰM TRONG ID TOKEN, KHÔNG PHẢI ACCESS TOKEN.
 *    Keycloak: `realm_access.roles` trong access token.
 *    Entra:    `roles` (mảng phẳng) trong ID token.
 *    Và access token mà Entra trả về cho scope `openid profile email` là token
 *    dành cho Microsoft Graph, không phải cho app này — đọc vai trò trong đó
 *    là đọc nhầm chỗ, có khi còn không giải mã được.
 *
 * 2. PHẢI XIN `offline_access` MỚI CÓ REFRESH TOKEN.
 *    Keycloak phát refresh token mặc định. Entra thì không. Quên scope này thì
 *    phiên chết sau khi access token hết hạn (mặc định ~60–90 phút), và triệu
 *    chứng là "tự nhiên bị đá ra sau một tiếng" — rất khó lần.
 *
 * 3. KHÔNG CÓ ENDPOINT ĐĂNG KÝ RIÊNG.
 *    Keycloak có `/protocol/openid-connect/registrations`. Entra External ID
 *    không có đường tương đương: nút "Tạo tài khoản" nằm sẵn trên trang do
 *    Microsoft dựng, trong user flow "Sign up and sign in". App chỉ đẩy người
 *    dùng tới đúng trang đăng nhập đó.
 *
 * 4. CLIENT CÔNG KHAI KHÔNG BÍ MẬT LÀ CHUYỆN PHẢI CHỌN ĐÚNG LOẠI ĐĂNG KÝ.
 *    Keycloak cho public client + PKCE, đổi mã từ máy chủ, không cần gì thêm.
 *    Entra có ba loại nền tảng và chúng cư xử khác nhau ở bước đổi mã:
 *      - "Web": Microsoft trông đợi có client secret (hoặc chứng chỉ).
 *      - "Single-page application": PKCE, không secret, NHƯNG endpoint token
 *        đòi header `Origin` — nghĩa là nó muốn được gọi từ trình duyệt. Gọi
 *        từ máy chủ Next.js sẽ bị từ chối.
 *      - "Mobile and desktop applications" (public client): PKCE, không secret,
 *        không đòi `Origin` — đây mới là loại hợp với kiểu đổi mã phía máy chủ
 *        mà app này đang làm.
 *    Mã dưới đây hỗ trợ CẢ HAI: có `ENTRA_CLIENT_SECRET` thì gửi kèm, không có
 *    thì đi thuần PKCE. Chưa dựng được tenant nên CHƯA XÁC MINH được nhánh
 *    không secret — xem DECISIONS-ENTRA.md mục "Bản mẫu chạy tới đâu".
 */

export interface EntraConfig {
  /**
   * Tên tenant ngoài, ví dụ `socongtrinh` trong `socongtrinh.ciamlogin.com`.
   *
   * RỖNG nghĩa là dùng **Entra ID thường** (workforce, tên cũ Azure AD), nơi
   * mọi tenant chung một tên miền `login.microsoftonline.com` và phân biệt
   * nhau bằng GUID trong đường dẫn. Chỉ **Entra External ID** mới cấp cho mỗi
   * tenant một tên miền riêng.
   */
  tenantName: string;
  /** GUID của tenant. Entra bắt có trong đường dẫn, khác Keycloak chỉ cần tên realm. */
  tenantId: string;
  clientId: string;
  /** Rỗng = đi đường public client + PKCE, không bí mật. */
  clientSecret: string;
}

export interface EntraTokenSet {
  accessToken: string;
  refreshToken: string;
  idToken: string;
  expiresIn: number;
}

export interface EntraClaims {
  /** `sub` của ID token — định danh ổn định, riêng cho từng app. Khoá chính nên dùng. */
  subject: string;
  /** `oid` — định danh người dùng trong phạm vi tenant. Dùng khi gọi Graph. */
  objectId: string;
  username: string;
  email: string;
  /** App roles. Entra để ở claim `roles`, mảng phẳng, KHÔNG phải `realm_access`. */
  roles: string[];
}

export function entraConfig(): EntraConfig | null {
  const tenantId = process.env.ENTRA_TENANT_ID;
  const clientId = process.env.ENTRA_CLIENT_ID;
  // tenantName KHÔNG bắt buộc: thiếu nó nghĩa là Entra ID thường. Bắt buộc nó
  // thì người dùng Entra ID thường phải bịa ra một giá trị vô nghĩa để app
  // chịu khởi động — và một giá trị bịa đặt trong cấu hình là thứ sẽ làm ai đó
  // mất nửa ngày vào một hôm nào đó.
  if (!tenantId || !clientId) return null;
  return {
    tenantName: process.env.ENTRA_TENANT_NAME ?? "",
    tenantId,
    clientId,
    clientSecret: process.env.ENTRA_CLIENT_SECRET ?? "",
  };
}

export function entraEnabled(): boolean {
  return entraConfig() !== null;
}

export function appUrl(): string {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/**
 * Đường quay về của bản mẫu.
 *
 * KHÁC đường của Keycloak (`/api/auth/callback`) là bắt buộc, không phải cho
 * đẹp: hai luồng dùng chung một callback thì callback phải đoán xem mã vừa
 * nhận là của ai, và nó sẽ đoán sai đúng lúc chạy song song để so sánh.
 */
export function entraRedirectUri(): string {
  return `${appUrl()}/api/auth/entra-callback`;
}

// --- PKCE ---------------------------------------------------------------
// Giống hệt Keycloak về mặt mật mã. Chép lại thay vì import từ lib/oidc.ts để
// file này tự đứng được — xoá nó đi không ai phải sửa gì.

export function newVerifier(): string {
  return randomBytes(32).toString("base64url");
}

export function challengeOf(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

export function newState(): string {
  return randomBytes(16).toString("base64url");
}

// --- Endpoint của Entra --------------------------------------------------
//
// HAI họ tenant, hai tên miền, và đây là chỗ nhầm thì mọi thứ phía sau hỏng
// theo một cách không nói ra nguyên nhân:
//
//   Entra External ID  https://<tenant>.ciamlogin.com/<tenantId>/...
//   Entra ID (workforce, tên cũ Azure AD)
//                      https://login.microsoftonline.com/<tenantId>/...
//
// Phân biệt bằng việc CÓ hay KHÔNG có `ENTRA_TENANT_NAME`, vì đó đúng là thứ
// khác nhau thật giữa hai bên: External ID cấp cho mỗi tenant một tên miền
// riêng, Entra ID thì mọi tenant chung một tên miền và phân biệt bằng GUID.
//
// Dựng thẳng theo quy ước thay vì gọi `.well-known/openid-configuration`, cùng
// lý do như bên Keycloak: bớt một lượt mạng mỗi lần đăng nhập, bớt một điểm
// hỏng. `scripts/entra-smoke.ts` có một lệnh đối chiếu các đường này với bản
// metadata thật, để chạy một lần lúc dựng tenant.

/** `true` nếu cấu hình đang trỏ vào Entra ID thường, không phải External ID. */
export function laEntraIdThuong(cfg: EntraConfig): boolean {
  return cfg.tenantName.trim() === "";
}

export function entraEndpoints(cfg: EntraConfig) {
  const base = laEntraIdThuong(cfg)
    ? `https://login.microsoftonline.com/${cfg.tenantId}`
    : `https://${cfg.tenantName}.ciamlogin.com/${cfg.tenantId}`;
  return {
    discovery: `${base}/v2.0/.well-known/openid-configuration`,
    authorize: `${base}/oauth2/v2.0/authorize`,
    token: `${base}/oauth2/v2.0/token`,
    logout: `${base}/oauth2/v2.0/logout`,
    issuer: `${base}/v2.0`,
  };
}

/**
 * Scope xin của Entra.
 *
 * `offline_access` là bắt buộc nếu muốn có refresh token — xem ghi chú 2 ở
 * đầu file. Ba scope kia giống Keycloak.
 */
export const ENTRA_SCOPES = "openid profile email offline_access";

export function buildEntraAuthUrl(args: { state: string; verifier: string }): string {
  const cfg = entraConfig();
  if (!cfg) throw new Error("Chưa cấu hình Entra External ID");
  const url = new URL(entraEndpoints(cfg).authorize);
  url.searchParams.set("client_id", cfg.clientId);
  url.searchParams.set("redirect_uri", entraRedirectUri());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", ENTRA_SCOPES);
  url.searchParams.set("state", args.state);
  url.searchParams.set("code_challenge", challengeOf(args.verifier));
  url.searchParams.set("code_challenge_method", "S256");
  // `response_mode=query` để mã về trong query string, đọc được từ Route
  // Handler. Mặc định của Entra cho một số loại đăng ký là `fragment`, mà
  // fragment thì KHÔNG bao giờ đi tới máy chủ — triệu chứng là callback nhận
  // được một URL rỗng không và không có lỗi nào để đọc.
  url.searchParams.set("response_mode", "query");
  return url.toString();
}

export function buildEntraLogoutUrl(idToken: string): string {
  const cfg = entraConfig();
  if (!cfg) throw new Error("Chưa cấu hình Entra External ID");
  const url = new URL(entraEndpoints(cfg).logout);
  url.searchParams.set("id_token_hint", idToken);
  url.searchParams.set("post_logout_redirect_uri", `${appUrl()}/login`);
  return url.toString();
}

async function postEntraToken(body: URLSearchParams): Promise<EntraTokenSet> {
  const cfg = entraConfig();
  if (!cfg) throw new Error("Chưa cấu hình Entra External ID");
  body.set("client_id", cfg.clientId);
  // Đăng ký kiểu "Web" thì Entra đòi secret; kiểu public client thì không.
  // Gửi thừa một `client_secret` rỗng sẽ bị từ chối, nên chỉ đặt khi có.
  if (cfg.clientSecret) body.set("client_secret", cfg.clientSecret);
  body.set("scope", ENTRA_SCOPES);

  const res = await fetch(entraEndpoints(cfg).token, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
  });

  if (!res.ok) {
    // Lỗi của Entra có `error_description` rất dài và rất hữu ích, nhưng nó
    // cũng nói rõ tài khoản có tồn tại hay không. Vào nhật ký máy chủ, không
    // ra trình duyệt — giống cách lib/oidc.ts đang làm.
    const detail = await res.text().catch(() => "");
    console.error(`[entra] đổi token hỏng ${res.status}: ${detail.slice(0, 600)}`);
    throw new Error("Không lấy được token từ Entra External ID");
  }

  const json = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    id_token?: string;
    expires_in?: number;
  };
  if (!json.id_token) {
    // Khác Keycloak: ở đây ID TOKEN mới là thứ không thể thiếu, vì vai trò nằm
    // trong đó. Thiếu access token thì app vẫn chạy được; thiếu id_token thì
    // không biết người này là ai và được làm gì.
    throw new Error("Entra trả về thiếu id_token — kiểm tra scope `openid`");
  }
  if (!json.refresh_token) {
    console.warn(
      "[entra] không có refresh_token: nhiều khả năng thiếu scope `offline_access`, " +
        "hoặc app registration chưa bật. Phiên sẽ chết khi access token hết hạn.",
    );
  }
  return {
    accessToken: json.access_token ?? "",
    refreshToken: json.refresh_token ?? "",
    idToken: json.id_token,
    expiresIn: json.expires_in ?? 3600,
  };
}

export async function exchangeEntraCode(
  code: string,
  verifier: string,
): Promise<EntraTokenSet> {
  return postEntraToken(
    new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: entraRedirectUri(),
      code_verifier: verifier,
    }),
  );
}

export async function refreshEntraTokens(refreshToken: string): Promise<EntraTokenSet> {
  return postEntraToken(
    new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken }),
  );
}

/**
 * Đọc thông tin người dùng và vai trò từ ID TOKEN.
 *
 * Không kiểm chữ ký, vì cùng lý do với `lib/oidc.ts`: token này vừa đến thẳng
 * từ Entra qua kênh máy-chủ-tới-máy-chủ, trình duyệt không chạm vào. Nhưng
 * ĐIỀU ĐÓ CHỈ ĐÚNG Ở ĐÂY. Nếu sau này có backend nhận token từ client — và
 * bản mobile chắc chắn sẽ như thế — thì bên đó PHẢI kiểm chữ ký bằng JWKS của
 * Entra và kiểm cả `iss`, `aud`, `exp`. Xem DECISIONS-ENTRA.md mục "Đăng nhập
 * trên điện thoại".
 */
export function readEntraClaims(idToken: string): EntraClaims {
  const [, body] = idToken.split(".");
  if (!body) throw new Error("ID token không đúng dạng JWT");
  const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as {
    sub?: string;
    oid?: string;
    preferred_username?: string;
    email?: string;
    name?: string;
    roles?: string[];
  };
  // Người đăng ký bằng email OTP có thể không có `preferred_username`; người
  // đăng nhập bằng Google thì `email` mới là thứ chắc chắn có. Lần theo thứ tự
  // dễ đọc nhất trước, rồi mới tới định danh máy.
  const username =
    payload.preferred_username || payload.email || payload.name || payload.sub || "?";
  return {
    subject: payload.sub ?? "",
    objectId: payload.oid ?? "",
    username,
    email: payload.email ?? "",
    roles: payload.roles ?? [],
  };
}
