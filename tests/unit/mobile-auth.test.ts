import { createSign, generateKeyPairSync, type KeyObject } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { _resetJwksCache, verifyAccessToken } from "@/lib/mobile-auth";

/**
 * Kiểm chữ ký access token do điện thoại gửi lên.
 *
 * Bản web không kiểm chữ ký, và DECISIONS.md giải thích vì sao điều đó an
 * toàn: token ở đó đến thẳng từ Keycloak qua kênh máy-chủ-tới-máy-chủ. Ở
 * đường điện thoại thì token đi vào từ ngoài mạng, nên mọi bài dưới đây đều
 * hỏi cùng một câu: **bịa một token có `roles: ["owner"]` thì có vào được
 * không?** Câu trả lời phải là không, ở mọi cách bịa.
 *
 * Vì vậy bộ này nặng về các ca TỪ CHỐI. Ca "token thật thì vào được" chỉ có
 * một, và nó là ca dễ nhất — nếu chỉ kiểm mỗi ca đó thì một hàm
 * `return { role: "owner" }` cũng qua.
 */

const ISSUER = "http://keycloak.test/realms/xaynha";
const CLIENT = "xaynha-web";
const KID = "khoa-thu-1";

let khoaRieng: KeyObject;
let jwk: Record<string, unknown>;

/** Một khoá khác hẳn, để đóng vai "kẻ tự ký token của mình". */
let khoaLa: KeyObject;

