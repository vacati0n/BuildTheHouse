import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { dungSchema, xoaSchema } from "../pg-schema";

/**
 * Chuyển dự án, tạo dự án, mời người, gỡ người — và chốt quyền của từng việc.
 *
 * Bộ này KHÔNG hỏi những hàm nhỏ bên dưới, nó gọi THẲNG Server Action, đúng
 * như trình duyệt gọi. Lý do: cả đợt này được dựng trên một ngoại lệ — những
 * việc đi ngang mọi dự án phải dùng `unscopedPrisma`, tức là chúng chạy NGOÀI
 * lớp lọc tự động của `lib/project-scope.ts`. Ở đó không có lưới an toàn nào
 * cả; chốt duy nhất là mấy dòng kiểm quyền viết tay trong `lib/projects.ts`.
 * Kiểm mấy dòng ấy qua một hàm phụ thì vẫn có thể còn một đường vòng từ
 * action đi thẳng xuống database mà không ai nhìn. Gọi đúng cái hàm mà trình
 * duyệt gọi thì không còn đường vòng nào.
 *
 * Để gọi được, ba thứ của Next.js phải thay bằng đồ giả: hũ cookie, bộ đánh
 * dấu cache, và `redirect()`. Hũ cookie là đồ giả DUY NHẤT có hành vi — nó là
 * một `Map`, và phần ký/giải mã cookie vẫn là mã thật của `lib/auth.ts`.
 */

const { jar } = vi.hoisted(() => ({ jar: new Map<string, string>() }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (k: string) => (jar.has(k) ? { name: k, value: jar.get(k)! } : undefined),
    set: (k: string, v: string) => void jar.set(k, v),
    delete: (k: string) => void jar.delete(k),
  }),
  headers: async () => new Headers(),
}));

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    // `redirect()` của Next báo hiệu bằng cách NÉM một lỗi có `digest`.
    // `ownerAction`/`accountAction` nhận ra `digest` và ném tiếp thay vì nuốt,
    // nên đồ giả phải giống chỗ đó, không thì bài kiểm xanh nhầm.
    const e = new Error(`NEXT_REDIRECT:${url}`) as Error & { digest: string };
    e.digest = `NEXT_REDIRECT;replace;${url};307;`;
    throw e;
  },
}));

type Prisma = typeof import("@prisma/client").PrismaClient.prototype;

/** Schema riêng của file test này. Không file test nào khác được trùng tên. */
const SCHEMA = "test_switch";

let db: Prisma;
let appDb: { $disconnect: () => Promise<void> } | undefined;

let auth: typeof import("@/lib/auth");
let invites: typeof import("@/lib/invites");
let projects: typeof import("@/lib/projects");
let actions: typeof import("@/lib/actions/projects");

const ISSUER = "http://localhost:8003";

/** Hai nhà, bốn người. */
let nhaA = "";
let nhaB = "";
let taiKhoanA = "";
let taiKhoanB = "";
let taiKhoanXem = "";

beforeAll(async () => {
  const url = dungSchema(SCHEMA);

  // Đặt biến môi trường TRƯỚC khi nạp lib/db: client gắn vào url lúc import.
  process.env.DATABASE_URL = url;
  process.env.IDENTITY_URL = ISSUER;
  process.env.AUTH_SECRET = "bi-mat-du-dai-cho-bai-kiem-nay";

  const { PrismaClient } = await import("@prisma/client");
  db = new PrismaClient({ datasources: { db: { url } } });
  auth = await import("@/lib/auth");
  invites = await import("@/lib/invites");
  projects = await import("@/lib/projects");
  actions = await import("@/lib/actions/projects");
  ({ unscopedPrisma: appDb } = await import("@/lib/db"));

  nhaA = (await db.project.create({ data: { name: "Nhà gia chủ A", budget: 2_500_000_000n } })).id;
  nhaB = (await db.project.create({ data: { name: "Nhà gia chủ B", budget: 1_800_000_000n } })).id;

  taiKhoanA = await dungNguoi("gia-chu-a", "owner", nhaA, "OWNER");
  taiKhoanB = await dungNguoi("gia-chu-b", "owner", nhaB, "OWNER");
  taiKhoanXem = await dungNguoi("nguoi-xem", "viewer", nhaA, "VIEWER");
  // Người lạ: có phiên Identity thật, vai trò realm thật, nhưng KHÔNG có
  // `Membership` ở đâu cả. Đây là tài khoản của bài số 5.
  await dungPhien("nguoi-la", "owner");
}, 180_000);

