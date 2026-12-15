import { expect, test } from "@playwright/test";
import { db, fillKeycloakForm, kc, loginViaKeycloak, phienMoiNhat, xoaHetPhien } from "./keycloak-helpers";

/**
 * Luồng đăng nhập Keycloak, chạy trên máy chủ Keycloak thật.
 *
 * Khác hẳn các spec còn lại: những spec kia cố tình TẮT Keycloak để không phụ
 * thuộc Docker; spec này là chỗ duy nhất BẬT nó lên. Không có Keycloak thì cả
 * nhóm tự bỏ qua kèm lý do, chứ không báo đỏ — một bài kiểm thử báo đỏ vì máy
 * chưa chạy Docker sẽ bị người ta học cách phớt lờ, rồi phớt lờ luôn cả lúc nó
 * đỏ thật.
 */

test.describe.configure({ mode: "serial" });

test.skip(!kc.ok, `Keycloak chưa sẵn sàng: ${kc.reason ?? ""}`);

test.beforeEach(async () => {
  await xoaHetPhien();
});

test.afterAll(async () => {
  await db.$disconnect();
});

// --- cửa vào -----------------------------------------------------------------

test("1 — bật Keycloak thì trang đăng nhập chỉ còn một cửa, không có ô mật khẩu", async ({
  page,
}) => {
  await page.goto("/login");

  await expect(page.getByRole("link", { name: /Đăng nhập bằng Keycloak/ })).toBeVisible();
  // Máy chủ này không đặt OWNER_PASSWORD. Nếu ô mật khẩu vẫn hiện thì nghĩa là
  // còn một cửa sau mở toang mà không ai canh.
  await expect(page.getByLabel("Mật khẩu")).toHaveCount(0);
});

test("2 — địa chỉ chuyển sang Keycloak dùng PKCE S256 và không để lộ verifier", async ({
  page,
}) => {
  const res = await page.request.get("/login/keycloak", { maxRedirects: 0 });
  expect(res.status()).toBe(307);

  const diaChi = new URL(res.headers()["location"]!);
  expect(diaChi.origin + diaChi.pathname).toBe(
    "http://localhost:8080/realms/xaynha/protocol/openid-connect/auth",
  );
  expect(diaChi.searchParams.get("client_id")).toBe(kc.clientId);
  expect(diaChi.searchParams.get("response_type")).toBe("code");
  expect(diaChi.searchParams.get("redirect_uri")).toBe(
    "http://localhost:3102/api/auth/callback",
  );
  expect(diaChi.searchParams.get("code_challenge_method")).toBe("S256");
  expect(diaChi.searchParams.get("code_challenge")).toBeTruthy();

  const cookies = await page.context().cookies();
  const verifier = cookies.find((c) => c.name === "qlxn_oidc_verifier");
  const state = cookies.find((c) => c.name === "qlxn_oidc_state");

  expect(verifier?.httpOnly, "verifier phải HttpOnly, không thì script đọc được").toBe(true);
  expect(state?.httpOnly).toBe(true);
  expect(diaChi.searchParams.get("state")).toBe(state!.value);

  // Cái bẫy của PKCE: gửi nhầm verifier thay vì challenge thì toàn bộ cơ chế
  // thành vô nghĩa, mà bề ngoài vẫn đăng nhập được bình thường.
  expect(res.headers()["location"]).not.toContain(verifier!.value);
  expect(diaChi.searchParams.get("code_challenge")).not.toBe(verifier!.value);
});

// --- đăng nhập và vai trò ----------------------------------------------------

test("3 — chủ nhà đăng nhập được, phiên ghi đúng vai trò owner và sửa được dữ liệu", async ({
  page,
}) => {
  await loginViaKeycloak(page, "owner");

  await expect(page.locator('[data-kpi="Đã chi"]')).toBeVisible();

  const phien = await phienMoiNhat();
  expect(phien?.username).toBe(kc.ownerUser);
  expect(phien?.roles).toBe("owner");
  expect(phien!.expiresAt.getTime()).toBeGreaterThan(Date.now());

  // Chủ nhà thì có quyền ghi: nút thêm khoản chi phải có mặt.
  await expect(page.getByRole("button", { name: /Thêm khoản chi/ })).toBeVisible();
  await expect(page.locator("text=chỉ có quyền xem")).toHaveCount(0);
});

