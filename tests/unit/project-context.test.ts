import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Chốt chống IDOR: `projectId` nằm trong cookie, và cookie thì do phía người
 * dùng giữ.
 *
 * Cookie có ký, nên nó chứng minh được "chính app phát ra cái này". Nó KHÔNG
 * chứng minh "người cầm nó còn được vào dự án đó". Giữa hai điều ấy là cả một
 * lỗ hổng: đổi một chuỗi trong cookie mà mở được sổ nhà khác là IDOR cổ điển.
 *
 * Bài ở đây hỏi thẳng `resolveProject()`, chứ không hỏi vòng qua trình duyệt:
 * một chốt bảo mật chỉ kiểm được bằng cách bấm tay thì sớm muộn không còn ai
 * kiểm.
 */

let dir = "";
let db: typeof import("@prisma/client").PrismaClient.prototype;
let resolveProject: typeof import("@/lib/auth").resolveProject;
/** Client dùng chung của lib/db — phải ngắt luôn, không thì file .db còn bị giữ. */
let appDb: { $disconnect: () => Promise<void> } | undefined;

/** Dựng sẵn hai nhà và hai người. */
let nhaA = "";
let nhaB = "";
let taiKhoanA = "";

const ISSUER = "keycloak";

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "qlxn-ctx-"));
  const url = `file:${join(dir, "ctx.db").replace(/\\/g, "/")}`;
  execFileSync(
    process.execPath,
    [join("node_modules", "prisma/build/index.js"), "db", "push", "--skip-generate"],
    { env: { ...process.env, DATABASE_URL: url }, stdio: "ignore" },
  );

  // Đặt DATABASE_URL TRƯỚC khi nạp lib/db: client gắn vào url lúc import.
  process.env.DATABASE_URL = url;
  process.env.KEYCLOAK_ISSUER = ISSUER;
  const { PrismaClient } = await import("@prisma/client");
  db = new PrismaClient({ datasources: { db: { url } } });
  ({ resolveProject } = await import("@/lib/auth"));
  ({ unscopedPrisma: appDb } = await import("@/lib/db"));

  const a = await db.project.create({ data: { name: "Nhà A", budget: 1n } });
  const b = await db.project.create({ data: { name: "Nhà B", budget: 1n } });
  nhaA = a.id;
  nhaB = b.id;

  const acc = await db.account.create({ data: { issuer: ISSUER, subject: "gia-chu-a" } });
  taiKhoanA = acc.id;
  await db.membership.create({ data: { accountId: acc.id, projectId: nhaA, role: "OWNER" } });

  const accB = await db.account.create({ data: { issuer: ISSUER, subject: "gia-chu-b" } });
  await db.membership.create({ data: { accountId: accB.id, projectId: nhaB, role: "OWNER" } });
}, 180_000);

afterAll(async () => {
  await db?.$disconnect();
  await appDb?.$disconnect();
  // Windows đôi khi vẫn giữ file .db một nhịp sau khi ngắt kết nối. Dọn được
  // thì dọn; không dọn được cũng đừng làm đỏ một bài kiểm đã chạy xong.
  try {
    if (dir) rmSync(dir, { recursive: true, force: true });
  } catch {
    /* thư mục tạm, hệ điều hành sẽ lo */
  }
});

describe("Cookie chỉ là một LỜI ĐỀ NGHỊ, Membership mới là câu trả lời", () => {
  it("không có gợi ý trong cookie thì mở dự án của chính mình", async () => {
    const open = await resolveProject("owner", "sid-1", "gia-chu-a", undefined);
    expect(open).toEqual({ projectId: nhaA, role: "owner" });
  });

  it("cookie trỏ đúng dự án của mình thì mở được", async () => {
    const open = await resolveProject("owner", "sid-1", "gia-chu-a", nhaA);
    expect(open?.projectId).toBe(nhaA);
  });

  it("SỬA cookie trỏ sang nhà người khác thì KHÔNG mở được", async () => {
    // Đây là bài quan trọng nhất của cả file.
    const open = await resolveProject("owner", "sid-1", "gia-chu-a", nhaB);
    expect(open).toBeNull();
  });

  it("và cũng không lặng lẽ tụt về dự án của chính họ", async () => {
    // Trả về nhà A ở đây thì nghe có vẻ "thân thiện", nhưng nó dạy người ta
    // rằng sửa cookie chẳng mất gì. Mất phiên là câu trả lời đúng.
    const open = await resolveProject("owner", "sid-1", "gia-chu-a", nhaB);
    expect(open?.projectId).not.toBe(nhaA);
  });

  it("cookie trỏ tới một dự án không tồn tại cũng không mở được", async () => {
    expect(await resolveProject("owner", "sid-1", "gia-chu-a", "khong-co-that")).toBeNull();
  });

  it("thu hồi Membership là mất phiên ở request kế tiếp", async () => {
    await db.membership.deleteMany({ where: { accountId: taiKhoanA, projectId: nhaA } });
    expect(await resolveProject("owner", "sid-1", "gia-chu-a", nhaA)).toBeNull();
    // Có hai dự án nên luật cấp-dự-án-đầu-tiên không bật: họ phải được mời lại.
    expect(await resolveProject("owner", "sid-1", "gia-chu-a", undefined)).toBeNull();
    await db.membership.create({
      data: { accountId: taiKhoanA, projectId: nhaA, role: "OWNER" },
    });
  });
});

