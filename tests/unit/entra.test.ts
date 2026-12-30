import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ENTRA_SCOPES,
  buildEntraAuthUrl,
  buildEntraLogoutUrl,
  challengeOf,
  entraConfig,
  entraEnabled,
  entraEndpoints,
  entraRedirectUri,
  newState,
  newVerifier,
  laEntraIdThuong,
  readEntraClaims,
} from "@/lib/entra";
import { mapEntraAppRoles, roleInProject } from "@/lib/entra-roles";

/**
 * BẢN MẪU Entra External ID — phần kiểm được mà không cần tenant.
 *
 * Bộ này cố tình soi đúng những chỗ KHÁC Keycloak, vì đó là nơi lỗi sẽ nằm:
 * claim vai trò đổi chỗ, scope thiếu `offline_access`, cookie và đường dẫn
 * trùng với luồng Keycloak đang chạy.
 *
 * Những thứ KHÔNG kiểm được ở đây và phải thử trên tenant thật: Entra có thật
 * sự phát `roles` trong ID token hay không, public client không bí mật có đổi
 * được mã hay không, và trang đăng ký có gửi thư xác thực hay không. Xem
 * DECISIONS-ENTRA.md, mục "Bản mẫu chạy tới đâu".
 */

const MOI_TRUONG = {
  ENTRA_TENANT_NAME: "socongtrinh",
  ENTRA_TENANT_ID: "11111111-2222-3333-4444-555555555555",
  ENTRA_CLIENT_ID: "99999999-8888-7777-6666-555555555555",
  APP_URL: "http://localhost:3200",
};

const cu: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const [k, v] of Object.entries(MOI_TRUONG)) {
    cu[k] = process.env[k];
    process.env[k] = v;
  }
  delete process.env.ENTRA_CLIENT_SECRET;
});