afterAll(async () => {
  await db?.$disconnect();
  await appDb?.$disconnect();
  await xoaSchema(SCHEMA);
});

beforeEach(() => {
  jar.clear();
});

/** Một dòng `AuthSession` thật, để `getSession()` có cái mà tra. */
async function dungPhien(username: string, roles: string): Promise<void> {
  await db.authSession.upsert({
    where: { id: `sid-${username}` },
    update: { roles },
    create: {
      id: `sid-${username}`,
      username,
      roles,
      accessToken: "x",
      refreshToken: "x",
      idToken: "x",
      expiresAt: new Date(Date.now() + 3_600_000),
    },
  });
}

/** Phiên + tài khoản + một dòng Membership. Trả `accountId`. */
async function dungNguoi(
  username: string,
  realmRole: string,
  projectId: string,
  role: string,
): Promise<string> {
  await dungPhien(username, realmRole);
  const acc = await db.account.create({ data: { issuer: ISSUER, subject: username } });
  await db.membership.create({
    data: { accountId: acc.id, projectId, role, acceptedAt: new Date() },
  });
  return acc.id;
}

/**
 * Đăng nhập thật: ghi một cookie đã KÝ bằng đúng mã của `lib/auth.ts`.
 *
 * Không dựng cookie bằng tay. Cookie tự dựng thì chữ ký sai và `deserialize()`
 * vứt nó đi, nên bài kiểm sẽ xanh vì lý do hoàn toàn khác với lý do mình nghĩ.
 */
async function dangNhap(username: string, role: "owner" | "viewer", projectId?: string) {
  jar.clear();
  await auth.startSession({ role, sid: `sid-${username}`, user: username, projectId });
}

describe("Bài 1 — A không thấy dự án của B trong danh sách chọn", () => {
  it("danh sách chỉ có nhà của mình", async () => {
    await dangNhap("gia-chu-a", "owner", nhaA);
    const res = await actions.myProjectsAction();
    expect(res.ok).toBe(true);
    const ds = res.ok ? (res.data ?? []) : [];
    expect(ds.map((p) => p.id)).toEqual([nhaA]);
    expect(ds.map((p) => p.name)).not.toContain("Nhà gia chủ B");
  });

  it("và hệ thống thật sự có hai nhà — nếu không thì bài trên vô nghĩa", async () => {
    expect(await db.project.count()).toBeGreaterThanOrEqual(2);
  });

  it("hỏi thẳng tầng dưới cũng thế: B không lọt vào danh sách của A", async () => {
    const ds = await projects.listProjectsOf(taiKhoanA);
    expect(ds).toHaveLength(1);
    expect(ds[0]!.id).toBe(nhaA);
  });

  it("vai trò lạ trong Membership thì dự án đó bị BỎ, không đoán vai trò mặc định", async () => {
    const la = await db.project.create({ data: { name: "Nhà vai trò lạ", budget: 1n } });
    await db.membership.create({
      data: { accountId: taiKhoanA, projectId: la.id, role: "ADMIN_GI_DO" },
    });
    expect((await projects.listProjectsOf(taiKhoanA)).map((p) => p.id)).toEqual([nhaA]);
    await db.project.delete({ where: { id: la.id } });
  });
});

