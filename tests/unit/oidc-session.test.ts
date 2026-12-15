import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Phiên Keycloak: làm mới token.
 *
 * Đây là lưới an toàn hằng ngày cho lỗi nặng nhất của luồng đăng nhập — hai
 * lệnh gọi song song cùng đem MỘT refresh token đi đổi. Bộ e2e cũng chặn lỗi
 * đó, nhưng nó cần Docker với Keycloak thật nên không phải lúc nào cũng chạy;
 * bài ở đây chạy trong một giây, không cần gì cả, nên nó mới là cái gác cửa.
 */

const h = vi.hoisted(() => ({
  findUnique: vi.fn(),
  update: vi.fn(),
  deleteMany: vi.fn(),
  refreshTokens: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    authSession: {
      findUnique: h.findUnique,
      update: h.update,
      deleteMany: h.deleteMany,
      create: vi.fn(),
    },
  },
}));

vi.mock("@/lib/oidc", () => ({
  refreshTokens: h.refreshTokens,
  readClaims: () => ({ username: "chunha", roles: ["owner"] }),
}));

const { validAccessToken } = await import("@/lib/oidc-session");

const SID = "phien-thu-nghiem";

/** Một dòng phiên với hạn còn `conLaiMs` nữa (số âm nghĩa là đã hết hạn). */
function phien(conLaiMs: number) {
  return {
    id: SID,
    username: "chunha",
    roles: "owner",
    accessToken: "access-cu",
    refreshToken: "refresh-cu",
    idToken: "id-cu",
    expiresAt: new Date(Date.now() + conLaiMs),
    createdAt: new Date(),
    lastSeen: new Date(),
  };
}

