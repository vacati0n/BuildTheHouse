import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { mapRealmRoles } from "@/lib/auth";
import {
  buildAuthUrl,
  buildRegisterUrl,
  challengeOf,
  keycloakConfig,
  newState,
  newVerifier,
  oidcEnabled,
  readClaims,
  redirectUri,
} from "@/lib/oidc";

/**
 * Đăng nhập Keycloak.
 *
 * Phần đáng kiểm nhất ở đây không phải "đăng nhập được", mà là những chỗ sai
 * âm thầm: ánh xạ vai trò quá rộng thì người lạ vào xem được sổ chi; PKCE
 * challenge sai thì luồng vẫn chạy cho tới lúc đổi token mới hỏng.
 */

function fakeJwt(payload: Record<string, unknown>): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "RS256" })}.${b64(payload)}.chu-ky-gia`;
}

describe("ánh xạ vai trò realm sang vai trò app", () => {
  it("owner là chủ nhà", () => {
    expect(mapRealmRoles(["owner"])).toBe("owner");
  });

  it("viewer chỉ được xem", () => {
    expect(mapRealmRoles(["viewer"])).toBe("viewer");
  });

  it("owner thắng khi có cả hai", () => {
    expect(mapRealmRoles(["viewer", "owner"])).toBe("owner");
  });

  it("KHÔNG có vai trò nào của app thì bị từ chối, không mặc định cho xem", () => {
    // Đây là chỗ dễ sai nhất: realm có thể dùng chung cho ứng dụng khác, nên
    // một tài khoản hợp lệ của Keycloak không đương nhiên được vào sổ chi.
    expect(mapRealmRoles([])).toBeNull();
    expect(mapRealmRoles(["default-roles-xaynha", "offline_access"])).toBeNull();
    expect(mapRealmRoles(["service-planning"])).toBeNull();
  });

  it("không nhầm vai trò gần giống tên", () => {
    expect(mapRealmRoles(["owners"])).toBeNull();
    expect(mapRealmRoles(["Owner"])).toBeNull();
    expect(mapRealmRoles(["viewer-readonly"])).toBeNull();
  });
});

describe("đọc claim từ access token", () => {
  it("lấy đúng tên và vai trò", () => {
    const token = fakeJwt({
      preferred_username: "chunha",
      realm_access: { roles: ["owner", "offline_access"] },
    });
    expect(readClaims(token)).toEqual({ username: "chunha", roles: ["owner", "offline_access"] });
  });

  it("token thiếu realm_access thì ra mảng rỗng, không nổ", () => {
    expect(readClaims(fakeJwt({ preferred_username: "ai-do" }))).toEqual({
      username: "ai-do",
      roles: [],
    });
  });

  it("chuỗi không phải JWT thì ném lỗi chứ không trả bừa", () => {
    expect(() => readClaims("khong-phai-jwt")).toThrow();
    expect(() => readClaims("")).toThrow();
  });
});

describe("PKCE", () => {
  it("challenge đúng là SHA-256 của verifier, mã base64url", () => {
    const v = "verifier-co-dinh-de-kiem";
    expect(challengeOf(v)).toBe(createHash("sha256").update(v).digest("base64url"));
  });

  it("challenge không chứa ký tự phải mã hoá URL", () => {
    // base64 thường có + / = — nhét thẳng vào query string là hỏng.
    for (let i = 0; i < 50; i++) {
      expect(challengeOf(newVerifier())).toMatch(/^[A-Za-z0-9_-]+$/);
    }
  });

  it("mỗi lần sinh ra một verifier và state khác nhau", () => {
    const vs = new Set(Array.from({ length: 200 }, () => newVerifier()));
    const ss = new Set(Array.from({ length: 200 }, () => newState()));
    expect(vs.size).toBe(200);
    expect(ss.size).toBe(200);
  });
});

describe("bật/tắt theo cấu hình", () => {
  beforeEach(() => {
    delete process.env.KEYCLOAK_ISSUER;
    delete process.env.KEYCLOAK_CLIENT_ID;
    process.env.APP_URL = "http://localhost:3000";
  });

  it("thiếu cấu hình thì tắt, để app vẫn đăng nhập bằng mật khẩu được", () => {
    expect(oidcEnabled()).toBe(false);
    expect(keycloakConfig()).toBeNull();

    process.env.KEYCLOAK_ISSUER = "http://localhost:8080/realms/xaynha";
    expect(oidcEnabled()).toBe(false); // còn thiếu client id
  });

  it("đủ cấu hình thì bật", () => {
    process.env.KEYCLOAK_ISSUER = "http://localhost:8080/realms/xaynha";
    process.env.KEYCLOAK_CLIENT_ID = "xaynha-web";
    expect(oidcEnabled()).toBe(true);
  });

  it("bỏ dấu / thừa ở cuối issuer", () => {
    process.env.KEYCLOAK_ISSUER = "http://localhost:8080/realms/xaynha/";
    process.env.KEYCLOAK_CLIENT_ID = "xaynha-web";
    expect(keycloakConfig()?.issuer).toBe("http://localhost:8080/realms/xaynha");
  });

  it("redirect_uri khớp cái realm cho phép", () => {
    process.env.APP_URL = "http://localhost:3000/";
    expect(redirectUri()).toBe("http://localhost:3000/api/auth/callback");
  });
});

describe("địa chỉ chuyển sang Keycloak", () => {
  beforeEach(() => {
    process.env.KEYCLOAK_ISSUER = "http://localhost:8080/realms/xaynha";
    process.env.KEYCLOAK_CLIENT_ID = "xaynha-web";
    process.env.APP_URL = "http://localhost:3000";
  });

  it("đủ tham số của authorization code + PKCE", () => {
    const verifier = newVerifier();
    const url = new URL(buildAuthUrl({ state: "state-abc", verifier }));

    expect(url.origin + url.pathname).toBe(
      "http://localhost:8080/realms/xaynha/protocol/openid-connect/auth",
    );
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("client_id")).toBe("xaynha-web");
    expect(url.searchParams.get("redirect_uri")).toBe("http://localhost:3000/api/auth/callback");
    expect(url.searchParams.get("state")).toBe("state-abc");
    expect(url.searchParams.get("scope")).toContain("openid");
  });

  it("dùng S256, không bao giờ là plain", () => {
    // plain gửi thẳng verifier lên, tức là không bảo vệ gì cả.
    const url = new URL(buildAuthUrl({ state: "s", verifier: "v" }));
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge")).toBe(challengeOf("v"));
    expect(url.searchParams.get("code_challenge")).not.toBe("v");
  });

  it("verifier KHÔNG lọt vào địa chỉ gửi qua trình duyệt", () => {
    const verifier = newVerifier();
    const raw = buildAuthUrl({ state: "s", verifier });
    expect(raw).not.toContain(verifier);
  });
});

describe("địa chỉ sang trang đăng ký của Keycloak", () => {
  beforeEach(() => {
    process.env.KEYCLOAK_ISSUER = "http://localhost:8080/realms/xaynha";
    process.env.KEYCLOAK_CLIENT_ID = "xaynha-web";
    process.env.APP_URL = "http://localhost:3000";
  });

  it("trỏ vào endpoint registrations", () => {
    const url = new URL(buildRegisterUrl({ state: "s", verifier: newVerifier() }));
    expect(url.origin + url.pathname).toBe(
      "http://localhost:8080/realms/xaynha/protocol/openid-connect/registrations",
    );
  });

  it("giống hệt địa chỉ đăng nhập, chỉ khác đường dẫn", () => {
    // Đây mới là bài đáng giá. Đăng ký và đăng nhập cùng quay về một callback,
    // nên nếu trang đăng ký thiếu PKCE hoặc thiếu state thì callback sẽ từ chối
    // bằng kc=state — ngay sau khi người ta vừa điền xong form và tạo tài khoản
    // thành công. Nhìn từ phía họ thì đó là "đăng ký xong rồi bị đá ra".
    const args = { state: "state-abc", verifier: newVerifier() };
    const dangNhap = new URL(buildAuthUrl(args));
    const dangKy = new URL(buildRegisterUrl(args));

    expect(dangKy.pathname).not.toBe(dangNhap.pathname);
    expect([...dangKy.searchParams].sort()).toEqual([...dangNhap.searchParams].sort());
    expect(dangKy.searchParams.get("code_challenge_method")).toBe("S256");
  });

  it("verifier KHÔNG lọt vào địa chỉ gửi qua trình duyệt", () => {
    const verifier = newVerifier();
    expect(buildRegisterUrl({ state: "s", verifier })).not.toContain(verifier);
  });
});