beforeEach(() => {
  process.env.KEYCLOAK_ISSUER = ISSUER;
  process.env.KEYCLOAK_CLIENT_ID = CLIENT;
  _resetJwksCache();

  const cap = generateKeyPairSync("rsa", { modulusLength: 2048 });
  khoaRieng = cap.privateKey;
  jwk = { ...cap.publicKey.export({ format: "jwk" }), kid: KID, alg: "RS256", use: "sig" };

  khoaLa = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;

  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (String(url).endsWith("/protocol/openid-connect/certs")) {
        return new Response(JSON.stringify({ keys: [jwk] }), {
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("khong co", { status: 404 });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const gio = () => Math.floor(Date.now() / 1000);

function kyToken(
  payload: Record<string, unknown>,
  opts: { kid?: string; alg?: string; khoa?: KeyObject; hash?: string } = {},
): string {
  const header = { alg: opts.alg ?? "RS256", typ: "JWT", kid: opts.kid ?? KID };
  const than = `${b64(header)}.${b64(payload)}`;
  const chuKy = createSign(opts.hash ?? "RSA-SHA256")
    .update(than)
    .sign(opts.khoa ?? khoaRieng);
  return `${than}.${chuKy.toString("base64url")}`;
}

/** Token hợp lệ của chủ nhà — mốc để mỗi bài dưới chỉ đổi đúng một thứ. */
function tokenChuan(doi: Record<string, unknown> = {}): string {
  return kyToken({
    iss: ISSUER,
    azp: CLIENT,
    typ: "Bearer",
    exp: gio() + 300,
    preferred_username: "chunha",
    realm_access: { roles: ["owner", "default-roles-xaynha"] },
    ...doi,
  });
}

describe("verifyAccessToken — token thật", () => {
  it("nhận token ký đúng khoá của realm", async () => {
    expect(await verifyAccessToken(tokenChuan())).toEqual({
      username: "chunha",
      role: "owner",
    });
  });

  it("ánh xạ viewer sang quyền chỉ xem", async () => {
    const kq = await verifyAccessToken(
      tokenChuan({ preferred_username: "khach", realm_access: { roles: ["viewer"] } }),
    );
    expect(kq).toEqual({ username: "khach", role: "viewer" });
  });

  it("chỉ tải JWKS một lần cho nhiều token liên tiếp", async () => {
    await verifyAccessToken(tokenChuan());
    await verifyAccessToken(tokenChuan());
    await verifyAccessToken(tokenChuan());
    // Tải JWKS ở mỗi request nghĩa là mỗi màn hình của điện thoại kéo theo
    // một lượt gọi Keycloak nữa — và một chỗ nữa để hỏng khi Keycloak bận.
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
  });
});

describe("verifyAccessToken — token bịa", () => {
  it("từ chối token ký bằng khoá khác", async () => {
    // Đây là cú tấn công hiển nhiên nhất: tự sinh khoá, tự ký, tự phong owner.
    const tuKy = kyToken(
      {
        iss: ISSUER,
        azp: CLIENT,
        typ: "Bearer",
        exp: gio() + 300,
        preferred_username: "ke-la",
        realm_access: { roles: ["owner"] },
      },
      { khoa: khoaLa },
    );
    expect(await verifyAccessToken(tuKy)).toBeNull();
  });

  it('từ chối alg "none" dù payload hoàn hảo', async () => {
    // Bẫy kinh điển của JWT: thư viện nào coi "none" là một thuật toán hợp lệ
    // thì bất kỳ ai cũng tự phát hành được token.
    const header = { alg: "none", typ: "JWT", kid: KID };
    const payload = {
      iss: ISSUER,
      azp: CLIENT,
      exp: gio() + 300,
      preferred_username: "ke-la",
      realm_access: { roles: ["owner"] },
    };
    expect(await verifyAccessToken(`${b64(header)}.${b64(payload)}.`)).toBeNull();
  });

  it("từ chối token đã sửa payload sau khi ký", async () => {
    const that = tokenChuan({ realm_access: { roles: ["viewer"] } });
    const [h, , s] = that.split(".");
    const paySua = b64({
      iss: ISSUER,
      azp: CLIENT,
      typ: "Bearer",
      exp: gio() + 300,
      preferred_username: "khach",
      // Tự nâng mình từ viewer lên owner.
      realm_access: { roles: ["owner"] },
    });
    expect(await verifyAccessToken(`${h}.${paySua}.${s}`)).toBeNull();
  });

  it("từ chối token hết hạn", async () => {
    expect(await verifyAccessToken(tokenChuan({ exp: gio() - 120 }))).toBeNull();
  });

  it("vẫn nhận token vừa hết hạn trong khoảng lệch đồng hồ 30 giây", async () => {
    // Máy chủ và container Keycloak lệch nhau vài giây là chuyện thường.
    expect(await verifyAccessToken(tokenChuan({ exp: gio() - 5 }))).not.toBeNull();
  });

  it("từ chối token của realm khác trên cùng Keycloak", async () => {
    const kq = await verifyAccessToken(
      tokenChuan({ iss: "http://keycloak.test/realms/mot-realm-khac" }),
    );
    expect(kq).toBeNull();
  });

  it("từ chối token phát cho client khác", async () => {
    // Realm này còn cấp token cho ba service .NET. Token của `planning-worker`
    // ký hợp lệ y hệt, nhưng nó không phải người và không được mở sổ chi.
    expect(await verifyAccessToken(tokenChuan({ azp: "planning-worker" }))).toBeNull();
  });

  it("từ chối refresh token dùng thay access token", async () => {
    expect(await verifyAccessToken(tokenChuan({ typ: "Refresh" }))).toBeNull();
  });

  it("từ chối kid không có trong JWKS", async () => {
    const kidLa = kyToken(
      { iss: ISSUER, azp: CLIENT, exp: gio() + 300, realm_access: { roles: ["owner"] } },
      { kid: "khoa-khong-ton-tai" },
    );
    expect(await verifyAccessToken(kidLa)).toBeNull();
  });

  it("từ chối chuỗi không phải JWT", async () => {
    expect(await verifyAccessToken("day-khong-phai-token")).toBeNull();
    expect(await verifyAccessToken("")).toBeNull();
  });
});

describe("verifyAccessToken — vai trò", () => {
  it("từ chối tài khoản thật nhưng không có owner/viewer", async () => {
    // Realm dùng chung được cho ứng dụng khác. "Đăng nhập được vào Keycloak"
    // không đồng nghĩa với "được xem sổ chi của nhà này" — và người vừa tự
    // đăng ký xong rơi đúng vào ca này.
    const kq = await verifyAccessToken(
      tokenChuan({ realm_access: { roles: ["default-roles-xaynha", "offline_access"] } }),
    );
    expect(kq).toBeNull();
  });

  it("owner thắng khi có cả hai vai trò", async () => {
    const kq = await verifyAccessToken(
      tokenChuan({ realm_access: { roles: ["viewer", "owner"] } }),
    );
    expect(kq?.role).toBe("owner");
  });
});

describe("verifyAccessToken — chưa bật Keycloak", () => {
  it("từ chối mọi token khi máy chủ chạy chế độ mật khẩu", async () => {
    delete process.env.KEYCLOAK_ISSUER;
    _resetJwksCache();
    expect(await verifyAccessToken(tokenChuan())).toBeNull();
  });
});
