import "server-only";

/**
 * Đăng nhập qua XayNha.Identity.Api — service .NET của chính dự án này.
 *
 * KHÁC HẲN Keycloak, và khác ở chỗ quyết định cả hình dạng trang đăng nhập:
 * Identity KHÔNG phải một OIDC provider đầy đủ. Không có `/authorize`, không
 * có authorization code, không có PKCE. Đăng nhập là một lời gọi POST JSON
 * kèm email và mật khẩu, trả token ngay trong thân. Nghĩa là app phải tự dựng
 * form nhập mật khẩu — không còn chỗ nào để chuyển hướng tới.
 *
 * Mọi thứ ở đây chạy phía máy chủ. Trình duyệt không bao giờ thấy access
 * token hay refresh token: nó chỉ giữ một cookie đã ký trỏ tới dòng
 * AuthSession trong database. Token lọt ra JavaScript phía client là mất
 * luôn, vì bất kỳ script nào trên trang cũng đọc được.
 */

export interface IdentityConfig {
  baseUrl: string;
}

export interface TokenSet {
  accessToken: string;
  refreshToken: string;
  /** Số giây access token còn sống, tính từ lúc Identity trả về. */
  expiresIn: number;
}

export interface TokenClaims {
  /** Tên hiển thị, cũng là danh tính dùng để tra `Account`. */
  username: string;
  /** Khoá người dùng bên Identity (GUID). Ổn định suốt đời tài khoản. */
  subject: string;
  roles: string[];
}

/**
 * Vì sao một lời gọi hỏng. Trang đăng nhập rẽ theo đúng cái này, nên nó phải
 * phân biệt được "mật khẩu sai" với "Identity không chạy" — hai thứ đó dẫn
 * tới hai hành động hoàn toàn khác nhau của người dùng, và nhập nhèm chúng là
 * bắt chủ nhà đi sửa đúng chỗ không hỏng.
 */
export type LyDoHong =
  | "sai-thong-tin"
  | "khoa-tai-khoan"
  | "qua-nhieu"
  | "khong-hop-le"
  | "het-phien"
  | "khong-ket-noi"
  | "khac";

export class IdentityError extends Error {
  constructor(
    message: string,
    readonly lyDo: LyDoHong,
    readonly status = 0,
    /**
     * Những câu Identity viết sẵn cho NGƯỜI DÙNG đọc ("Mật khẩu phải có ít
     * nhất một chữ hoa"). Chỉ hiện ở trang đăng ký. Trang đăng nhập không bao
     * giờ hiện, vì ở đó mọi lý do từ chối phải trông giống hệt nhau.
     */
    readonly chiTiet: string[] = [],
  ) {
    super(message);
    this.name = "IdentityError";
  }
}

/**
 * Identity chỉ bật khi có địa chỉ. Thiếu thì app quay về đăng nhập bằng
 * `OWNER_PASSWORD` như cũ — để vẫn mở được sổ chi lúc Docker chưa chạy, hoặc
 * trên máy không dựng backend.
 */
export function identityConfig(): IdentityConfig | null {
  const baseUrl = process.env.IDENTITY_URL?.replace(/\/$/, "");
  if (!baseUrl) return null;
  return { baseUrl };
}

export function identityEnabled(): boolean {
  return identityConfig() !== null;
}

