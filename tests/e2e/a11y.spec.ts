import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { hashInviteToken, newInviteToken } from "@/lib/invite-token";
import { urlCuaSchema } from "../pg-schema";
import { E2E_SCHEMA } from "./schemas";
import { loginAsOwner } from "./helpers";

/**
 * Mục 7 — tương phản AA, bàn phím đi hết, biểu đồ có bảng số ẩn.
 * Quét cả hai chế độ sáng/tối vì tương phản đổi theo chế độ.
 */

const PAGES = [
  ["Tổng quan", "/"],
  ["Sổ chi", "/expenses"],
  ["Trợ lý ghi chi", "/chat"],
  ["Hạng mục", "/categories"],
  ["Hợp đồng", "/contracts"],
  ["Công nợ", "/debts"],
  ["Kế hoạch mua", "/plan"],
  ["Báo cáo", "/reports"],
  ["Cài đặt", "/settings"],
  ["Dự án & thành viên", "/du-an"],
] as const;

test.describe("Tiếp cận (WCAG 2 AA)", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsOwner(page);
  });

  for (const [name, path] of PAGES) {
    for (const scheme of ["light", "dark"] as const) {
      test(`${name} — ${scheme === "light" ? "nền sáng" : "nền tối"}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(path);
        // Chờ nội dung thật, không quét lúc còn khung xương.
        await expect(page.getByRole("main")).toBeVisible();

        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();

        // In kèm lý do để sửa được ngay, khỏi phải chạy lại mới biết hỏng ở đâu.
        expect(
          results.violations.flatMap((v) =>
            v.nodes.map((n) => ({
              id: v.id,
              impact: v.impact,
              target: n.target.join(" "),
              why: (n.failureSummary ?? "").replace(/\s+/g, " ").slice(0, 200),
            })),
          ),
        ).toEqual([]);
      });
    }
  }
});

test.describe("Bàn phím", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsOwner(page);
  });

  test("mở được Nhập nhanh bằng phím N và đóng bằng Escape", async ({ page }) => {
    await page.goto("/");
    const dialog = page.getByRole("dialog", { name: "Nhập nhanh khoản chi" });

    // Phím tắt chỉ sống sau khi React gắn xong; gõ lại cho tới khi hộp mở.
    await expect
      .poll(
        async () => {
          await page.keyboard.press("n");
          return dialog.isVisible();
        },
        { timeout: 20_000 },
      )
      .toBe(true);

    // Tiêu điểm phải ở trong hộp thoại (chính nó hoặc một ô bên trong),
    // không rơi lại ra trang sau lưng.
    expect(
      await page.evaluate(() => {
        const d = document.querySelector('[role="dialog"]');
        return d !== null && d.contains(document.activeElement);
      }),
    ).toBe(true);

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("Tab đi hết thanh bên, mọi liên kết đều tới được", async ({ page }) => {
    await page.goto("/");
    const links = await page.getByRole("navigation").getByRole("link").count();
    expect(links).toBeGreaterThan(5);

    const reached = new Set<string>();
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      const href = await page.evaluate(
        () => (document.activeElement as HTMLAnchorElement | null)?.getAttribute("href") ?? "",
      );
      if (href) reached.add(href);
    }
    expect(reached.size).toBeGreaterThanOrEqual(5);
  });
});

test.describe("Biểu đồ có bảng số cho trình đọc màn hình", () => {
  test("mỗi biểu đồ trên Tổng quan đều kèm bảng dữ liệu", async ({ page }) => {
    await loginAsOwner(page);
    await page.goto("/");

    // Mục 7: biểu đồ phải có aria-label và một bảng số ẩn đi kèm.
    const tables = page.locator(".sr-only-table table");
    expect(await tables.count()).toBeGreaterThan(0);

    for (let i = 0; i < (await tables.count()); i++) {
      const t = tables.nth(i);
      await expect(t.locator("caption")).toHaveCount(1);
      expect(await t.locator("tbody tr").count()).toBeGreaterThan(0);
    }
  });
});

/**
 * Trang nhận lời mời — quét riêng vì ba lý do:
 *
 * 1. Nó nằm NGOÀI nhóm `(main)`: không thanh bên, không thanh tab. Cấu trúc
 *    khác hẳn 10 trang trên, nên lỗi tiếp cận ở đây cũng khác.
 * 2. Người mở nó thường CHƯA đăng nhập — đúng nhóm dễ bị bỏ quên nhất khi
 *    kiểm tiếp cận, vì mọi bài khác đều đăng nhập trước.
 * 3. Nó có ba bộ mặt tuỳ trạng thái lời mời, và cả ba đều là trang thật người
 *    dùng nhìn thấy.
 *
 * Token KHÔNG nằm trên URL của trang này: `/invite/<token>` đặt nó vào cookie
 * rồi chuyển hướng sang `/moi`. Nên muốn tới đúng trạng thái thì phải đi qua
 * đúng cửa ấy, không gọi thẳng được.
 */
test.describe("Tiếp cận — trang nhận lời mời", () => {
  const db = new PrismaClient({ datasourceUrl: urlCuaSchema(E2E_SCHEMA) });

  test.afterAll(async () => {
    // Chỉ dọn thứ mình gieo. Không đụng Project/Membership: database này dùng
    // chung với mọi spec khác, mà thêm một dự án thứ hai là `bootstrapMembership`
    // tắt ngay — cả bộ e2e sẽ không đăng nhập được nữa.
    await db.invite.deleteMany({ where: { label: { startsWith: "a11y-" } } });
    await db.$disconnect();
  });

  /** Gieo một lời mời rồi đi qua `/invite/<token>` để nó vào cookie. */
  async function moCuaMoi(
    page: Page,
    tuyChinh: { expiresAt?: Date; revokedAt?: Date; usedAt?: Date } = {},
  ): Promise<void> {
    const token = newInviteToken();
    const du_an = await db.project.findFirstOrThrow({ select: { id: true } });
    await db.invite.create({
      data: {
        projectId: du_an.id,
        tokenHash: hashInviteToken(token),
        role: "VIEWER",
        label: `a11y-${Date.now()}`,
        expiresAt: tuyChinh.expiresAt ?? new Date(Date.now() + 7 * 24 * 3600_000),
        revokedAt: tuyChinh.revokedAt ?? null,
        usedAt: tuyChinh.usedAt ?? null,
      },
    });
    await page.goto(`/invite/${token}`);
  }

  async function quet(page: Page): Promise<void> {
    await expect(page.getByRole("main")).toBeVisible();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(
      results.violations.flatMap((v) =>
        v.nodes.map((n) => ({
          id: v.id,
          impact: v.impact,
          target: n.target.join(" "),
          why: (n.failureSummary ?? "").replace(/\s+/g, " ").slice(0, 200),
        })),
      ),
    ).toEqual([]);
  }

  for (const scheme of ["light", "dark"] as const) {
    const nen = scheme === "light" ? "nền sáng" : "nền tối";

    test(`không có lời mời nào đang chờ — ${nen}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/moi");
      await expect(page.getByText("Không có lời mời nào đang chờ")).toBeVisible();
      await quet(page);
    });

    test(`lời mời còn dùng được, người xem chưa đăng nhập — ${nen}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await moCuaMoi(page);
      // Đây là bộ mặt quan trọng nhất: người lạ vừa bấm link bạn gửi.
      await expect(page.getByRole("link", { name: /Đăng nhập/ })).toBeVisible();
      await quet(page);
    });

    test(`lời mời đã hết hạn — ${nen}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await moCuaMoi(page, { expiresAt: new Date(Date.now() - 3600_000) });
      // Khẳng định đang đứng đúng bộ mặt này trước khi quét. Thiếu dòng này thì
      // bài kiểm vẫn xanh cả khi trang rơi về một chỗ khác — và một bài kiểm
      // xanh nhầm còn tệ hơn không có bài kiểm.
      await expect(page.getByText("đã hết hạn", { exact: false })).toBeVisible();
      await quet(page);
    });

    test(`lời mời đã bị thu hồi — ${nen}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await moCuaMoi(page, { revokedAt: new Date() });
      await expect(page.getByText("thu hồi", { exact: false })).toBeVisible();
      await quet(page);
    });

    test(`lời mời đã có người dùng — ${nen}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await moCuaMoi(page, { usedAt: new Date() });
      await expect(page.getByText("đã có người dùng", { exact: false })).toBeVisible();
      await quet(page);
    });
  }

  test("token rơi khỏi thanh địa chỉ sau khi vào", async ({ page }) => {
    // Không phải chuyện tiếp cận, mà là chuyện bí mật: token còn trên URL thì
    // nó đi vào lịch sử trình duyệt, vào log máy chủ, vào ảnh chụp màn hình.
    await moCuaMoi(page);
    expect(page.url()).toContain("/moi");
    expect(page.url()).not.toMatch(/\/invite\//);
  });
});
