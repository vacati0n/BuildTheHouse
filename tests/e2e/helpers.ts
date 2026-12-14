import { expect, type Page } from "@playwright/test";

export const OWNER_PASSWORD = "e2e-mat-khau";

/** Đăng nhập với tư cách chủ nhà. */
export async function loginAsOwner(page: Page): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Mật khẩu").fill(OWNER_PASSWORD);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page).toHaveURL("/");
}

/**
 * Đọc một con số tiền từ màn hình.
 * Số hiển thị dạng "2.243.690.810 ₫"; trả về đồng (bigint) để so sánh chính xác,
 * không bao giờ dùng số thực.
 */
export function parseVnd(text: string): bigint {
  const m = /-?[\d.]+/.exec(text.replace(/\s/g, ""));
  if (!m) throw new Error(`Không đọc được số tiền từ "${text}"`);
  const digits = m[0].replace(/\./g, "");
  return BigInt(digits);
}

/**
 * Giá trị đầy đủ của một thẻ KPI trên dashboard.
 * Đọc từ data-value nên không phụ thuộc số rút gọn hay hiệu ứng đếm lên.
 */
export async function kpiValue(page: Page, label: string): Promise<bigint> {
  const card = page.locator(`[data-kpi="${label}"]`);
  await expect(card).toBeVisible();
  const raw = await card.getAttribute("data-value");
  if (raw === null) throw new Error(`Thẻ KPI "${label}" không có data-value`);
  return BigInt(raw);
}

/** Chờ cho tới khi thẻ KPI đổi sang một giá trị khác giá trị cũ. */
export async function waitForKpiChange(
  page: Page,
  label: string,
  previous: bigint,
): Promise<bigint> {
  await expect
    .poll(async () => (await kpiValue(page, label)).toString(), { timeout: 20_000 })
    .not.toBe(previous.toString());
  return kpiValue(page, label);
}

/**
 * Đóng hộp Nhập nhanh sau khi lưu.
 *
 * Lưu xong, hộp có thể hiện bảng "món này có trong Kế hoạch mua" — bảng đó tải
 * sau một nhịp, nên phải chờ: hoặc hộp tự đóng, hoặc nút "Bỏ qua" hiện ra.
 */
export async function closeQuickAdd(page: Page): Promise<void> {
  const dialog = page.getByRole("dialog", { name: "Nhập nhanh khoản chi" });
  const skip = dialog.getByRole("button", { name: "Bỏ qua" });

  await expect
    .poll(async () => (await skip.count()) > 0 || !(await dialog.isVisible()), {
      timeout: 20_000,
    })
    .toBe(true);

  if (await skip.isVisible().catch(() => false)) await skip.click();
  await expect(dialog).toBeHidden();
}

/** Tổng "còn phải mua" trên trang Kế hoạch mua (đã gồm dự phòng). */
export async function planTotal(page: Page, level: "mid" | "saving"): Promise<bigint> {
  const el = page.locator(`[data-plan-total="${level}"]`);
  await expect(el).toBeVisible();
  const raw = await el.getAttribute("data-value");
  if (raw === null) throw new Error("Thiếu data-value ở tổng kế hoạch");
  return BigInt(raw);
}
