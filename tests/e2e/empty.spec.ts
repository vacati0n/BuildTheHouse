import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { loginAsOwner } from "./helpers";

/**
 * Mục 7 — màn hình lúc chưa có dữ liệu phải nói rõ việc cần làm tiếp, không
 * được trắng trơn, không được lỗi, và không được hiện số rác.
 *
 * Chạy trên một dự án trống hoàn toàn: có tên và ngân sách, chưa có khoản chi,
 * nhóm, hợp đồng hay dòng kế hoạch nào.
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

test.beforeEach(async ({ page }) => {
  await loginAsOwner(page);
});

for (const [name, path] of PAGES) {
  test(`${name} — mở được, không lỗi, có chữ hướng dẫn`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("main")).toBeVisible();

    // Không có khung xương đứng mãi, không có chữ "NaN" hay "undefined".
    const text = await page.getByRole("main").innerText();
    expect(text).not.toMatch(/NaN|undefined|null₫|Infinity/);
    expect(text.trim().length).toBeGreaterThan(20);

    expect(errors).toEqual([]);
  });
}

test("Tổng quan trống: mọi số là 0, không có cảnh báo giả", async ({ page }) => {
  await page.goto("/");

  expect(await page.locator('[data-kpi="Đã chi"]').getAttribute("data-value")).toBe("0");
  expect(await page.locator('[data-kpi="Công nợ"]').getAttribute("data-value")).toBe("0");
  // Ngân sách vẫn là số đã đặt, không phải 0.
  expect(await page.locator('[data-kpi="Ngân sách"]').getAttribute("data-value")).toBe(
    "2500000000",
  );

  await expect(page.getByText("Không có khoản nào chưa có giá")).toBeVisible();
  await expect(page.getByText("Chưa có gì đáng lo")).toBeVisible();
});

test("mỗi trang trống đều chỉ việc cần làm tiếp", async ({ page }) => {
  await page.goto("/expenses");
  await expect(page.getByText(/Chưa có khoản chi/)).toBeVisible();

  await page.goto("/contracts");
  await expect(page.getByText("Chưa có hợp đồng nào")).toBeVisible();

  await page.goto("/plan");
  await expect(page.getByText("Chưa có món nào").first()).toBeVisible();

  await page.goto("/debts");
  await expect(page.getByRole("main")).toContainText(/Chưa|Không/);
});

test("trang trống vẫn đạt AA", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("main")).toBeVisible();

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();

  expect(
    results.violations.flatMap((v) =>
      v.nodes.map((n) => ({ id: v.id, target: n.target.join(" ") })),
    ),
  ).toEqual([]);
});