test("4 — tài khoản chỉ xem bị chặn sửa, và không bị nhầm là link chia sẻ", async ({ page }) => {
  await loginViaKeycloak(page, "viewer");

  const phien = await phienMoiNhat();
  expect(phien?.username).toBe(kc.viewerUser);
  expect(phien?.roles).toBe("viewer");

  await expect(page.getByText(`Tài khoản ${kc.viewerUser} chỉ có quyền xem`)).toBeVisible();
  // Người này đăng nhập đàng hoàng bằng Keycloak. Gọi họ là "khách qua link
  // chia sẻ" rồi mời bấm nút thoát link là sai cả hai vế.
  await expect(page.getByText("Bạn đang xem qua link chia sẻ")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Thêm khoản chi/ })).toHaveCount(0);
});

// --- từ chối những thứ không hợp lệ ------------------------------------------

test("5 — state không khớp thì bị từ chối và không có phiên nào được mở", async ({ page }) => {
  // Lấy cookie state thật trước, để đây đúng là một cú CSRF chứ không phải
  // trường hợp tầm thường "chẳng có cookie nào".
  await page.request.get("/login/keycloak", { maxRedirects: 0 });
  const truoc = await page.context().cookies();
  expect(truoc.some((c) => c.name === "qlxn_oidc_state")).toBe(true);

  const res = await page.request.get("/api/auth/callback?code=ma-bat-ky&state=state-cua-ke-khac", {
    maxRedirects: 0,
  });
  expect(res.headers()["location"]).toContain("/login?kc=state");
  expect(await db.authSession.count()).toBe(0);

  await page.goto("/login?kc=state");
  await expect(page.getByText(/không khớp|thử lại/i).first()).toBeVisible();

  // Và cookie một-lần phải bị tiêu huỷ, kể cả khi lần thử này thất bại.
  const sau = await page.context().cookies();
  expect(sau.some((c) => c.name === "qlxn_oidc_state")).toBe(false);
  expect(sau.some((c) => c.name === "qlxn_oidc_verifier")).toBe(false);
});

test("6 — state đúng nhưng mã giả thì dừng ở bước đổi token, không mở phiên", async ({ page }) => {
  const res = await page.request.get("/login/keycloak", { maxRedirects: 0 });
  const state = new URL(res.headers()["location"]!).searchParams.get("state")!;

  const callback = await page.request.get(
    `/api/auth/callback?code=ma-gia-khong-ton-tai&state=${encodeURIComponent(state)}`,
    { maxRedirects: 0 },
  );
  expect(callback.headers()["location"]).toContain("/login?kc=token");
  expect(await db.authSession.count()).toBe(0);
});

// --- đăng xuất ---------------------------------------------------------------

test("7 — chưa đăng xuất thì Keycloak nhớ phiên, không hỏi lại mật khẩu", async ({ page }) => {
  await loginViaKeycloak(page, "owner");
  const cu = (await phienMoiNhat())!;

  // Cặp đôi với kịch bản 8. Không có bài này thì "Keycloak hỏi lại mật khẩu
  // sau khi đăng xuất" có thể đúng vì một lý do hoàn toàn khác — ví dụ trình
  // duyệt vốn chẳng bao giờ giữ cookie nào cả — và bài kia thành vô nghĩa.
  //
  // Vào thẳng /login/keycloak chứ không qua /login: trang đó tự đá chủ nhà về
  // trang chủ, nên lúc đang đăng nhập thì ở đó chẳng có nút nào để bấm.
  await page.goto("/login/keycloak");
  await page.waitForURL("/");
  await expect(page.locator("#username")).toHaveCount(0);
  await expect(page.locator('[data-kpi="Đã chi"]')).toBeVisible();

  // Vòng SSO này mở một phiên mới. Phiên cũ phải được dọn ngay lúc cookie bị
  // ghi đè, vì từ giây đó không còn đường nào với tới nó nữa: đăng xuất cũng
  // không chạm được, mà refresh token trong đó thì vẫn sống.
  //
  // Đếm số dòng thôi là chưa đủ — phải chỉ đúng dòng cũ đã biến mất, không thì
  // bài này vẫn xanh trong trường hợp dọn nhầm phiên mới và giữ lại phiên cũ.
  expect(await db.authSession.findUnique({ where: { id: cu.id } })).toBeNull();
  expect(await db.authSession.count()).toBe(1);
});