afterEach(() => {
  for (const [k, v] of Object.entries(cu)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

function fakeJwt(payload: Record<string, unknown>): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "RS256" })}.${b64(payload)}.chu-ky-gia`;
}

// --- vai trò: chặng 1, một nhà ---------------------------------------------

describe("ánh xạ app role của Entra sang vai trò app", () => {
  it("owner là chủ nhà", () => {
    expect(mapEntraAppRoles(["owner"])).toBe("owner");
  });

  it("viewer chỉ được xem", () => {
    expect(mapEntraAppRoles(["viewer"])).toBe("viewer");
  });

  it("owner thắng khi có cả hai", () => {
    expect(mapEntraAppRoles(["viewer", "owner"])).toBe("owner");
  });

  it("không có vai trò nào thì không vào được, dù tài khoản hợp lệ", () => {
    expect(mapEntraAppRoles([])).toBeNull();
  });

  it("vai trò lạ của app khác trong cùng tenant không mở cửa", () => {
    expect(mapEntraAppRoles(["Orders.Manager", "admin"])).toBeNull();
  });

  it("Entra phân biệt hoa thường — 'Owner' KHÔNG phải 'owner'", () => {
    // Đây không phải chuyện bắt bẻ. Giao diện tạo app role của Entra có ô
    // "Display name" (cho phép dấu cách, hay viết hoa) ngay cạnh ô "Value"
    // (thứ thật sự vào token). Đặt nhầm thì mọi người bị chặn ở cửa với
    // thông báo "không có vai trò", còn trên portal thì nhìn vẫn đúng.
    expect(mapEntraAppRoles(["Owner"])).toBeNull();
    expect(mapEntraAppRoles(["Viewer"])).toBeNull();
  });
});

// --- đọc claim: chỗ khác Keycloak nhiều nhất -------------------------------

describe("đọc claim từ ID token của Entra", () => {
  it("lấy vai trò ở claim `roles` phẳng, không phải `realm_access`", () => {
    const token = fakeJwt({
      sub: "sub-abc",
      oid: "oid-abc",
      preferred_username: "chunha@example.com",
      roles: ["owner"],
    });
    expect(readEntraClaims(token).roles).toEqual(["owner"]);
  });

  it("KHÔNG đọc nhầm `realm_access.roles` kiểu Keycloak", () => {
    // Nếu ai đó chép nhầm bộ đọc của Keycloak sang đây, bài này đỏ. Không có
    // nó thì lỗi chỉ lộ ra lúc chạy thật, dưới dạng "ai cũng bị chặn ở cửa".
    const token = fakeJwt({ sub: "s", realm_access: { roles: ["owner"] } });
    expect(readEntraClaims(token).roles).toEqual([]);
    expect(mapEntraAppRoles(readEntraClaims(token).roles)).toBeNull();
  });

  it("không có claim roles thì trả mảng rỗng, không nổ", () => {
    expect(readEntraClaims(fakeJwt({ sub: "s" })).roles).toEqual([]);
  });

  it("giữ `sub` làm định danh ổn định cho giai đoạn nhiều gia chủ", () => {
    const c = readEntraClaims(fakeJwt({ sub: "sub-abc", oid: "oid-xyz" }));
    expect(c.subject).toBe("sub-abc");
    expect(c.objectId).toBe("oid-xyz");
  });

  it("lần tên hiển thị theo thứ tự preferred_username → email → name", () => {
    expect(readEntraClaims(fakeJwt({ sub: "s", email: "a@b.vn" })).username).toBe("a@b.vn");
    expect(readEntraClaims(fakeJwt({ sub: "s", name: "Chú Ba" })).username).toBe("Chú Ba");
    // Đăng nhập bằng Google có thể chỉ có email — không được ra "?".
    expect(readEntraClaims(fakeJwt({ sub: "s" })).username).toBe("s");
  });

  it("token không đúng dạng JWT thì ném lỗi rõ ràng", () => {
    expect(() => readEntraClaims("khong-phai-jwt")).toThrow(/không đúng dạng/);
  });
});

// --- cấu hình và endpoint --------------------------------------------------

describe("cấu hình Entra", () => {
  it("thiếu bất kỳ biến bắt buộc nào thì coi như tắt", () => {
    delete process.env.ENTRA_TENANT_ID;
    expect(entraConfig()).toBeNull();
    expect(entraEnabled()).toBe(false);
  });

  it("không có ENTRA_CLIENT_SECRET vẫn bật được — đó là đường public client", () => {
    expect(entraEnabled()).toBe(true);
    expect(entraConfig()!.clientSecret).toBe("");
  });

  it("dựng endpoint theo đúng quy ước ciamlogin.com", () => {
    const ep = entraEndpoints(entraConfig()!);
    const base = `https://socongtrinh.ciamlogin.com/${MOI_TRUONG.ENTRA_TENANT_ID}`;
    expect(ep.authorize).toBe(`${base}/oauth2/v2.0/authorize`);
    expect(ep.token).toBe(`${base}/oauth2/v2.0/token`);
    expect(ep.logout).toBe(`${base}/oauth2/v2.0/logout`);
    expect(ep.issuer).toBe(`${base}/v2.0`);
    expect(ep.discovery).toBe(`${base}/v2.0/.well-known/openid-configuration`);
  });

  it("đường quay về KHÁC đường của Keycloak", () => {
    // Dùng chung callback thì nó phải đoán mã vừa nhận là của nhà cung cấp
    // nào, và sẽ đoán sai đúng lúc hai luồng chạy song song để so sánh.
    expect(entraRedirectUri()).toBe("http://localhost:3200/api/auth/entra-callback");
    expect(entraRedirectUri()).not.toContain("/api/auth/callback?");
    expect(entraRedirectUri().endsWith("/api/auth/callback")).toBe(false);
  });
});

// --- địa chỉ đăng nhập -----------------------------------------------------

