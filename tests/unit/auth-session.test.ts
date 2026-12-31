import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Phiên đăng nhập: mở phiên và làm mới token.
 *
 * Đây là lưới an toàn hằng ngày cho lỗi nặng nhất của luồng đăng nhập — hai
 * lệnh gọi song song cùng đem MỘT refresh token đi đổi. Bộ e2e cũng chặn lỗi
 * đó, nhưng nó cần XayNha.Identity.Api thật đang chạy nên không phải lúc nào
 * cũng chạy; bài ở đây chạy trong một giây, không cần gì cả, nên nó mới là
 * cái gác cửa.
 *
 * Identity xoay vòng refresh token y như realm Keycloak cũ, và còn chặt hơn:
 * đem một token đi đổi lần thứ hai thì nó huỷ CẢ CHUỖI, vì khi một token được
 * dùng hai lần thì không ai biết trong hai bên ai là kẻ trộm. Nên khoá chống
 * đua ở đây không những phải giữ, mà hậu quả của việc gỡ nó còn nặng hơn
 * trước: không chỉ một lần gọi hỏng, mà phiên chết hẳn.
 */

const h = vi.hoisted(() => ({
  findUnique: vi.fn(),
  update: vi.fn(),
  deleteMany: vi.fn(),
  create: vi.fn(),
  lamMoi: vi.fn(),
  readClaims: vi.fn(),
  startSession: vi.fn(),
  mapVaiTro: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    authSession: {
      findUnique: h.findUnique,
      update: h.update,
      deleteMany: h.deleteMany,
      create: h.create,
    },
  },
}));

vi.mock("@/lib/identity", () => ({
  lamMoi: h.lamMoi,
  readClaims: h.readClaims,
}));

vi.mock("@/lib/auth", () => ({
  startSession: h.startSession,
  mapVaiTro: h.mapVaiTro,
}));

const { createAuthSession, moPhienTuToken, sessionRefreshToken, validAccessToken } =
  await import("@/lib/auth-session");

const SID = "phien-thu-nghiem";

/** Một dòng phiên với hạn còn `conLaiMs` nữa (số âm nghĩa là đã hết hạn). */
function phien(conLaiMs: number) {
  return {
    id: SID,
    username: "chunha@xaynha.local",
    roles: "owner",
    accessToken: "access-cu",
    refreshToken: "refresh-cu",
    idToken: "",
    expiresAt: new Date(Date.now() + conLaiMs),
    createdAt: new Date(),
    lastSeen: new Date(),
  };
}