describe("Hai cổng, qua cả hai mới vào được", () => {
  it("Keycloak nói owner nhưng Membership nói VIEWER → chỉ xem", async () => {
    await db.membership.updateMany({
      where: { accountId: taiKhoanA, projectId: nhaA },
      data: { role: "VIEWER" },
    });
    const open = await resolveProject("owner", "sid-1", "gia-chu-a", nhaA);
    expect(open).toEqual({ projectId: nhaA, role: "viewer" });
  });

  it("Membership nói OWNER nhưng Keycloak nói viewer → vẫn chỉ xem", async () => {
    await db.membership.updateMany({
      where: { accountId: taiKhoanA, projectId: nhaA },
      data: { role: "OWNER" },
    });
    const open = await resolveProject("viewer", "sid-1", "gia-chu-a", nhaA);
    expect(open).toEqual({ projectId: nhaA, role: "viewer" });
  });

  it("vai trò lạ trong Membership thì không cho vào, không đoán", async () => {
    await db.membership.updateMany({
      where: { accountId: taiKhoanA, projectId: nhaA },
      data: { role: "ADMIN_GI_DO" },
    });
    expect(await resolveProject("owner", "sid-1", "gia-chu-a", nhaA)).toBeNull();
    await db.membership.updateMany({
      where: { accountId: taiKhoanA, projectId: nhaA },
      data: { role: "OWNER" },
    });
  });
});

describe("Người lạ", () => {
  it("chưa có Membership, mà database có hai dự án → không vào được nhà nào", async () => {
    expect(await resolveProject("owner", "sid-9", "nguoi-la", undefined)).toBeNull();
  });

  it("phiên Keycloak thiếu tên người dùng thì không dựng được danh tính", async () => {
    expect(await resolveProject("owner", "sid-9", undefined, undefined)).toBeNull();
  });

  it("`sub` giống nhau ở hai nhà cung cấp là hai người khác nhau", async () => {
    // Account khoá theo (issuer, subject) chứ không theo mình `subject`.
    const khac = await resolveProject("owner", "sid-1", "gia-chu-a", nhaA);
    expect(khac?.projectId).toBe(nhaA);
    process.env.KEYCLOAK_ISSUER = "entra-gia-dinh";
    try {
      expect(await resolveProject("owner", "sid-1", "gia-chu-a", nhaA)).toBeNull();
    } finally {
      process.env.KEYCLOAK_ISSUER = ISSUER;
    }
  });
});

describe("Cấp dự án đầu tiên — luật chỉ chạy khi có ĐÚNG MỘT dự án", () => {
  it("một dự án thì người mới được cấp Membership, giữ nguyên hành vi cũ", async () => {
    // Dọn về đúng một nhà.
    await db.project.deleteMany({ where: { id: nhaB } });

    const open = await resolveProject("owner", "sid-7", "nguoi-moi", undefined);
    expect(open).toEqual({ projectId: nhaA, role: "owner" });

    const m = await db.membership.findFirst({
      where: { account: { subject: "nguoi-moi" } },
      select: { role: true, projectId: true, acceptedAt: true },
    });
    expect(m).toMatchObject({ role: "OWNER", projectId: nhaA });
    expect(m?.acceptedAt).not.toBeNull();
  });

  it("vai trò realm là viewer thì Membership cấp ra cũng chỉ là VIEWER", async () => {
    const open = await resolveProject("viewer", "sid-8", "nguoi-moi-2", undefined);
    expect(open).toEqual({ projectId: nhaA, role: "viewer" });
    const m = await db.membership.findFirst({
      where: { account: { subject: "nguoi-moi-2" } },
      select: { role: true },
    });
    expect(m?.role).toBe("VIEWER");
  });

  it("có dự án thứ hai là luật tự tắt, không cần ai nhớ sửa chỗ này", async () => {
    const them = await db.project.create({ data: { name: "Nhà C", budget: 1n } });
    expect(await resolveProject("owner", "sid-10", "nguoi-moi-3", undefined)).toBeNull();
    await db.project.deleteMany({ where: { id: them.id } });
  });
});

describe("Cửa mật khẩu OWNER_PASSWORD", () => {
  it("đi chung một đường kiểm Membership, dưới danh tính local/owner", async () => {
    const open = await resolveProject("owner", undefined, undefined, undefined);
    expect(open).toEqual({ projectId: nhaA, role: "owner" });
    const acc = await db.account.findUnique({
      where: { issuer_subject: { issuer: "local", subject: "owner" } },
    });
    expect(acc).not.toBeNull();
  });
});
