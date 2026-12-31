import { PrismaClient } from "@prisma/client";
import { expect, type Page } from "@playwright/test";
import { KC_DB_URL, readReady } from "./keycloak-env";

/**
 * Nhìn thẳng vào database của máy chủ kiểm thử.
 *
 * Phiên đăng nhập là thứ không hiện lên màn hình: không có chỗ nào trong giao
 * diện nói "token của bạn hết hạn lúc 13:18" hay "phiên đã bị xoá". Mà đó lại
 * đúng là chỗ hai lỗi nặng nhất đã nằm. Nên vài kịch bản ở đây mở database ra
 * xem, thay vì chỉ tin vào những gì trang hiển thị.
 */
export const db = new PrismaClient({ datasourceUrl: KC_DB_URL });

export const kc = readReady();

/** Điền form đăng nhập của chính Keycloak (không phải trang của app). */
export async function fillKeycloakForm(page: Page, user: string, pass: string): Promise<void> {
  await expect(page.locator("#username")).toBeVisible();
  await page.locator("#username").fill(user);
  await page.locator("#password").fill(pass);
  await page.locator("#kc-login, input[type=submit]").first().click();
}

/** Trang đăng nhập của app → Keycloak → quay về trang chủ. */
export async function loginViaKeycloak(page: Page, who: "owner" | "viewer"): Promise<void> {
  const [user, pass] =
    who === "owner" ? [kc.ownerUser, kc.ownerPassword] : [kc.viewerUser, kc.viewerPassword];

  await page.goto("/login");
  await page.getByRole("link", { name: /Đăng nhập bằng Keycloak/ }).click();
  await page.waitForURL(/localhost:8080/);
  await fillKeycloakForm(page, user, pass);
  await page.waitForURL("/");
}

/** Dòng phiên mới nhất trong database, hoặc null nếu chưa có phiên nào. */
export async function phienMoiNhat() {
  return db.authSession.findFirst({ orderBy: { createdAt: "desc" } });
}

/** Xoá sạch phiên, để mỗi kịch bản bắt đầu từ cùng một chỗ. */
export async function xoaHetPhien(): Promise<void> {
  await db.authSession.deleteMany({});
}