/** Keycloak trả token mới sau `treMs` — đủ lâu để hai lệnh gọi gối lên nhau. */
function keycloakTraLoiSau(treMs: number) {
  let lan = 0;
  h.refreshTokens.mockImplementation(async () => {
    const n = ++lan;
    await new Promise((r) => setTimeout(r, treMs));
    return {
      accessToken: `access-moi-${n}`,
      refreshToken: `refresh-moi-${n}`,
      idToken: `id-moi-${n}`,
      expiresIn: 300,
    };
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  h.update.mockResolvedValue(undefined);
  h.deleteMany.mockResolvedValue({ count: 1 });
});

describe("validAccessToken", () => {
  it("token còn hạn thì trả luôn, không gọi Keycloak", async () => {
    h.findUnique.mockResolvedValue(phien(10 * 60_000));

    await expect(validAccessToken(SID)).resolves.toBe("access-cu");
    expect(h.refreshTokens).not.toHaveBeenCalled();
    expect(h.update).not.toHaveBeenCalled();
  });

  it("phiên không tồn tại thì trả null", async () => {
    h.findUnique.mockResolvedValue(null);

    await expect(validAccessToken(SID)).resolves.toBeNull();
    expect(h.refreshTokens).not.toHaveBeenCalled();
  });

  it("làm mới sớm trước hạn, chứ không đợi token chết hẳn", async () => {
    // Còn 10 giây — dưới mức đệm 30 giây. Không làm mới sớm thì một request
    // bắt đầu lúc này có thể chết giữa đường vì token hết hạn khi đang bay.
    h.findUnique.mockResolvedValue(phien(10_000));
    keycloakTraLoiSau(0);

    await expect(validAccessToken(SID)).resolves.toBe("access-moi-1");
    expect(h.refreshTokens).toHaveBeenCalledTimes(1);
  });

  it("ghi lại refresh token mới, vì realm xoay vòng nên cái cũ chết ngay", async () => {
    h.findUnique.mockResolvedValue(phien(-1000));
    keycloakTraLoiSau(0);

    await validAccessToken(SID);

    const data = h.update.mock.calls[0]![0].data;
    expect(data.accessToken).toBe("access-moi-1");
    expect(data.refreshToken).toBe("refresh-moi-1");
    expect(data.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("Keycloak không trả idToken mới thì giữ lại cái cũ", async () => {
    h.findUnique.mockResolvedValue(phien(-1000));
    h.refreshTokens.mockResolvedValue({
      accessToken: "access-moi",
      refreshToken: "refresh-moi",
      idToken: "",
      expiresIn: 300,
    });

    await validAccessToken(SID);

    // idToken là thứ duy nhất đăng xuất khỏi Keycloak cần. Mất nó thì đăng
    // xuất chỉ còn xoá được cookie bên mình, phiên bên Keycloak vẫn sống.
    expect(h.update.mock.calls[0]![0].data.idToken).toBe("id-cu");
  });

  // --- chỗ lỗi thật đã nằm ----------------------------------------------------

  it("hai lệnh gọi song song chỉ làm mới MỘT lần và cùng nhận token mới", async () => {
    h.findUnique.mockResolvedValue(phien(-1000));
    keycloakTraLoiSau(30);

    const [a, b] = await Promise.all([validAccessToken(SID), validAccessToken(SID)]);

    // Đây là cả bài kiểm thử. Gọi hai lần nghĩa là lần thứ hai đem refresh
    // token vừa bị thu hồi đi đổi, Keycloak từ chối, và code cũ coi cú từ chối
    // đó là "phiên chết" rồi xoá luôn phiên — người dùng bị đá ra đăng nhập
    // lại, cứ năm phút một lần, không lần nào giống lần nào.
    expect(h.refreshTokens).toHaveBeenCalledTimes(1);
    expect(a).toBe("access-moi-1");
    expect(b).toBe("access-moi-1");
    expect(h.update).toHaveBeenCalledTimes(1);
  });

  it("năm lệnh gọi song song cũng vậy", async () => {
    h.findUnique.mockResolvedValue(phien(-1000));
    keycloakTraLoiSau(30);

    const ketQua = await Promise.all(
      Array.from({ length: 5 }, () => validAccessToken(SID)),
    );

    expect(h.refreshTokens).toHaveBeenCalledTimes(1);
    expect(new Set(ketQua)).toEqual(new Set(["access-moi-1"]));
  });

  it("hai phiên khác nhau thì không chặn nhau", async () => {
    h.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) => ({
      ...phien(-1000),
      id: where.id,
      refreshToken: `refresh-cua-${where.id}`,
    }));
    keycloakTraLoiSau(30);

    await Promise.all([validAccessToken("phien-a"), validAccessToken("phien-b")]);

    // Gộp nhầm hai phiên vào một lần làm mới thì người này cầm token của
    // người kia — tệ hơn hẳn lỗi ban đầu.
    expect(h.refreshTokens).toHaveBeenCalledTimes(2);
  });

  it("làm mới xong thì mở khoá, lần hết hạn sau vẫn làm mới được", async () => {
    h.findUnique.mockResolvedValue(phien(-1000));
    keycloakTraLoiSau(0);

    await validAccessToken(SID);
    await validAccessToken(SID);

    // Quên dọn Map thì phiên đó kẹt vĩnh viễn ở token của lần đầu.
    expect(h.refreshTokens).toHaveBeenCalledTimes(2);
  });

  // --- phiên chết thật --------------------------------------------------------

  it("refresh token bị từ chối thì dọn phiên và trả null", async () => {
    h.findUnique.mockResolvedValue(phien(-1000));
    h.refreshTokens.mockRejectedValue(new Error("400 invalid_grant"));
    const im = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(validAccessToken(SID)).resolves.toBeNull();
    expect(h.deleteMany).toHaveBeenCalledWith({ where: { id: SID } });
    im.mockRestore();
  });

  it("phiên chết thì mọi lệnh gọi song song cùng nhận null, và chỉ dọn một lần", async () => {
    h.findUnique.mockResolvedValue(phien(-1000));
    h.refreshTokens.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 30));
      throw new Error("400 invalid_grant");
    });
    const im = vi.spyOn(console, "error").mockImplementation(() => {});

    const ketQua = await Promise.all([validAccessToken(SID), validAccessToken(SID)]);

    expect(ketQua).toEqual([null, null]);
    expect(h.deleteMany).toHaveBeenCalledTimes(1);
    im.mockRestore();
  });
});
