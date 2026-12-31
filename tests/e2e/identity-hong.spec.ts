import { PrismaClient } from "@prisma/client";
import { expect, test } from "@playwright/test";
import { CUA_SAU_PASSWORD, HONG_DB_URL } from "./identity-env";
import { oBaoLoi } from "./identity-helpers";

/**
 * Cửa sau `OWNER_PASSWORD` khi XayNha.Identity.Api KHÔNG gọi tới được.
 *
 * Máy chủ của nhóm này khai `IDENTITY_URL` trỏ vào một cổng không có ai nghe,
 * nên mọi lời gọi đăng nhập đều hỏng ở tầng kết nối. Đó là cả mục đích: nhóm
 * này KHÔNG cần Docker, không cần .NET, không cần gì cả, nên nó chạy ở mọi
 * máy và trong CI — khác hẳn identity.spec.ts vốn tự bỏ qua khi thiếu backend.
 *
 * Vì sao phải có nó: app này được dùng thật hằng ngày, và cửa sau là thứ duy
 * nhất cứu chủ nhà khi tầng xác thực hỏng. Một cửa thoát hiểm không ai thử
 * bao giờ là một cửa thoát hiểm đã khoá.
 *
 * Nửa kia của cặp — cửa sau phải ĐÓNG khi Identity còn trả lời — nằm ở bài 2
 * của identity.spec.ts, dùng CHUNG đúng mật khẩu này. Tách mật khẩu ra hai
 * giá trị thì bài kia vẫn xanh kể cả khi cửa sau mở toang.
 */

const db = new PrismaClient({ datasourceUrl: HONG_DB_URL });

test.describe.configure({ mode: "serial" });

test.beforeEach(async () => {
  await db.authSession.deleteMany({});
});

test.afterAll(async () => {
  await db.$disconnect();
});

test("1 — Identity chết thì trang đăng nhập vẫn mở, vẫn có ô email và ô mật khẩu", async ({
  page,
}) => {
  await page.goto("/login");

  // Trang đăng nhập KHÔNG được chết theo Identity. Nó là chỗ duy nhất chủ nhà
  // còn gõ được mật khẩu cứu hộ vào.
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByLabel("Mật khẩu")).toBeVisible();
});

test("2 — mật khẩu sai vẫn bị từ chối, và trang nói rõ Identity không gọi được", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("ai-do@xaynha.local");
  await page.getByLabel("Mật khẩu").fill("khong-phai-mat-khau-nao-ca");
  await page.getByRole("button", { name: "Đăng nhập" }).click();

  await page.waitForURL(/loi=khong-ket-noi/);
  // Nói đúng cái đang hỏng. Báo "sai mật khẩu" ở đây là đẩy chủ nhà đi gõ lại
  // mật khẩu đúng hàng chục lần trong lúc thứ hỏng nằm ở chỗ khác hẳn.
  await expect(oBaoLoi(page)).toContainText(/Identity/);
  await expect(page.locator('[data-kpi="Đã chi"]')).toHaveCount(0);
});

test("3 — đúng OWNER_PASSWORD thì cửa sau MỞ và chủ nhà vào được sổ", async ({ page }) => {
  await page.goto("/login");
  // Email không quan trọng ở nhánh này: cửa sau chỉ so mật khẩu, vì
  // `OWNER_PASSWORD` không gắn với tài khoản nào cả — nó là một mật khẩu duy
  // nhất của một ngôi nhà duy nhất.
  await page.getByLabel("Email").fill("chunha@xaynha.local");
  await page.getByLabel("Mật khẩu").fill(CUA_SAU_PASSWORD);
  await page.getByRole("button", { name: "Đăng nhập" }).click();

  await page.waitForURL("/");
  await expect(page.locator('[data-kpi="Đã chi"]')).toBeVisible();
  // Và vào với quyền SỬA: cứu hộ mà chỉ xem được thì không cứu được gì.
  await expect(page.getByRole("button", { name: /Thêm khoản chi/ })).toBeVisible();
});

test("4 — phiên vào bằng cửa sau KHÔNG có dòng AuthSession nào", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("chunha@xaynha.local");
  await page.getByLabel("Mật khẩu").fill(CUA_SAU_PASSWORD);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await page.waitForURL("/");

  // Cửa sau không đi qua Identity nên không có token nào để cất. Nếu một dòng
  // xuất hiện ở đây thì nghĩa là có ai đó đã nhét token giả vào database để
  // "cho đồng bộ" — và cái token giả ấy sẽ được đem đi gọi backend thật.
  expect(await db.authSession.count()).toBe(0);
});

test("5 — sai quá nhiều lần thì bị tạm khoá, và khoá kiểm TRƯỚC khi so mật khẩu", async ({
  page,
}) => {
  // Trần là 8 lần trong một cửa sổ 15 phút (lib/login-guard.ts).
  //
  // Bài này phải ở CUỐI file: khoá sống trong bộ nhớ của tiến trình máy chủ
  // và còn hiệu lực 15 phút, nên mọi bài cần đăng nhập được phải chạy xong
  // trước nó.
  test.setTimeout(120_000);

  for (let i = 0; i < 8; i++) {
    await page.goto("/login");
    await page.getByLabel("Email").fill("ai-do@xaynha.local");
    await page.getByLabel("Mật khẩu").fill(`sai-lan-${i}`);
    await page.getByRole("button", { name: "Đăng nhập" }).click();
    await page.waitForURL(/loi=/);
  }

  // Và bây giờ gõ mật khẩu ĐÚNG. Vẫn phải bị từ chối.
  //
  // Đây mới là cả bài kiểm thử. Nếu ai đó dời lời gọi `kiemTruocKhiThu()`
  // xuống sau bước so mật khẩu thì màn hình vẫn hiện "tạm khoá" cho mật khẩu
  // sai — bài này vẫn xanh — nhưng người gõ đúng lại vào được, tức là khoá
  // chẳng chặn gì ngoài những người vốn đã bị chặn. Tệ hơn: thời gian đáp của
  // lần thử lúc đang khoá lúc đó nói cho kẻ dò biết nó đoán trúng hay chưa.
  await page.goto("/login");
  await page.getByLabel("Email").fill("chunha@xaynha.local");
  await page.getByLabel("Mật khẩu").fill(CUA_SAU_PASSWORD);
  await page.getByRole("button", { name: "Đăng nhập" }).click();

  await page.waitForURL(/error=khoa/);
  await expect(oBaoLoi(page)).toContainText(/tạm khoá/);
  await expect(page.locator('[data-kpi="Đã chi"]')).toHaveCount(0);
});
