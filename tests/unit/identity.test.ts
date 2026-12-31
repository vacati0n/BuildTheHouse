import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mapVaiTro } from "@/lib/auth";
import {
  IdentityError,
  dangKy,
  dangNhap,
  dangXuat,
  identityConfig,
  identityEnabled,
  lamMoi,
  readClaims,
} from "@/lib/identity";

/**
 * Đăng nhập qua XayNha.Identity.Api.
 *
 * Phần đáng kiểm nhất ở đây không phải "đăng nhập được", mà là những chỗ sai
 * ÂM THẦM — và đợt chuyển từ Keycloak sang Identity đẻ ra đúng ba cái:
 *
 *  1. Vai trò đổi chỗ. Keycloak gói trong `realm_access.roles`; Identity để
 *     phẳng ở gốc. Đọc nhầm chỗ thì mảng vai trò rỗng, người dùng đăng nhập
 *     thành công rồi bị đá về trang đăng nhập, không một dòng lỗi nào.
 *  2. Vai trò không phải mảng. Một CHUỖI cũng có `.includes`, nên
 *     `"owners".includes("owner")` ra true và người lạ thành chủ nhà.
 *  3. Đường dẫn thiếu tiền tố `/identity` trả 401 chứ không phải 404 — sai
 *     đường trông y hệt sai mật khẩu.
 */