/** Identity trả token mới sau `treMs` — đủ lâu để hai lệnh gọi gối lên nhau. */
function identityTraLoiSau(treMs: number) {
  let lan = 0;
  h.lamMoi.mockImplementation(async () => {
    const n = ++lan;
    await new Promise((r) => setTimeout(r, treMs));
    return {
      accessToken: `access-moi-${n}`,
      refreshToken: `refresh-moi-${n}`,
      expiresIn: 900,
    };
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  h.update.mockResolvedValue(undefined);
  h.deleteMany.mockResolvedValue({ count: 1 });
  h.create.mockResolvedValue(undefined);
  h.readClaims.mockReturnValue({
    username: "chunha@xaynha.local",
    subject: "fcb63c49-d6f2-415c-8e4f-c5125e9dec5e",
    roles: ["owner"],
  });
  h.mapVaiTro.mockReturnValue("owner");
});

// --- mở phiên ----------------------------------------------------------------

describe("createAuthSession", () => {
  it("ghi vai trò ĐỌC TỪ TOKEN xuống database, dạng chuỗi ngăn bằng dấu phẩy", async () => {
    h.readClaims.mockReturnValue({
      username: "chunha@xaynha.local",
      subject: "sub-1",
      roles: ["owner", "service-planning"],
    });

    const ra = await createAuthSession({
      accessToken: "a",
      refreshToken: "r",
      expiresIn: 900,
    });

    const data = h.create.mock.calls[0]![0].data;
    expect(data.roles).toBe("owner,service-planning");
    expect(data.username).toBe("chunha@xaynha.local");
    expect(data.accessToken).toBe("a");
    expect(data.refreshToken).toBe("r");
    expect(data.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(ra.subject).toBe("sub-1");
  });

  it("Identity không phát id_token, nên cột idToken để rỗng chứ không bịa", async () => {
    // Cột vẫn còn vì đường Entra (lib/entra-session.ts) đang dùng thật. Nhét
    // access token hay refresh token vào đó cho "đỡ trống" là để một bí mật
    // nằm thừa ra một chỗ nữa.
    await createAuthSession({ accessToken: "a", refreshToken: "r", expiresIn: 900 });
    expect(h.create.mock.calls[0]![0].data.idToken).toBe("");
  });
});

describe("moPhienTuToken", () => {
  it("có vai trò thì mở phiên với đúng vai trò ấy", async () => {
    h.mapVaiTro.mockReturnValue("viewer");

    await expect(
      moPhienTuToken({ accessToken: "a", refreshToken: "r", expiresIn: 900 }),
    ).resolves.toEqual({ ok: true });

    expect(h.startSession).toHaveBeenCalledTimes(1);
    expect(h.startSession.mock.calls[0]![0].role).toBe("viewer");
    expect(h.deleteMany).not.toHaveBeenCalled();
  });

  it("KHÔNG có vai trò thì dọn phiên vừa tạo và KHÔNG mở cookie", async () => {
    // Đây là chỗ hở dễ bỏ sót nhất của đường tự đăng ký: người vừa đăng ký
    // xong chưa có vai trò nào, nhưng họ VẪN có token thật và dòng
    // AuthSession đã được tạo trước khi ta biết điều đó. Không dọn thì mỗi
    // lần một người lạ bấm "Tạo tài khoản" là để lại một refresh token sống
    // trong database của nhà mình.
    h.mapVaiTro.mockReturnValue(null);
    const im = vi.spyOn(console, "warn").mockImplementation(() => {});

    const ra = await moPhienTuToken({ accessToken: "a", refreshToken: "r", expiresIn: 900 });

    expect(ra).toEqual({ ok: false, lyDo: "vaitro", ma: "fcb63c49-d6f2-415c-8e4f-c5125e9dec5e" });
    expect(h.startSession).not.toHaveBeenCalled();
    expect(h.deleteMany).toHaveBeenCalledTimes(1);
    im.mockRestore();
  });
});

// --- làm mới token -----------------------------------------------------------

describe("validAccessToken", () => {
  it("token còn hạn thì trả luôn, không gọi Identity", async () => {
    h.findUnique.mockResolvedValue(phien(10 * 60_000));

    await expect(validAccessToken(SID)).resolves.toBe("access-cu");
    expect(h.lamMoi).not.toHaveBeenCalled();
    expect(h.update).not.toHaveBeenCalled();
  });

  it("phiên không tồn tại thì trả null", async () => {
    h.findUnique.mockResolvedValue(null);

    await expect(validAccessToken(SID)).resolves.toBeNull();
    expect(h.lamMoi).not.toHaveBeenCalled();
  });

  it("làm mới sớm trước hạn, chứ không đợi token chết hẳn", async () => {
    // Còn 10 giây — dưới mức đệm 30 giây. Không làm mới sớm thì một request
    // bắt đầu lúc này có thể chết giữa đường vì token hết hạn khi đang bay.
    h.findUnique.mockResolvedValue(phien(10_000));
    identityTraLoiSau(0);

    await expect(validAccessToken(SID)).resolves.toBe("access-moi-1");
    expect(h.lamMoi).toHaveBeenCalledTimes(1);
  });

  it("ghi lại refresh token mới, vì Identity xoay vòng nên cái cũ chết ngay", async () => {
    h.findUnique.mockResolvedValue(phien(-1000));
    identityTraLoiSau(0);

    await validAccessToken(SID);

    const data = h.update.mock.calls[0]![0].data;
    expect(data.accessToken).toBe("access-moi-1");
    expect(data.refreshToken).toBe("refresh-moi-1");
    expect(data.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("làm mới KHÔNG đụng vào cột idToken", async () => {
    // Identity không có id_token để mà ghi. Ghi đè bừa ở đây — kể cả ghi
    // chuỗi rỗng — là đụng vào cột mà đường Entra đang dùng thật, và lúc đó
    // nút đăng xuất bên Entra lặng lẽ mất `id_token_hint`.
    h.findUnique.mockResolvedValue(phien(-1000));
    identityTraLoiSau(0);

    await validAccessToken(SID);

    expect(h.update.mock.calls[0]![0].data).not.toHaveProperty("idToken");
  });

  // --- chỗ lỗi thật đã nằm ----------------------------------------------------

  it("hai lệnh gọi song song chỉ làm mới MỘT lần và cùng nhận token mới", async () => {
    h.findUnique.mockResolvedValue(phien(-1000));
    identityTraLoiSau(30);

    const [a, b] = await Promise.all([validAccessToken(SID), validAccessToken(SID)]);

    // Đây là cả bài kiểm thử. Gọi hai lần nghĩa là lần thứ hai đem refresh
    // token vừa bị thu hồi đi đổi, Identity từ chối 401 VÀ huỷ cả chuỗi, rồi
    // code coi cú từ chối đó là "phiên chết" nên xoá luôn phiên — người dùng
    // bị đá ra đăng nhập lại, cứ mười lăm phút một lần, không lần nào giống
    // lần nào.
    expect(h.lamMoi).toHaveBeenCalledTimes(1);
    expect(a).toBe("access-moi-1");
    expect(b).toBe("access-moi-1");
    expect(h.update).toHaveBeenCalledTimes(1);
  });

  it("năm lệnh gọi song song cũng vậy", async () => {
    h.findUnique.mockResolvedValue(phien(-1000));
    identityTraLoiSau(30);

    const ketQua = await Promise.all(Array.from({ length: 5 }, () => validAccessToken(SID)));

    expect(h.lamMoi).toHaveBeenCalledTimes(1);
    expect(new Set(ketQua)).toEqual(new Set(["access-moi-1"]));
  });

  it("hai phiên khác nhau thì không chặn nhau", async () => {
    h.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) => ({
      ...phien(-1000),
      id: where.id,
      refreshToken: `refresh-cua-${where.id}`,
    }));
    identityTraLoiSau(30);

    await Promise.all([validAccessToken("phien-a"), validAccessToken("phien-b")]);

    // Gộp nhầm hai phiên vào một lần làm mới thì người này cầm token của
    // người kia — tệ hơn hẳn lỗi ban đầu.
    expect(h.lamMoi).toHaveBeenCalledTimes(2);
  });

  it("làm mới xong thì mở khoá, lần hết hạn sau vẫn làm mới được", async () => {
    h.findUnique.mockResolvedValue(phien(-1000));
    identityTraLoiSau(0);

    await validAccessToken(SID);
    await validAccessToken(SID);

    // Quên dọn Map thì phiên đó kẹt vĩnh viễn ở token của lần đầu.
    expect(h.lamMoi).toHaveBeenCalledTimes(2);
  });

  // --- phiên chết thật --------------------------------------------------------

  it("refresh token bị từ chối thì dọn phiên và trả null", async () => {
    h.findUnique.mockResolvedValue(phien(-1000));
    h.lamMoi.mockRejectedValue(new Error("401 het-phien"));
    const im = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(validAccessToken(SID)).resolves.toBeNull();
    expect(h.deleteMany).toHaveBeenCalledWith({ where: { id: SID } });
    im.mockRestore();
  });

  it("phiên chết thì mọi lệnh gọi song song cùng nhận null, và chỉ dọn một lần", async () => {
    h.findUnique.mockResolvedValue(phien(-1000));
    h.lamMoi.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 30));
      throw new Error("401 het-phien");
    });
    const im = vi.spyOn(console, "error").mockImplementation(() => {});

    const ketQua = await Promise.all([validAccessToken(SID), validAccessToken(SID)]);

    expect(ketQua).toEqual([null, null]);
    expect(h.deleteMany).toHaveBeenCalledTimes(1);
    im.mockRestore();
  });
});

describe("sessionRefreshToken", () => {
  it("trả refresh token để đăng xuất báo được cho Identity", async () => {
    h.findUnique.mockResolvedValue({ refreshToken: "refresh-cu" });
    await expect(sessionRefreshToken(SID)).resolves.toBe("refresh-cu");
  });

  it("phiên không còn thì trả null, không ném", async () => {
    h.findUnique.mockResolvedValue(null);
    await expect(sessionRefreshToken(SID)).resolves.toBeNull();
  });
});