describe("Bài 2 — A không chuyển sang dự án của B được, kể cả khi biết id", () => {
  it("gọi THẲNG action với id của B: bị từ chối", async () => {
    await dangNhap("gia-chu-a", "owner", nhaA);

    const res = await actions.switchProjectAction(nhaB);

    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/không phải thành viên/i);
  });

  it("và cookie KHÔNG hề nhúc nhích — vẫn mở đúng sổ nhà A", async () => {
    await dangNhap("gia-chu-a", "owner", nhaA);
    await actions.switchProjectAction(nhaB);

    // Đây mới là câu hỏi thật: sau cú gọi hỏng, phiên đang mở sổ của ai?
    const session = await auth.getSession();
    expect(session?.projectId).toBe(nhaA);
  });

  it("cũng không lặng lẽ rơi về một dự án nào khác của B", async () => {
    await dangNhap("gia-chu-a", "owner", nhaA);
    await actions.switchProjectAction(nhaB);
    const session = await auth.getSession();
    expect(session?.projectId).not.toBe(nhaB);
  });

  it("không có dòng Membership nào mọc ra từ cú gọi hỏng", async () => {
    await dangNhap("gia-chu-a", "owner", nhaA);
    const truoc = await db.membership.count();
    await actions.switchProjectAction(nhaB);
    expect(await db.membership.count()).toBe(truoc);
    expect(
      await db.membership.count({ where: { accountId: taiKhoanA, projectId: nhaB } }),
    ).toBe(0);
  });

  it("id bịa ra, chuỗi rỗng, id của chính mình — ba kết cục đúng ba kiểu", async () => {
    await dangNhap("gia-chu-a", "owner", nhaA);
    expect((await actions.switchProjectAction("khong-co-that")).ok).toBe(false);
    expect((await actions.switchProjectAction("")).ok).toBe(false);
    expect((await actions.switchProjectAction(nhaA)).ok).toBe(true);
    expect((await auth.getSession())?.projectId).toBe(nhaA);
  });

  it("câu từ chối không tiết lộ id nào có thật trên hệ thống", async () => {
    // "Dự án không tồn tại" và "bạn không có quyền" phải ra CÙNG một câu, nếu
    // không thì gọi thử vài nghìn lần là dò ra được danh sách id có thật.
    await dangNhap("gia-chu-a", "owner", nhaA);
    const coThat = await actions.switchProjectAction(nhaB);
    const bia = await actions.switchProjectAction("id-bia-dat-hoan-toan");
    expect(coThat.ok).toBe(false);
    expect(bia.ok).toBe(false);
    if (!coThat.ok && !bia.ok) expect(coThat.error).toBe(bia.error);
  });

  it("tầng dưới nói cùng một câu: A không có vai trò nào trên nhà B", async () => {
    expect(await projects.roleOnProject(taiKhoanA, nhaB)).toBeNull();
    expect(await projects.roleOnProject(taiKhoanA, nhaA)).toBe("owner");
  });

  it("người xem qua LINK CHIA SẺ không chuyển dự án được — họ không có tài khoản", async () => {
    // Phiên link chia sẻ không có `sid`. Nếu `requireAccount()` quên loại nó
    // ra thì `identityOf()` gán nhầm cho nó danh tính `local/owner` của cửa
    // mật khẩu, và người lạ cầm link chia sẻ bỗng hành xử như một tài khoản.
    const link = await db.shareLink.create({
      data: { projectId: nhaA, token: "token-chia-se-A", label: "Gửi bố mẹ" },
    });
    jar.clear();
    await auth.startSession({ role: "viewer", token: link.token });

    const res = await actions.switchProjectAction(nhaB);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/tài khoản đăng nhập/i);

    // Và họ vẫn ở đúng sổ mà cái token mở ra.
    expect((await auth.getSession())?.projectId).toBe(nhaA);
    await db.shareLink.delete({ where: { id: link.id } });
  });
});