/** Địa chỉ app. Giữ lại vì trang đăng nhập và các route còn dựng URL tuyệt đối. */
export function appUrl(): string {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/**
 * MỌI endpoint đều nằm dưới tiền tố `/identity`.
 *
 * Quên tiền tố không trả 404 mà trả **401** — chính sách mặc định của service
 * là chặn hết, và một đường không tồn tại cũng bị chặn trước khi tới bộ định
 * tuyến. Nên sai đường trông y hệt sai mật khẩu, và người đi tìm sẽ tìm nhầm
 * sang phía xác thực. Dựng đường ở đúng một chỗ, là hàm này.
 */
function duongDan(duoi: string): string {
  const cfg = identityConfig();
  if (!cfg) throw new IdentityError("Chưa cấu hình IDENTITY_URL", "khong-ket-noi");
  return `${cfg.baseUrl}/identity${duoi}`;
}

/** Đọc `errors` của ValidationProblem, hoặc `detail`/`title` của ProblemDetails. */
function doiLoi(than: unknown): string[] {
  if (typeof than !== "object" || than === null) return [];
  const p = than as { errors?: Record<string, unknown>; detail?: unknown; title?: unknown };
  if (p.errors && typeof p.errors === "object") {
    return Object.values(p.errors)
      .flatMap((v) => (Array.isArray(v) ? v : [v]))
      .filter((v): v is string => typeof v === "string");
  }
  const mot = typeof p.detail === "string" ? p.detail : p.title;
  return typeof mot === "string" ? [mot] : [];
}

async function postJson(duoi: string, than: unknown): Promise<Response> {
  const url = duongDan(duoi);
  try {
    return await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(than),
      cache: "no-store",
    });
  } catch (err) {
    // Không gọi tới được service. KHÁC HẲN "service trả lời là không" — đây
    // là lý do duy nhất mở cửa sau `OWNER_PASSWORD`, xem app/login/page.tsx.
    console.error(`[identity] không gọi được ${duoi}:`, err);
    throw new IdentityError("Không gọi được Identity", "khong-ket-noi");
  }
}

/** Mã HTTP đổi sang lý do, cho người gọi rẽ nhánh mà không phải đọc số. */
function lyDoTheoMa(status: number, duoi: string): LyDoHong {
  if (status === 401) return duoi === "/lam-moi" ? "het-phien" : "sai-thong-tin";
  if (status === 423) return "khoa-tai-khoan";
  // Identity chặn 10 lần gọi đăng nhập/đăng ký mỗi phút cho mỗi địa chỉ IP
  // (xem bộ giới hạn tần suất trong Program.cs của nó). Phải là một lý do
  // RIÊNG, không được gộp vào "khác": người dùng cần biết là chờ một phút
  // thì xong, chứ không phải mật khẩu của họ có vấn đề. Và tuyệt đối không
  // gộp vào "không kết nối" — 429 nghĩa là Identity ĐANG SỐNG và đang từ
  // chối, nên cửa sau OWNER_PASSWORD không được phép mở.
  if (status === 429) return "qua-nhieu";
  if (status === 400 || status === 422) return "khong-hop-le";
  // 5xx nghĩa là service đang hỏng, không phải người dùng gõ sai. Gộp vào
  // "không kết nối" để chủ nhà vẫn vào được bằng cửa sau khi Identity ốm.
  if (status >= 500) return "khong-ket-noi";
  return "khac";
}

async function doiLayToken(duoi: string, than: unknown): Promise<TokenSet> {
  const res = await postJson(duoi, than);

  if (!res.ok) {
    const json = await res.json().catch(() => null);
    const chiTiet = doiLoi(json);
    const lyDo = lyDoTheoMa(res.status, duoi);
    // Chi tiết vào nhật ký máy chủ. Chỗ gọi tự quyết hiện gì ra màn hình.
    console.error(`[identity] ${duoi} trả ${res.status}: ${chiTiet.join(" | ").slice(0, 300)}`);
    throw new IdentityError(`Identity trả ${res.status}`, lyDo, res.status, chiTiet);
  }

  const json = (await res.json().catch(() => null)) as {
    accessToken?: string;
    refreshToken?: string;
    expiresIn?: number;
  } | null;

  if (!json?.accessToken || !json.refreshToken) {
    throw new IdentityError("Identity trả về thiếu token", "khac", res.status);
  }

  return {
    accessToken: json.accessToken,
    refreshToken: json.refreshToken,
    expiresIn: json.expiresIn ?? 300,
  };
}

export async function dangNhap(email: string, matKhau: string): Promise<TokenSet> {
  return doiLayToken("/dang-nhap", { email, matKhau });
}

export async function dangKy(email: string, matKhau: string): Promise<TokenSet> {
  return doiLayToken("/dang-ky", { email, matKhau });
}