test("8 — đăng xuất xoá phiên ở máy chủ và thoát cả phiên bên Keycloak", async ({ page }) => {
  await loginViaKeycloak(page, "owner");
  const phien = (await phienMoiNhat())!;

  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await page.waitForURL(/\/login/);

  // Token biến mất khỏi máy chủ — không chỉ cookie trên máy người dùng.
  expect(await db.authSession.findUnique({ where: { id: phien.id } })).toBeNull();
  expect(await db.authSession.count()).toBe(0);

  await page.getByRole("link", { name: /Đăng nhập bằng Keycloak/ }).click();
  await page.waitForURL(/localhost:8080/);
  await expect(page.locator("#username")).toBeVisible();
});

test("9 — vào bằng tài khoản khác thì phiên cũ không còn dùng lại được", async ({ page }) => {
  await loginViaKeycloak(page, "owner");
  const cu = await phienMoiNhat();

  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await page.waitForURL(/\/login/);

  await page.getByRole("link", { name: /Đăng nhập bằng Keycloak/ }).click();
  await page.waitForURL(/localhost:8080/);
  await fillKeycloakForm(page, kc.viewerUser, kc.viewerPassword);
  await page.waitForURL("/");

  const moi = await phienMoiNhat();
  expect(moi?.username).toBe(kc.viewerUser);
  expect(moi?.id).not.toBe(cu?.id);
  expect(await db.authSession.count()).toBe(1);
});

// --- làm mới token (cần gateway .NET) ----------------------------------------

test.describe("làm mới token", () => {
  test.skip(!kc.backendUrl, "gateway .NET không chạy — bỏ qua phần gọi backend");

  test("10 — token hết hạn: hai lệnh gọi song song chỉ làm mới một lần, phiên vẫn sống", async ({
    page,
  }) => {
    await loginViaKeycloak(page, "owner");

    // Lần đầu: token còn hạn, không có gì phải làm mới. Đây là mốc so sánh.
    await page.goto("/backend");
    await expect(page.getByText(`Gọi qua gateway bằng token của ${kc.ownerUser}`)).toBeVisible();
    await expect(page.getByText("Đã chi")).toBeVisible();

    const truoc = (await phienMoiNhat())!;

    // Đẩy token về quá khứ. Trang /backend gọi hai API bằng Promise.all, nên
    // lần tải tới sẽ có đúng hai lệnh cùng thấy token hết hạn một lúc — chính
    // là tình huống từng làm hỏng phiên của người dùng.
    await db.authSession.update({
      where: { id: truoc.id },
      data: { expiresAt: new Date(0) },
    });

    await page.goto("/backend");

    // Cả HAI phần đều phải ra số. Trước khi sửa, một phần ra số còn phần kia
    // báo lỗi, vì lệnh thứ hai đem refresh token đã bị thu hồi đi đổi.
    await expect(page.getByText("Đã chi")).toBeVisible();
    await expect(page.getByText("Tổng kế hoạch")).toBeVisible();
    await expect(page.getByText(/Phiên Keycloak đã hết hạn/)).toHaveCount(0);
    await expect(page.getByText(/Phiên hiện tại không có token/)).toHaveCount(0);

    const sau = await phienMoiNhat();
    expect(sau, "phiên bị xoá — đúng triệu chứng của lỗi đua tranh cũ").not.toBeNull();
    expect(sau!.id).toBe(truoc.id);
    expect(sau!.expiresAt.getTime()).toBeGreaterThan(Date.now());
    // Realm bật xoay vòng, nên làm mới thành công thì refresh token phải đổi.
    expect(sau!.refreshToken).not.toBe(truoc.refreshToken);
    expect(sau!.accessToken).not.toBe(truoc.accessToken);

    // Và phiên vừa làm mới phải dùng tiếp được, không chỉ sống sót một nhịp.
    await page.goto("/backend");
    await expect(page.getByText("Đã chi")).toBeVisible();
    expect(await db.authSession.count()).toBe(1);
  });

  test("11 — refresh token hỏng hẳn thì phiên bị dọn và trang nói rõ phải đăng nhập lại", async ({
    page,
  }) => {
    await loginViaKeycloak(page, "owner");
    const phien = (await phienMoiNhat())!;

    // Token hết hạn VÀ refresh token là rác: đây là phiên chết thật, khác hẳn
    // kịch bản 10. Lúc này xoá phiên mới là hành vi đúng.
    await db.authSession.update({
      where: { id: phien.id },
      data: { expiresAt: new Date(0), refreshToken: "refresh-token-da-hong" },
    });

    await page.goto("/backend");
    await expect(page.getByText(/Phiên Keycloak đã hết hạn/).first()).toBeVisible();
    expect(await db.authSession.count()).toBe(0);
  });
});