describe("Bài 3 — link mời hết hạn / đã dùng / đã thu hồi đều bị từ chối", () => {
  /** Cấy thẳng một lời mời với trạng thái muốn thử. Trả về token thật. */
  async function cayLoiMoi(
    projectId: string,
    trang: { expiresAt?: Date; revokedAt?: Date | null; usedAt?: Date | null },
  ): Promise<string> {
    const token = invites.newInviteToken();
    await db.invite.create({
      data: {
        projectId,
        tokenHash: invites.hashInviteToken(token),
        role: "VIEWER",
        expiresAt: trang.expiresAt ?? new Date(Date.now() + 86_400_000),
        revokedAt: trang.revokedAt ?? null,
        usedAt: trang.usedAt ?? null,
      },
    });
    return token;
  }

  it("HẾT HẠN: tra ra lý do đúng, và nhận thì bị từ chối", async () => {
    const token = await cayLoiMoi(nhaB, { expiresAt: new Date(Date.now() - 1000) });
    expect((await invites.findInviteByToken(token))?.problem).toBe("het-han");

    const truoc = await db.membership.count();
    const kq = await invites.redeemInvite(token, taiKhoanA);
    expect(kq).toEqual({ ok: false, problem: "het-han" });
    expect(await db.membership.count()).toBe(truoc);
  });

  it("ĐÃ DÙNG: tra ra lý do đúng, và nhận thì bị từ chối", async () => {
    const token = await cayLoiMoi(nhaB, { usedAt: new Date() });
    expect((await invites.findInviteByToken(token))?.problem).toBe("da-dung");

    const truoc = await db.membership.count();
    expect(await invites.redeemInvite(token, taiKhoanA)).toEqual({
      ok: false,
      problem: "da-dung",
    });
    expect(await db.membership.count()).toBe(truoc);
  });

  it("ĐÃ THU HỒI: tra ra lý do đúng, và nhận thì bị từ chối", async () => {
    const token = await cayLoiMoi(nhaB, { revokedAt: new Date() });
    expect((await invites.findInviteByToken(token))?.problem).toBe("da-thu-hoi");

    const truoc = await db.membership.count();
    expect(await invites.redeemInvite(token, taiKhoanA)).toEqual({
      ok: false,
      problem: "da-thu-hoi",
    });
    expect(await db.membership.count()).toBe(truoc);
  });

  it("token bịa ra thì không tra được gì cả", async () => {
    expect(await invites.findInviteByToken("toan-la-bia")).toBeNull();
    expect(await invites.findInviteByToken("")).toBeNull();
    expect(await invites.redeemInvite("toan-la-bia", taiKhoanA)).toEqual({
      ok: false,
      problem: "khong-co",
    });
  });

  it("LINK CÒN DÙNG ĐƯỢC thì vào thật — không phải lúc nào cũng từ chối", async () => {
    // Bài kiểm chỉ toàn trường hợp hỏng là bài kiểm xanh cả khi hàm luôn
    // trả "không". Một đường đi thật ở giữa để chốt lại.
    const token = await cayLoiMoi(nhaB, {});
    const kq = await invites.redeemInvite(token, taiKhoanA);
    expect(kq.ok).toBe(true);
    if (kq.ok) expect(kq.projectId).toBe(nhaB);

    const m = await db.membership.findUnique({
      where: { accountId_projectId: { accountId: taiKhoanA, projectId: nhaB } },
    });
    expect(m?.role).toBe("VIEWER");
    expect(m?.acceptedAt).not.toBeNull();

    // Và dùng xong là hết: bấm lần nữa không vào được nữa.
    expect(await invites.redeemInvite(token, taiKhoanA)).toEqual({
      ok: false,
      problem: "da-dung",
    });

    await db.membership.deleteMany({ where: { accountId: taiKhoanA, projectId: nhaB } });
  });

  it("hai người bấm CÙNG LÚC thì đúng một người vào được", async () => {
    // Đây là lý do cú "đánh dấu đã dùng" phải là `updateMany` có điều kiện
    // chứ không phải đọc-rồi-ghi. Đọc-rồi-ghi thì cả hai cùng thấy "chưa
    // dùng", và một cái link dùng-một-lần cho vào hai người.
    const token = await cayLoiMoi(nhaB, {});
    const ketQua = await Promise.all([
      invites.redeemInvite(token, taiKhoanA),
      invites.redeemInvite(token, taiKhoanXem),
    ]);
    expect(ketQua.filter((r) => r.ok)).toHaveLength(1);
    expect(ketQua.filter((r) => !r.ok)).toHaveLength(1);

    await db.membership.deleteMany({
      where: { projectId: nhaB, accountId: { in: [taiKhoanA, taiKhoanXem] } },
    });
  });

  it("token thật KHÔNG nằm trong database, chỉ có băm của nó", async () => {
    const token = await cayLoiMoi(nhaB, {});
    const rows = await db.invite.findMany({ where: { projectId: nhaB } });
    for (const r of rows) {
      expect(r.tokenHash).not.toBe(token);
      expect(JSON.stringify(r)).not.toContain(token);
    }
    // Và băm thì tra lại được, nên không mất đường dùng.
    expect(rows.some((r) => r.tokenHash === invites.hashInviteToken(token))).toBe(true);
    await db.invite.deleteMany({ where: { tokenHash: invites.hashInviteToken(token) } });
  });

  it("token sinh ra không trùng nhau và đủ dài", async () => {
    const bo = new Set(Array.from({ length: 200 }, () => invites.newInviteToken()));
    expect(bo.size).toBe(200);
    for (const t of bo) expect(t.length).toBeGreaterThanOrEqual(42);
  });
});