/**
 * Đổi refresh token lấy cặp mới.
 *
 * Identity XOAY VÒNG refresh token: đổi thành công một lần thì chính cái token
 * vừa dùng chết ngay, lần thứ hai trả 401 — và nó huỷ luôn cả chuỗi, vì khi
 * một token được đem đi đổi hai lần thì không ai biết trong hai bên ai là kẻ
 * trộm. Hệ quả nằm ở `lib/auth-session.ts`: hai lệnh gọi song song KHÔNG được
 * phép cùng đem một token đi đổi.
 */
export async function lamMoi(refreshToken: string): Promise<TokenSet> {
  return doiLayToken("/lam-moi", { refreshToken });
}

/**
 * Đóng chuỗi refresh token ở phía Identity.
 *
 * Xoá dòng AuthSession bên này là app quên token, nhưng bên Identity chuỗi
 * vẫn sống tới ngày hết hạn (14 ngày). Một bản sao refresh token lọt ra ngoài
 * trong khoảng đó vẫn đổi được token mới. Nên đăng xuất phải nói cho Identity
 * biết, không chỉ dọn phía mình.
 *
 * Không bao giờ ném: đăng xuất mà hỏng vì mạng thì vẫn phải đăng xuất được.
 */
export async function dangXuat(refreshToken: string): Promise<void> {
  try {
    await postJson("/dang-xuat", { refreshToken });
  } catch (err) {
    console.error("[identity] gọi đăng xuất hỏng, phiên phía app vẫn bị xoá:", err);
  }
}

/**
 * Vai trò trong token, luôn là một MẢNG CHUỖI.
 *
 * Đây là chốt im lặng nhất của cả đợt chuyển nhà cung cấp. Nếu `roles` tới
 * dưới dạng một chuỗi `"owners"` mà cứ để nguyên, thì `mapRealmRoles` gọi
 * `.includes("owner")` trên CHUỖI đó — và chuỗi cũng có `.includes` — nên
 * `"owners".includes("owner")` ra true. Người lẽ ra không được vào thành chủ
 * nhà, không một dòng lỗi nào. Chuẩn hoá về mảng ngay tại đây chặn đứng việc
 * đó: một chuỗi thành đúng một phần tử, so sánh lại là so khớp cả phần tử.
 */
function docVaiTro(tho: unknown): string[] {
  if (Array.isArray(tho)) return tho.filter((x): x is string => typeof x === "string");
  if (typeof tho === "string") return [tho];
  return [];
}

/**
 * Đọc tên hiển thị và vai trò từ access token.
 *
 * KHÔNG kiểm chữ ký ở đây, và điều đó an toàn vì token này đến thẳng từ
 * Identity qua kênh máy-chủ-tới-máy-chủ vừa rồi, chứ không phải do trình duyệt
 * đưa lên. Backend .NET mới là nơi kiểm chữ ký, và nó kiểm thật — token bịa
 * hay token sửa chữ ký đều bị nó trả 401.
 *
 * Vai trò nằm PHẲNG ở gốc payload (`roles: ["owner"]`), không gói trong
 * `realm_access` như Keycloak. Đọc nhầm chỗ thì mảng vai trò rỗng, người dùng
 * đăng nhập thành công rồi bị đá thẳng về trang đăng nhập mà không có một
 * thông báo lỗi nào.
 */
export function readClaims(accessToken: string): TokenClaims {
  const [, body] = accessToken.split(".");
  if (!body) throw new Error("Access token không đúng dạng JWT");
  const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as {
    preferred_username?: unknown;
    email?: unknown;
    sub?: unknown;
    roles?: unknown;
  };

  const sub = typeof payload.sub === "string" ? payload.sub : "";
  const ten =
    (typeof payload.preferred_username === "string" ? payload.preferred_username : "") ||
    (typeof payload.email === "string" ? payload.email : "") ||
    sub;

  return {
    username: ten || "?",
    subject: sub,
    roles: docVaiTro(payload.roles),
  };
}
