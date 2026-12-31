import { PrismaClient } from "@prisma/client";
import { expect, type Page } from "@playwright/test";
import { ID_DB_URL, choPhepGoiCuaDangNhap, readReady } from "./identity-env";

/**
 * Nhìn thẳng vào database của máy chủ kiểm thử.
 *
 * Phiên đăng nhập là thứ không hiện lên màn hình: không có chỗ nào trong giao
 * diện nói "token của bạn hết hạn lúc 13:18" hay "phiên đã bị xoá". Mà đó lại
 * đúng là chỗ hai lỗi nặng nhất đã nằm. Nên vài kịch bản ở đây mở database ra
 * xem, thay vì chỉ tin vào những gì trang hiển thị.
 */
export const db = new PrismaClient({ datasourceUrl: ID_DB_URL });

export const id = readReady();

/**
 * Điền form đăng nhập của CHÍNH APP.
 *
 * Khác hẳn thời Keycloak: không còn cú chuyển hướng nào sang trang của nhà
 * cung cấp, vì Identity không có trang nào cả — nó chỉ nhận POST JSON. Form
 * nằm ngay tại `/login`.
 */
export async function dienFormDangNhap(page: Page, email: string, pass: string): Promise<void> {
  await expect(page.getByLabel("Email")).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mật khẩu").fill(pass);
  // Bấm nút này làm máy chủ Next gọi POST /identity/dang-nhap, tức là tiêu
  // một suất của bộ giới hạn tần suất bên Identity. Xin suất trước khi bấm.
  await choPhepGoiCuaDangNhap();
  await page.getByRole("button", { name: "Đăng nhập" }).click();
}

/** Trang đăng nhập của app → thẳng về trang chủ, không qua đâu cả. */
export async function dangNhapWeb(page: Page, who: "owner" | "viewer"): Promise<void> {
  const [email, pass] =
    who === "owner" ? [id.ownerEmail, id.ownerPassword] : [id.viewerEmail, id.viewerPassword];

  await page.goto("/login");
  await dienFormDangNhap(page, email, pass);
  await page.waitForURL("/");
}

/**
 * Ô báo lỗi của trang đăng nhập.
 *
 * `getByRole("alert")` không dùng được: Next.js nhét sẵn một
 * `<div role="alert" id="__next-route-announcer__">` vào mọi trang để đọc tên
 * trang cho trình đọc màn hình, nên locator ấy luôn khớp hai phần tử và
 * Playwright dừng ở "strict mode violation" — một lỗi chẳng liên quan gì tới
 * thứ đang kiểm.
 */
export function oBaoLoi(page: Page) {
  return page.locator('p[role="alert"]').first();
}

/** Dòng phiên mới nhất trong database, hoặc null nếu chưa có phiên nào. */
export async function phienMoiNhat() {
  return db.authSession.findFirst({ orderBy: { createdAt: "desc" } });
}

/** Xoá sạch phiên, để mỗi kịch bản bắt đầu từ cùng một chỗ. */
export async function xoaHetPhien(): Promise<void> {
  await db.authSession.deleteMany({});
}

/** Điền form đăng ký của app, và xin suất tần suất y như lúc đăng nhập. */
export async function dienFormDangKy(page: Page, email: string, pass: string): Promise<void> {
  await expect(page.getByLabel("Email")).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mật khẩu").fill(pass);
  await choPhepGoiCuaDangNhap();
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
}

/** Refresh token còn đổi được không — hỏi thẳng Identity. */
export async function conDoiDuoc(refreshToken: string): Promise<boolean> {
  const res = await fetch(`${id.identityUrl}/identity/lam-moi`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ refreshToken }),
    signal: AbortSignal.timeout(10_000),
  });
  return res.ok;
}