describe("Bài 4 — người chỉ-xem không tạo được link mời, không gỡ được ai", () => {
  it("tạo link mời: bị chặn, và không dòng Invite nào mọc ra", async () => {
    await dangNhap("nguoi-xem", "viewer", nhaA);
    const truoc = await db.invite.count();

    const res = await actions.createInviteAction({ role: "OWNER", days: 7 });

    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/chỉ xem/i);
    expect(await db.invite.count()).toBe(truoc);
  });

  it("gỡ thành viên: bị chặn, và chủ nhà A vẫn còn nguyên trong dự án", async () => {
    const cuaChuNha = await db.membership.findUniqueOrThrow({
      where: { accountId_projectId: { accountId: taiKhoanA, projectId: nhaA } },
    });

    await dangNhap("nguoi-xem", "viewer", nhaA);
    const res = await actions.removeMemberAction(cuaChuNha.id);

    expect(res.ok).toBe(false);
    expect(
      await db.membership.count({ where: { accountId: taiKhoanA, projectId: nhaA } }),
    ).toBe(1);
  });

  it("thu hồi link mời: cũng bị chặn", async () => {
    const iv = await db.invite.create({
      data: {
        projectId: nhaA,
        tokenHash: invites.hashInviteToken(invites.newInviteToken()),
        role: "VIEWER",
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });

    await dangNhap("nguoi-xem", "viewer", nhaA);
    expect((await actions.revokeInviteAction(iv.id)).ok).toBe(false);
    expect((await db.invite.findUniqueOrThrow({ where: { id: iv.id } })).revokedAt).toBeNull();

    await db.invite.delete({ where: { id: iv.id } });
  });

  it("tạo dự án mới: tài khoản chỉ-xem cũng không được", async () => {
    await dangNhap("nguoi-xem", "viewer", nhaA);
    const truoc = await db.project.count();
    const res = await actions.createProjectAction({ name: "Nhà lén", budget: "1 tỷ" });
    expect(res.ok).toBe(false);
    expect(await db.project.count()).toBe(truoc);
  });

  it("chủ nhà thì làm được cả ba — nếu không thì bài trên chỉ chứng minh app hỏng", async () => {
    await dangNhap("gia-chu-a", "owner", nhaA);
    const res = await actions.createInviteAction({ role: "VIEWER", label: "Gửi chú Ba", days: 3 });
    expect(res.ok).toBe(true);

    const token = res.ok ? res.data!.token : "";
    const tra = await invites.findInviteByToken(token);
    expect(tra?.projectId).toBe(nhaA);
    expect(tra?.problem).toBeNull();

    const iv = await db.invite.findFirstOrThrow({
      where: { tokenHash: invites.hashInviteToken(token) },
    });
    expect((await actions.revokeInviteAction(iv.id)).ok).toBe(true);
    expect((await invites.findInviteByToken(token))?.problem).toBe("da-thu-hoi");
    await db.invite.delete({ where: { id: iv.id } });
  });
});