function fakeJwt(payload: Record<string, unknown>): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "RS256" })}.${b64(payload)}.chu-ky-gia`;
}

/** Token thật mà Identity phát ra, rút gọn còn những claim app đọc tới. */
function tokenIdentity(roles: unknown = ["owner"]): string {
  return fakeJwt({
    iss: "http://localhost:8003",
    aud: ["identity-api", "expenses-api", "planning-api"],
    sub: "fcb63c49-d6f2-415c-8e4f-c5125e9dec5e",
    preferred_username: "chunha@xaynha.local",
    email: "chunha@xaynha.local",
    roles,
  });
}

describe("ánh xạ vai trò trong token sang vai trò app", () => {
  it("owner là chủ nhà", () => {
    expect(mapVaiTro(["owner"])).toBe("owner");
  });

  it("viewer chỉ được xem", () => {
    expect(mapVaiTro(["viewer"])).toBe("viewer");
  });

  it("owner thắng khi có cả hai", () => {
    expect(mapVaiTro(["viewer", "owner"])).toBe("owner");
  });

  it("KHÔNG có vai trò nào của app thì bị từ chối, không mặc định cho xem", () => {
    // Đây là chỗ dễ sai nhất, và với Identity nó còn dễ sai hơn Keycloak:
    // AI CŨNG tự đăng ký được, và người đăng ký xong KHÔNG có vai trò nào
    // (chỉ tài khoản đầu tiên của hệ thống tự thành chủ nhà). Mặc định cho
    // xem ở đây nghĩa là ai đăng ký cũng đọc được sổ chi của nhà này.
    expect(mapVaiTro([])).toBeNull();
    expect(mapVaiTro(["service-planning"])).toBeNull();
  });

  it("không nhầm vai trò gần giống tên", () => {
    expect(mapVaiTro(["owners"])).toBeNull();
    expect(mapVaiTro(["Owner"])).toBeNull();
    expect(mapVaiTro(["viewer-readonly"])).toBeNull();
  });
});

describe("đọc claim từ access token", () => {
  it("lấy đúng tên, mã tài khoản và vai trò PHẲNG ở gốc", () => {
    expect(readClaims(tokenIdentity(["owner", "service-planning"]))).toEqual({
      username: "chunha@xaynha.local",
      subject: "fcb63c49-d6f2-415c-8e4f-c5125e9dec5e",
      roles: ["owner", "service-planning"],
    });
  });

  it("token kiểu Keycloak (realm_access) KHÔNG còn được coi là có vai trò", () => {
    // Cái bẫy số 1, viết thẳng ra thành một bài. Nếu một ngày ai đó chép lại
    // `payload.realm_access?.roles` vào đây thì bài này vẫn xanh — nhưng bài
    // ngay dưới sẽ đỏ, nên cặp đôi mới là chốt.
    const kc = fakeJwt({
      sub: "x",
      preferred_username: "chunha",
      realm_access: { roles: ["owner"] },
    });
    expect(readClaims(kc).roles).toEqual([]);
    expect(mapVaiTro(readClaims(kc).roles)).toBeNull();
  });

  it("token Identity thật thì ra đúng chủ nhà", () => {
    expect(mapVaiTro(readClaims(tokenIdentity()).roles)).toBe("owner");
  });

  it("roles là CHUỖI chứ không phải mảng thì không lọt thành vai trò gần giống", () => {
    // Cái bẫy số 2. Không chuẩn hoá về mảng thì `mapVaiTro` nhận một chuỗi,
    // `"owners".includes("owner")` ra true, và người này thành chủ nhà.
    expect(readClaims(tokenIdentity("owners")).roles).toEqual(["owners"]);
    expect(mapVaiTro(readClaims(tokenIdentity("owners")).roles)).toBeNull();

    // Chuỗi đúng tên thì vẫn phải nhận — chuẩn hoá chứ không phải từ chối.
    expect(mapVaiTro(readClaims(tokenIdentity("owner")).roles)).toBe("owner");
  });

  it("roles thiếu hẳn thì ra mảng rỗng, không nổ", () => {
    const t = fakeJwt({ sub: "ai-do", preferred_username: "ai-do" });
    expect(readClaims(t).roles).toEqual([]);
  });

  it("thiếu preferred_username thì lùi về email, rồi tới sub", () => {
    expect(readClaims(fakeJwt({ sub: "s-1", email: "a@b.c" })).username).toBe("a@b.c");
    expect(readClaims(fakeJwt({ sub: "s-1" })).username).toBe("s-1");
  });

  it("chuỗi không phải JWT thì ném lỗi chứ không trả bừa", () => {
    expect(() => readClaims("khong-phai-jwt")).toThrow();
    expect(() => readClaims("")).toThrow();
  });
});

describe("bật/tắt theo cấu hình", () => {
  beforeEach(() => {
    delete process.env.IDENTITY_URL;
  });

  it("thiếu cấu hình thì tắt, để app vẫn đăng nhập bằng OWNER_PASSWORD được", () => {
    expect(identityEnabled()).toBe(false);
    expect(identityConfig()).toBeNull();
  });

  it("có địa chỉ thì bật", () => {
    process.env.IDENTITY_URL = "http://localhost:8003";
    expect(identityEnabled()).toBe(true);
  });

  it("bỏ dấu / thừa ở cuối", () => {
    process.env.IDENTITY_URL = "http://localhost:8003/";
    expect(identityConfig()?.baseUrl).toBe("http://localhost:8003");
  });
});

// --- gọi sang Identity -------------------------------------------------------

interface LanGoi {
  url: string;
  init: RequestInit;
}

function bayFetch(dap: (lan: LanGoi) => Response | Promise<Response>): LanGoi[] {
  const nhatKy: LanGoi[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const lan = { url: String(url), init };
    nhatKy.push(lan);
    return dap(lan);
  });
  return nhatKy;
}

function traLoi(status: number, than: unknown): Response {
  return new Response(JSON.stringify(than), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const CAP_TOKEN = {
  accessToken: "access-moi",
  tokenType: "Bearer",
  expiresIn: 900,
  refreshToken: "refresh-moi",
  refreshTokenHetHanLuc: "2027-01-14T00:00:00+00:00",
};

describe("đường dẫn và thân request", () => {
  beforeEach(() => {
    process.env.IDENTITY_URL = "http://localhost:8003";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("mọi endpoint đều nằm dưới tiền tố /identity", async () => {
    // Cái bẫy số 3. Quên tiền tố thì Identity trả 401 chứ không phải 404, nên
    // triệu chứng là "sai mật khẩu" và người ta đi sửa phía xác thực.
    const nhatKy = bayFetch(() => traLoi(200, CAP_TOKEN));

    await dangNhap("a@b.c", "mat-khau");
    await dangKy("a@b.c", "mat-khau");
    await lamMoi("refresh-cu");
    await dangXuat("refresh-cu");

    expect(nhatKy.map((l) => l.url)).toEqual([
      "http://localhost:8003/identity/dang-nhap",
      "http://localhost:8003/identity/dang-ky",
      "http://localhost:8003/identity/lam-moi",
      "http://localhost:8003/identity/dang-xuat",
    ]);
  });

  it("gửi JSON, không phải form-urlencoded như Keycloak", async () => {
    const nhatKy = bayFetch(() => traLoi(200, CAP_TOKEN));
    await dangNhap("a@b.c", "mat-khau");

    const [lan] = nhatKy;
    expect((lan!.init.headers as Record<string, string>)["Content-Type"]).toBe(
      "application/json",
    );
    expect(JSON.parse(String(lan!.init.body))).toEqual({ email: "a@b.c", matKhau: "mat-khau" });
  });

  it("làm mới gửi {refreshToken}, không gửi grant_type", async () => {
    const nhatKy = bayFetch(() => traLoi(200, CAP_TOKEN));
    await lamMoi("refresh-cu");

    const than = String(nhatKy[0]!.init.body);
    expect(JSON.parse(than)).toEqual({ refreshToken: "refresh-cu" });
    expect(than).not.toContain("grant_type");
  });

  it("đọc đúng cặp token trong thân trả về", async () => {
    bayFetch(() => traLoi(200, CAP_TOKEN));
    await expect(dangNhap("a@b.c", "mk")).resolves.toEqual({
      accessToken: "access-moi",
      refreshToken: "refresh-moi",
      expiresIn: 900,
    });
  });

  it("thiếu token trong thân 200 thì ném, không trả phiên rỗng", async () => {
    bayFetch(() => traLoi(200, { accessToken: "chi-co-mot-nua" }));
    await expect(dangNhap("a@b.c", "mk")).rejects.toThrow(IdentityError);
  });
});

describe("lý do từ chối", () => {
  beforeEach(() => {
    process.env.IDENTITY_URL = "http://localhost:8003";
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function lyDoCua(goi: () => Promise<unknown>): Promise<string> {
    try {
      await goi();
    } catch (err) {
      return err instanceof IdentityError ? err.lyDo : "khong-phai-IdentityError";
    }
    return "khong-nem";
  }

  it("401 ở đăng nhập là sai thông tin", async () => {
    bayFetch(() => traLoi(401, { title: "Email hoặc mật khẩu không đúng" }));
    expect(await lyDoCua(() => dangNhap("a@b.c", "mk"))).toBe("sai-thong-tin");
  });

  it("401 ở làm mới là hết phiên — KHÁC sai mật khẩu", async () => {
    // Hai cái này dẫn tới hai màn hình khác nhau: một cái bảo gõ lại mật
    // khẩu, một cái bảo đăng nhập lại từ đầu. Gộp làm một là bắt người dùng
    // thử cái không hỏng.
    bayFetch(() => traLoi(401, { title: "Phiên đăng nhập không còn hiệu lực" }));
    expect(await lyDoCua(() => lamMoi("refresh-cu-da-dung-roi"))).toBe("het-phien");
  });

  it("423 là tài khoản bị khoá", async () => {
    bayFetch(() => traLoi(423, { title: "Tài khoản đang bị tạm khoá" }));
    expect(await lyDoCua(() => dangNhap("a@b.c", "mk"))).toBe("khoa-tai-khoan");
  });

  it("429 là quá nhiều lần — KHÔNG phải 'không kết nối', nên cửa sau vẫn đóng", async () => {
    // Identity chặn 10 lần gọi đăng nhập mỗi phút cho mỗi IP. Gộp 429 vào
    // "không kết nối" thì ai dò mật khẩu chỉ việc bắn đủ nhanh để tự làm
    // Identity im lặng, rồi gõ tiếp vào cửa sau `OWNER_PASSWORD` — tức là
    // biến chính cơ chế chống dò thành đường mở cửa.
    bayFetch(() => traLoi(429, {}));
    expect(await lyDoCua(() => dangNhap("a@b.c", "mk"))).toBe("qua-nhieu");
  });

  it("400 là không hợp lệ, và giữ nguyên câu Identity viết cho người dùng", async () => {
    bayFetch(() =>
      traLoi(400, { errors: { identity: ["Mật khẩu phải dài ít nhất 12 ký tự."] } }),
    );
    try {
      await dangKy("a@b.c", "abc");
      expect.unreachable("phải ném");
    } catch (err) {
      expect(err).toBeInstanceOf(IdentityError);
      expect((err as IdentityError).lyDo).toBe("khong-hop-le");
      expect((err as IdentityError).chiTiet).toEqual(["Mật khẩu phải dài ít nhất 12 ký tự."]);
    }
  });

  it("5xx tính là KHÔNG KẾT NỐI, vì đó là service hỏng chứ không phải người gõ sai", async () => {
    // Và vì chính lý do đó mới mở được cửa sau OWNER_PASSWORD. Xếp 500 vào
    // "sai mật khẩu" nghĩa là Identity ốm thì chủ nhà mất luôn đường vào sổ.
    bayFetch(() => traLoi(503, {}));
    expect(await lyDoCua(() => dangNhap("a@b.c", "mk"))).toBe("khong-ket-noi");
  });

  it("fetch nổ (service không chạy) cũng là không kết nối", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed");
    });
    expect(await lyDoCua(() => dangNhap("a@b.c", "mk"))).toBe("khong-ket-noi");
  });

  it("chưa cấu hình IDENTITY_URL thì ném chứ không gọi bừa vào đâu", async () => {
    delete process.env.IDENTITY_URL;
    const nhatKy = bayFetch(() => traLoi(200, CAP_TOKEN));
    expect(await lyDoCua(() => dangNhap("a@b.c", "mk"))).toBe("khong-ket-noi");
    expect(nhatKy).toHaveLength(0);
  });

  it("đăng xuất KHÔNG BAO GIỜ ném — đăng xuất hỏng là không đăng xuất được", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed");
    });
    await expect(dangXuat("refresh-cu")).resolves.toBeUndefined();
  });
});
