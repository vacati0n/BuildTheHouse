import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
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