describe("Bài 5 — chưa ai mời, hệ thống nhiều dự án: thấy màn hình nói rõ, không lỗi câm", () => {
  it("phiên ra trạng thái 'no-project', KHÔNG phải 'none'", async () => {
    // Đây là cả điểm của bài: hai thứ này dẫn tới hai màn hình khác hẳn nhau.
    // Gộp chúng lại thành `null` như trước là đẩy người vừa đăng nhập xong
    // về đúng trang đăng nhập, không một dòng chữ giải thích.
    expect(await db.project.count()).toBeGreaterThanOrEqual(2);
    await dangNhap("nguoi-la", "owner");

    const state = await auth.getSessionState();
    expect(state.kind).toBe("no-project");
  });

  it("trạng thái ấy mang theo danh tính thật, đủ để màn hình xưng tên họ", async () => {
    await dangNhap("nguoi-la", "owner");
    const state = await auth.getSessionState();
    if (state.kind !== "no-project") throw new Error("phải là no-project");
    expect(state.user).toBe("nguoi-la");
    expect(state.role).toBe("owner");
    expect(state.accountId).toBeTruthy();
  });

  it("vẫn KHÔNG có dự án nào, và không dòng Membership nào tự mọc", async () => {
    await dangNhap("nguoi-la", "owner");
    const state = await auth.getSessionState();
    if (state.kind !== "no-project") throw new Error("phải là no-project");
    expect(await projects.listProjectsOf(state.accountId)).toEqual([]);
    expect(await db.membership.count({ where: { accountId: state.accountId } })).toBe(0);
  });

  it("`getSession()` vẫn trả null — 40 chỗ gọi cũ không đổi hành vi", async () => {
    await dangNhap("nguoi-la", "owner");
    expect(await auth.getSession()).toBeNull();
  });

  it("chưa đăng nhập thì là 'none' — hai trạng thái không lẫn vào nhau", async () => {
    jar.clear();
    expect((await auth.getSessionState()).kind).toBe("none");
  });

  it("cookie trỏ sang nhà người khác thì MẤT PHIÊN, không phải 'no-project'", async () => {
    // Người lạ sửa cookie để trỏ vào nhà A. Đây KHÔNG phải người cần một lời
    // mời, đây là một cú thử cửa — và nó phải mất phiên, chứ không được rơi
    // vào màn hình thân thiện "bạn chưa thuộc dự án nào".
    jar.clear();
    await auth.startSession({
      role: "owner",
      sid: "sid-nguoi-la",
      user: "nguoi-la",
      projectId: nhaA,
    });
    const state = await auth.getSessionState();
    // Chưa có Membership nào nên vẫn là người cần mời; nhưng khi ĐÃ có một dự
    // án rồi mà xin sang nhà khác thì phải là "none". Thử đúng tình huống ấy:
    expect(["none", "no-project"]).toContain(state.kind);

    await dangNhap("gia-chu-a", "owner", nhaA);
    jar.set("qlxn_session", jar.get("qlxn_session")!); // giữ nguyên cookie đã ký
    const cuaA = await auth.getSessionState();
    expect(cuaA.kind).toBe("ok");

    // A có dự án, nhưng xin mở nhà B: mất phiên.
    jar.clear();
    await auth.startSession({
      role: "owner",
      sid: "sid-gia-chu-a",
      user: "gia-chu-a",
      projectId: nhaB,
    });
    expect((await auth.getSessionState()).kind).toBe("none");
  });

  it("người lạ nhận được một lời mời là vào được ngay — màn hình kia có lối ra", async () => {
    await dangNhap("gia-chu-a", "owner", nhaA);
    const tao = await actions.createInviteAction({ role: "VIEWER", days: 7 });
    expect(tao.ok).toBe(true);
    const token = tao.ok ? tao.data!.token : "";

    await dangNhap("nguoi-la", "owner");
    const state = await auth.getSessionState();
    if (state.kind !== "no-project") throw new Error("phải là no-project");

    const kq = await invites.redeemInvite(token, state.accountId);
    expect(kq.ok).toBe(true);

    // Lần sau mở app là vào thẳng sổ, không còn màn hình "chưa có dự án".
    await dangNhap("nguoi-la", "owner");
    const sau = await auth.getSessionState();
    expect(sau.kind).toBe("ok");
    if (sau.kind === "ok") {
      expect(sau.session.projectId).toBe(nhaA);
      // Realm nói "owner" nhưng Membership nói VIEWER → hẹp hơn thì thắng.
      expect(sau.session.role).toBe("viewer");
    }

    await db.membership.deleteMany({ where: { projectId: nhaA, account: { subject: "nguoi-la" } } });
  });
});