describe("địa chỉ chuyển sang Entra", () => {
  it("xin đủ scope, trong đó offline_access là thứ Keycloak không cần xin", () => {
    const u = new URL(buildEntraAuthUrl({ state: "s", verifier: newVerifier() }));
    const scopes = u.searchParams.get("scope")!.split(" ");
    expect(scopes).toContain("openid");
    expect(scopes).toContain("offline_access");
    expect(ENTRA_SCOPES).toContain("offline_access");
  });

  it("dùng PKCE S256 và gửi CHALLENGE, không gửi verifier", () => {
    const verifier = newVerifier();
    const u = new URL(buildEntraAuthUrl({ state: "s", verifier }));
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("code_challenge")).toBe(
      createHash("sha256").update(verifier).digest("base64url"),
    );
    // Cái bẫy kinh điển: gửi nhầm verifier thì luồng vẫn chạy ngon tới tận
    // lúc đổi token, nhưng PKCE thành vô nghĩa.
    expect(u.toString()).not.toContain(verifier);
  });

  it("bắt response_mode=query, vì fragment không bao giờ tới máy chủ", () => {
    const u = new URL(buildEntraAuthUrl({ state: "s", verifier: newVerifier() }));
    expect(u.searchParams.get("response_mode")).toBe("query");
    expect(u.searchParams.get("response_type")).toBe("code");
  });

  it("challengeOf là SHA-256 base64url, không phải chính verifier", () => {
    const v = newVerifier();
    expect(challengeOf(v)).not.toBe(v);
    expect(challengeOf(v)).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("state mới mỗi lần gọi", () => {
    expect(newState()).not.toBe(newState());
  });
});

describe("địa chỉ đăng xuất", () => {
  it("kèm id_token_hint để Entra thoát thẳng, không hỏi chọn tài khoản", () => {
    const u = new URL(buildEntraLogoutUrl("id-token-gia"));
    expect(u.searchParams.get("id_token_hint")).toBe("id-token-gia");
    expect(u.searchParams.get("post_logout_redirect_uri")).toBe("http://localhost:3200/login");
  });
});

// --- chặng 2: vai trò theo từng dự án --------------------------------------

describe("vai trò theo từng dự án (giai đoạn nhiều gia chủ)", () => {
  const cua = [
    { projectId: "nha-anh-ba", role: "owner" as const },
    { projectId: "nha-chi-tu", role: "viewer" as const },
  ];

  it("đúng dự án thì ra đúng vai", () => {
    expect(roleInProject(cua, "nha-anh-ba")).toBe("owner");
    expect(roleInProject(cua, "nha-chi-tu")).toBe("viewer");
  });

  it("dự án không có phần thì trả null, không rơi về viewer", () => {
    // Mặc định "cho xem" ở đây nghĩa là ai đăng nhập cũng đọc được sổ chi của
    // người lạ. Đó đúng là lỗi chí mạng của một app bán cho nhiều nhà.
    expect(roleInProject(cua, "nha-nguoi-la")).toBeNull();
  });

  it("không có dự án nào thì không có vai nào", () => {
    expect(roleInProject([], "bat-ky")).toBeNull();
  });
});

describe("Hai họ tenant: Entra ID thường và External ID", () => {
  const CU = { ...process.env };
  afterEach(() => {
    process.env = { ...CU };
  });

  function dat(v: Record<string, string>) {
    process.env.ENTRA_TENANT_ID = "11111111-2222-3333-4444-555555555555";
    process.env.ENTRA_CLIENT_ID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    for (const [k, val] of Object.entries(v)) process.env[k] = val;
  }

  it("không có ENTRA_TENANT_NAME → Entra ID thường, dùng login.microsoftonline.com", () => {
    dat({});
    delete process.env.ENTRA_TENANT_NAME;
    const cfg = entraConfig();
    expect(cfg).not.toBeNull();
    expect(laEntraIdThuong(cfg!)).toBe(true);

    const ep = entraEndpoints(cfg!);
    expect(ep.authorize).toBe(
      "https://login.microsoftonline.com/11111111-2222-3333-4444-555555555555/oauth2/v2.0/authorize",
    );
    expect(ep.issuer).toBe(
      "https://login.microsoftonline.com/11111111-2222-3333-4444-555555555555/v2.0",
    );
    // Không được lẫn sang tên miền của họ kia.
    expect(ep.token).not.toContain("ciamlogin");
  });

  it("có ENTRA_TENANT_NAME → External ID, dùng <tên>.ciamlogin.com", () => {
    dat({ ENTRA_TENANT_NAME: "socongtrinh" });
    const cfg = entraConfig();
    expect(laEntraIdThuong(cfg!)).toBe(false);

    const ep = entraEndpoints(cfg!);
    expect(ep.authorize).toBe(
      "https://socongtrinh.ciamlogin.com/11111111-2222-3333-4444-555555555555/oauth2/v2.0/authorize",
    );
    expect(ep.token).not.toContain("login.microsoftonline.com");
  });

  it("ENTRA_TENANT_NAME rỗng hoặc toàn khoảng trắng cũng là Entra ID thường", () => {
    // Một dòng `ENTRA_TENANT_NAME=""` trong .env là cách người ta tắt một tuỳ
    // chọn. Nếu nó lại dựng ra `https://.ciamlogin.com/...` thì lỗi báo về sẽ
    // là lỗi DNS, chẳng nói gì về nguyên nhân thật.
    dat({ ENTRA_TENANT_NAME: "   " });
    expect(laEntraIdThuong(entraConfig()!)).toBe(true);
    expect(entraEndpoints(entraConfig()!).authorize).toContain("login.microsoftonline.com");
  });

  it("thiếu tenantId hoặc clientId thì vẫn tắt hẳn, dù có tenantName", () => {
    process.env.ENTRA_TENANT_NAME = "socongtrinh";
    delete process.env.ENTRA_TENANT_ID;
    delete process.env.ENTRA_CLIENT_ID;
    expect(entraConfig()).toBeNull();
  });
});