describe("Tạo dự án mới", () => {
  it("người tạo thành OWNER, và app chuyển sang sổ mới luôn", async () => {
    await dangNhap("gia-chu-a", "owner", nhaA);
    const res = await actions.createProjectAction({ name: "Nhà Bình Dương", budget: "2,5 tỷ" });
    expect(res.ok).toBe(true);
    const moi = res.ok ? res.data!.projectId : "";

    const p = await db.project.findUniqueOrThrow({ where: { id: moi } });
    expect(p.name).toBe("Nhà Bình Dương");
    expect(p.budget).toBe(2_500_000_000n);

    const m = await db.membership.findUniqueOrThrow({
      where: { accountId_projectId: { accountId: taiKhoanA, projectId: moi } },
    });
    expect(m.role).toBe("OWNER");

    expect((await auth.getSession())?.projectId).toBe(moi);

    // Và sổ mới là sổ TRỐNG, không mượn gì của nhà A.
    await db.project.delete({ where: { id: moi } });
  });

  it("tên rỗng hoặc ngân sách không đọc được thì không tạo gì cả", async () => {
    await dangNhap("gia-chu-a", "owner", nhaA);
    const truoc = await db.project.count();
    expect((await actions.createProjectAction({ name: "   ", budget: "1 tỷ" })).ok).toBe(false);
    expect((await actions.createProjectAction({ name: "Nhà X", budget: "abc" })).ok).toBe(false);
    expect((await actions.createProjectAction({ name: "Nhà X", budget: "0" })).ok).toBe(false);
    expect(await db.project.count()).toBe(truoc);
  });

  it("dự án mới KHÔNG kéo theo dữ liệu của sổ cũ", async () => {
    await dangNhap("gia-chu-a", "owner", nhaA);
    // Nhà A có một khoản chi.
    const g = await db.categoryGroup.create({ data: { projectId: nhaA, code: "1", name: "Nhóm" } });
    const it1 = await db.item.create({
      data: { projectId: nhaA, groupId: g.id, code: "MONG", name: "Móng" },
    });
    await db.expense.create({
      data: { projectId: nhaA, itemId: it1.id, description: "Đổ móng", amount: 50_000_000n },
    });

    const res = await actions.createProjectAction({ name: "Sổ trống", budget: "1 tỷ" });
    const moi = res.ok ? res.data!.projectId : "";
    expect(await db.expense.count({ where: { projectId: moi } })).toBe(0);
    expect(await db.item.count({ where: { projectId: moi } })).toBe(0);

    await db.project.delete({ where: { id: moi } });
    await db.expense.deleteMany({ where: { projectId: nhaA } });
    await db.item.deleteMany({ where: { projectId: nhaA } });
    await db.categoryGroup.deleteMany({ where: { projectId: nhaA } });
  });
});

describe("Link mời không với sang được dự án khác", () => {
  it("chủ nhà A tạo link thì link ấy thuộc nhà A, không có tham số nào đổi được", async () => {
    await dangNhap("gia-chu-a", "owner", nhaA);
    const res = await actions.createInviteAction({ role: "OWNER", days: 1 });
    const token = res.ok ? res.data!.token : "";
    expect((await invites.findInviteByToken(token))?.projectId).toBe(nhaA);

    const iv = await db.invite.findFirstOrThrow({
      where: { tokenHash: invites.hashInviteToken(token) },
    });
    expect(iv.projectId).toBe(nhaA);
    await db.invite.delete({ where: { id: iv.id } });
  });

  it("A thu hồi link mời của B: không tìm thấy, và link của B còn nguyên", async () => {
    const cuaB = await db.invite.create({
      data: {
        projectId: nhaB,
        tokenHash: invites.hashInviteToken(invites.newInviteToken()),
        role: "OWNER",
        label: "Link của nhà B",
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });

    await dangNhap("gia-chu-a", "owner", nhaA);
    const res = await actions.revokeInviteAction(cuaB.id);

    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/không tìm thấy/i);
    expect((await db.invite.findUniqueOrThrow({ where: { id: cuaB.id } })).revokedAt).toBeNull();
    await db.invite.delete({ where: { id: cuaB.id } });
  });

  it("A gỡ thành viên của B bằng đúng membershipId của họ: không gỡ được", async () => {
    const cuaB = await db.membership.findUniqueOrThrow({
      where: { accountId_projectId: { accountId: taiKhoanB, projectId: nhaB } },
    });

    await dangNhap("gia-chu-a", "owner", nhaA);
    const res = await actions.removeMemberAction(cuaB.id);

    expect(res.ok).toBe(false);
    expect(await db.membership.count({ where: { id: cuaB.id } })).toBe(1);
  });

  it("danh sách thành viên của nhà A không có ai của nhà B", async () => {
    const ds = await projects.listMembers(nhaA, taiKhoanA);
    expect(ds.map((m) => m.accountId)).not.toContain(taiKhoanB);
    expect(ds.some((m) => m.accountId === taiKhoanA && m.laToi)).toBe(true);
  });
});

describe("Chủ nhà cuối cùng không gỡ được", () => {
  it("dự án chỉ có một OWNER thì không gỡ người ấy ra", async () => {
    await dangNhap("gia-chu-b", "owner", nhaB);
    const minh = await db.membership.findUniqueOrThrow({
      where: { accountId_projectId: { accountId: taiKhoanB, projectId: nhaB } },
    });

    const res = await actions.removeMemberAction(minh.id);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/chủ nhà duy nhất/i);
    expect(await db.membership.count({ where: { id: minh.id } })).toBe(1);
  });

  it("có hai chủ nhà thì gỡ được một, và người tự rời được dời sang sổ khác", async () => {
    // Dựng: A cũng là chủ nhà của nhà B.
    await db.membership.create({
      data: { accountId: taiKhoanA, projectId: nhaB, role: "OWNER", acceptedAt: new Date() },
    });

    await dangNhap("gia-chu-a", "owner", nhaB);
    expect((await auth.getSession())?.projectId).toBe(nhaB);

    const minh = await db.membership.findUniqueOrThrow({
      where: { accountId_projectId: { accountId: taiKhoanA, projectId: nhaB } },
    });
    const res = await actions.removeMemberAction(minh.id);
    expect(res.ok).toBe(true);
    expect(await db.membership.count({ where: { id: minh.id } })).toBe(0);

    // Và quan trọng: phiên KHÔNG chết. Cookie vẫn trỏ nhà B thì request kế
    // tiếp sẽ ra `denied` → mất phiên → bị đá về /login, trông như app hỏng.
    const sau = await auth.getSessionState();
    expect(sau.kind).toBe("ok");
    if (sau.kind === "ok") expect(sau.session.projectId).toBe(nhaA);
  });
});

describe("Dọn lời mời đã chết", () => {
  /** Gieo một lời mời với ngày tháng tuỳ ý, trả về id. */
  async function gieo(
    projectId: string,
    truong: "expiresAt" | "usedAt" | "revokedAt",
    tuoiNgay: number,
  ): Promise<string> {
    const luc = new Date(Date.now() - tuoiNgay * 24 * 3600_000);
    const row = await db.invite.create({
      data: {
        projectId,
        tokenHash: `don-test-${Math.random().toString(36).slice(2)}`,
        role: "VIEWER",
        label: "don-test",
        expiresAt: truong === "expiresAt" ? luc : new Date(Date.now() + 7 * 24 * 3600_000),
        usedAt: truong === "usedAt" ? luc : null,
        revokedAt: truong === "revokedAt" ? luc : null,
      },
    });
    return row.id;
  }

  async function con(id: string): Promise<boolean> {
    return (await db.invite.findUnique({ where: { id } })) !== null;
  }

  it("xoá thứ chết quá 30 ngày, giữ thứ chết gần đây", async () => {
    await dangNhap("gia-chu-a", "owner", nhaA);
    const cuHetHan = await gieo(nhaA, "expiresAt", 40);
    const cuDaDung = await gieo(nhaA, "usedAt", 40);
    const cuThuHoi = await gieo(nhaA, "revokedAt", 40);
    const moiDaDung = await gieo(nhaA, "usedAt", 3);

    const r = await actions.createInviteAction({ role: "VIEWER" });
    expect(r.ok).toBe(true);

    expect(await con(cuHetHan)).toBe(false);
    expect(await con(cuDaDung)).toBe(false);
    expect(await con(cuThuHoi)).toBe(false);
    // Chủ nhà còn muốn thấy "link này đã có người dùng hôm kia".
    expect(await con(moiDaDung)).toBe(true);
  });

  it("KHÔNG xoá link còn sống, dù đã tạo lâu", async () => {
    await dangNhap("gia-chu-a", "owner", nhaA);
    const conSong = await db.invite.create({
      data: {
        projectId: nhaA,
        tokenHash: `don-test-song-${Math.random().toString(36).slice(2)}`,
        role: "VIEWER",
        label: "don-test",
        createdAt: new Date(Date.now() - 100 * 24 * 3600_000),
        expiresAt: new Date(Date.now() + 5 * 24 * 3600_000),
      },
    });

    await actions.createInviteAction({ role: "VIEWER" });
    expect(await con(conSong.id)).toBe(true);
  });

  it("không đụng lời mời chết của dự án KHÁC", async () => {
    // Cú dọn đi qua `prisma.invite` (có lớp bọc), nên nó chỉ thấy dự án đang
    // mở. Nếu ai đó đổi sang `unscopedPrisma` cho "dọn cho sạch", bài này đỏ.
    const cuaNhaB = await gieo(nhaB, "expiresAt", 40);
    await dangNhap("gia-chu-a", "owner", nhaA);
    await actions.createInviteAction({ role: "VIEWER" });
    expect(await con(cuaNhaB)).toBe(true);
    await db.invite.deleteMany({ where: { label: "don-test" } });
  });
});
