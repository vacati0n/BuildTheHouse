import { expect, test } from "@playwright/test";
import { CUA_SAU_PASSWORD, choCuaSoCuaBuocDo, dangNhapApi, docPayload } from "./identity-env";
import {
  conDoiDuoc,
  dangNhapWeb,
  db,
  dienFormDangKy,
  dienFormDangNhap,
  id,
  oBaoLoi,
  phienMoiNhat,
  xoaHetPhien,
} from "./identity-helpers";

/**
 * Luồng đăng nhập qua XayNha.Identity.Api, chạy trên service .NET thật.
 *
 * Khác hẳn các spec còn lại: những spec kia cố tình TẮT Identity để không phụ
 * thuộc backend; spec này là chỗ duy nhất BẬT nó lên. Không có Identity thì cả
 * nhóm tự bỏ qua kèm lý do, chứ không báo đỏ — một bài kiểm thử báo đỏ vì máy
 * chưa chạy backend sẽ bị người ta học cách phớt lờ, rồi phớt lờ luôn cả lúc
 * nó đỏ thật.
 *
 * Cửa sau `OWNER_PASSWORD` CÓ được đặt trên máy chủ này, ngược với thời
 * Keycloak. Không phải để dùng, mà để kiểm rằng nó ĐÓNG khi Identity còn trả
 * lời được — bài 2. Nửa còn lại của cặp (Identity chết thì cửa sau mở) nằm ở
 * identity-hong.spec.ts, và bài đó không cần backend nên chạy ở mọi nơi.
 */

test.describe.configure({ mode: "serial" });

test.skip(!id.ok, `Identity chưa sẵn sàng: ${id.reason ?? ""}`);

/**
 * Bước dò đã tiêu năm suất của bộ giới hạn tần suất bên Identity (hai lần
 * đăng ký, ba lần đăng nhập). Chờ cửa sổ ấy trôi qua trước khi bắt đầu, để
 * bài đầu tiên không ăn ngay một cú 429.
 */
test.beforeAll(async () => {
  test.setTimeout(120_000);
  await choCuaSoCuaBuocDo(id.doXongLuc);
});

test.beforeEach(async () => {
  await xoaHetPhien();
});

test.afterAll(async () => {
  await db.$disconnect();
});

// --- cửa vào -----------------------------------------------------------------

test("1 — trang đăng nhập có form email + mật khẩu ngay tại chỗ, không chuyển hướng đi đâu", async ({
  page,
}) => {
  await page.goto("/login");

  // Identity không phải OIDC provider đầy đủ: không có /authorize để mà đẩy
  // người dùng sang. Còn một cái nút chuyển hướng ở đây nghĩa là ai đó đã nối
  // lại vào một nhà cung cấp khác mà không ai để ý.
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByLabel("Mật khẩu")).toBeVisible();
  await expect(page.getByRole("link", { name: /Đăng ký tài khoản/ })).toBeVisible();

  await dienFormDangNhap(page, id.ownerEmail, id.ownerPassword);
  await page.waitForURL("/");
  // Chưa từng rời khỏi app: không có vòng qua localhost:8003 nào cả.
  expect(page.url()).not.toContain("8003");
});

test("2 — Identity còn sống thì cửa sau OWNER_PASSWORD phải ĐÓNG", async ({ page }) => {
  // Máy chủ này CÓ đặt OWNER_PASSWORD. Mật khẩu ấy chỉ được phép mở cửa khi
  // Identity không gọi tới được — nếu nó cũng mở ở đây thì mỗi lần ai đó gõ
  // một email bất kỳ kèm đúng mật khẩu chủ nhà là vào thẳng, và cả tầng xác
  // thực vừa dựng xong thành vô nghĩa.
  await page.goto("/login");
  await dienFormDangNhap(page, "ai-do@xaynha.local", CUA_SAU_PASSWORD);

  await page.waitForURL(/loi=/);
  await expect(oBaoLoi(page)).toBeVisible();
  expect(await db.authSession.count()).toBe(0);
});

// --- đăng nhập và vai trò ----------------------------------------------------

test("3 — chủ nhà đăng nhập được, phiên ghi đúng vai trò owner và sửa được dữ liệu", async ({
  page,
}) => {
  await dangNhapWeb(page, "owner");

  await expect(page.locator('[data-kpi="Đã chi"]')).toBeVisible();

  const phien = await phienMoiNhat();
  expect(phien?.username).toBe(id.ownerEmail);
  expect(phien?.roles).toBe("owner");
  expect(phien!.expiresAt.getTime()).toBeGreaterThan(Date.now());

  // Chủ nhà thì có quyền ghi: nút thêm khoản chi phải có mặt.
  await expect(page.getByRole("button", { name: /Thêm khoản chi/ })).toBeVisible();
  await expect(page.locator("text=chỉ có quyền xem")).toHaveCount(0);
});

test("4 — tài khoản chỉ xem bị chặn sửa, và không bị nhầm là link chia sẻ", async ({ page }) => {
  await dangNhapWeb(page, "viewer");

  const phien = await phienMoiNhat();
  expect(phien?.username).toBe(id.viewerEmail);
  expect(phien?.roles).toBe("viewer");

  await expect(page.getByText(`Tài khoản ${id.viewerEmail} chỉ có quyền xem`)).toBeVisible();
  // Người này đăng nhập đàng hoàng bằng tài khoản thật. Gọi họ là "khách qua
  // link chia sẻ" rồi mời bấm nút thoát link là sai cả hai vế.
  await expect(page.getByText("Bạn đang xem qua link chia sẻ")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Thêm khoản chi/ })).toHaveCount(0);
});

// --- từ chối những thứ không hợp lệ ------------------------------------------

test("5 — mật khẩu sai không mở phiên nào, và không nói email có tồn tại hay không", async ({
  page,
}) => {
  await page.goto("/login");
  await dienFormDangNhap(page, id.ownerEmail, "mat-khau-hoan-toan-sai-1!");
  await page.waitForURL(/loi=/);

  const loiEmailThat = await oBaoLoi(page).innerText();
  expect(await db.authSession.count()).toBe(0);

  // Email không tồn tại phải cho ra ĐÚNG câu kia. Khác một chữ là trang đăng
  // nhập thành công cụ dò xem ai đang dùng app.
  await page.goto("/login");
  await dienFormDangNhap(page, "khong-he-ton-tai@xaynha.local", "mat-khau-hoan-toan-sai-1!");
  await page.waitForURL(/loi=/);
  expect(await oBaoLoi(page).innerText()).toBe(loiEmailThat);
  expect(await db.authSession.count()).toBe(0);
});

test("6 — đăng ký xong mà chưa được cấp quyền thì bị chặn, và KHÔNG để lại phiên nào", async ({
  page,
}) => {
  // Người thứ hai trở đi đăng ký xong không có vai trò nào. Họ vẫn nhận token
  // thật, nên dòng AuthSession đã kịp được tạo trước khi app biết điều đó.
  // Không dọn thì mỗi lần một người lạ bấm "Tạo tài khoản" là để lại một
  // refresh token còn sống trong database của nhà mình.
  const email = `nguoi-la-${Date.now()}@xaynha.local`;

  await page.goto("/login/dang-ky");
  await dienFormDangKy(page, email, "Mat-Khau-Du-Dai-1!");

  await page.waitForURL(/\/login\?loi=vaitro/);
  const loi = await oBaoLoi(page).innerText();
  expect(loi).toContain("chưa được cấp quyền");
  // Mã tài khoản phải hiện ra: Identity không có endpoint liệt kê người dùng,
  // nên không có mã thì chủ nhà không có cách nào biết phải cấp quyền cho ai.
  expect(loi).toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);

  expect(await db.authSession.count()).toBe(0);
});

test("7 — mật khẩu yếu bị từ chối, và trang nói rõ phải sửa gì", async ({ page }) => {
  await page.goto("/login/dang-ky");
  await dienFormDangKy(page, `yeu-${Date.now()}@xaynha.local`, "abc");

  await page.waitForURL(/\/login\/dang-ky\?loi=/);
  // Câu của Identity, nguyên văn. Đây là trang đăng ký — giấu lý do ở đây chỉ
  // làm người ta thử bừa cho tới lúc bị khoá.
  await expect(oBaoLoi(page)).toContainText(/Mật khẩu phải/);
  expect(await db.authSession.count()).toBe(0);
});

// --- đăng xuất ---------------------------------------------------------------

test("8 — đăng xuất xoá phiên ở máy chủ VÀ đóng chuỗi refresh bên Identity", async ({ page }) => {
  await dangNhapWeb(page, "owner");
  const phien = (await phienMoiNhat())!;

  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await page.waitForURL(/\/login/);

  // Token biến mất khỏi máy chủ — không chỉ cookie trên máy người dùng.
  expect(await db.authSession.findUnique({ where: { id: phien.id } })).toBeNull();
  expect(await db.authSession.count()).toBe(0);

  // Và chuỗi refresh bên Identity cũng phải chết. Xoá mỗi dòng bên mình thì
  // app quên token, còn Identity vẫn nhận nó suốt 14 ngày — một bản sao lọt
  // ra ngoài trong khoảng đó vẫn đổi được access token mới.
  //
  // Bài 11 là nhóm đối chứng: ở đó một refresh token vừa phát ra ĐỔI ĐƯỢC.
  // Không có nó thì bài này vẫn xanh kể cả khi mọi refresh token đều chết.
  expect(await conDoiDuoc(phien.refreshToken)).toBe(false);

  await expect(page.getByLabel("Email")).toBeVisible();
});

test("9 — đăng nhập đè lên một phiên đang mở thì phiên cũ bị dọn", async ({ page }) => {
  // Vào bằng tài khoản chỉ xem trước, vì trang /login đá thẳng chủ nhà về "/"
  // — người chỉ xem thì không, họ phải vào lại được đây để đăng nhập làm chủ
  // nhà. Đó cũng chính là đường mà cookie bị ghi đè trong đời thật.
  await dangNhapWeb(page, "viewer");
  const cu = (await phienMoiNhat())!;

  await page.goto("/login");
  await dienFormDangNhap(page, id.ownerEmail, id.ownerPassword);
  await page.waitForURL("/");

  // Phiên cũ phải được dọn ngay lúc cookie bị ghi đè, vì từ giây đó không còn
  // đường nào với tới nó nữa: đăng xuất cũng không chạm được, mà refresh
  // token trong đó thì vẫn sống.
  //
  // Đếm số dòng thôi là chưa đủ — phải chỉ đúng dòng cũ đã biến mất, không thì
  // bài này vẫn xanh trong trường hợp dọn nhầm phiên mới và giữ lại phiên cũ.
  expect(await db.authSession.findUnique({ where: { id: cu.id } })).toBeNull();
  expect(await db.authSession.count()).toBe(1);
});

test("10 — vào bằng tài khoản khác thì phiên cũ không còn dùng lại được", async ({ page }) => {
  await dangNhapWeb(page, "owner");
  const cu = await phienMoiNhat();

  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await page.waitForURL(/\/login/);

  await dienFormDangNhap(page, id.viewerEmail, id.viewerPassword);
  await page.waitForURL("/");

  const moi = await phienMoiNhat();
  expect(moi?.username).toBe(id.viewerEmail);
  expect(moi?.id).not.toBe(cu?.id);
  expect(await db.authSession.count()).toBe(1);
});

// --- xoay vòng refresh token -------------------------------------------------

test("11 — token thật: vai trò PHẲNG ở gốc, và refresh token xoay vòng", async () => {
  // Hỏi thẳng Identity, không qua trình duyệt, và hỏi hai thứ bằng một lần
  // đăng nhập — mỗi lần đăng nhập tiêu một suất của bộ giới hạn tần suất.
  const cap = await dangNhapApi(id.ownerEmail, id.ownerPassword);
  expect(cap).not.toBeNull();

  // Chỗ bẫy nhất của cả đợt chuyển nhà cung cấp, kiểm trên token thật chứ
  // không phải token tự dựng trong bài đơn vị.
  const payload = docPayload(cap!.accessToken) as Record<string, unknown>;
  expect(Array.isArray(payload.roles)).toBe(true);
  expect(payload.roles).toContain("owner");
  expect(payload.realm_access).toBeUndefined();

  // Và xoay vòng: đây là tiền đề của cả cái khoá chống đua trong
  // lib/auth-session.ts — nếu một ngày Identity thôi xoay vòng thì khoá đó
  // thành thừa, và bài này là chỗ duy nhất phát hiện ra.
  expect(await conDoiDuoc(cap!.refreshToken)).toBe(true);
  expect(await conDoiDuoc(cap!.refreshToken)).toBe(false);
});

// --- làm mới token (cần gateway .NET) ----------------------------------------

test.describe("làm mới token", () => {
  test.skip(!id.backendUrl, "gateway .NET không chạy — bỏ qua phần gọi backend");

  test("12 — token hết hạn: hai lệnh gọi song song chỉ làm mới một lần, phiên vẫn sống", async ({
    page,
  }) => {
    await dangNhapWeb(page, "owner");

    // Lần đầu: token còn hạn, không có gì phải làm mới. Đây là mốc so sánh.
    await page.goto("/backend");
    await expect(page.getByText(`Gọi qua gateway bằng token của ${id.ownerEmail}`)).toBeVisible();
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
    await expect(page.getByText(/Phiên Identity đã hết hạn/)).toHaveCount(0);
    await expect(page.getByText(/Phiên hiện tại không có token/)).toHaveCount(0);

    const sau = await phienMoiNhat();
    expect(sau, "phiên bị xoá — đúng triệu chứng của lỗi đua tranh cũ").not.toBeNull();
    expect(sau!.id).toBe(truoc.id);
    expect(sau!.expiresAt.getTime()).toBeGreaterThan(Date.now());
    // Identity xoay vòng, nên làm mới thành công thì refresh token phải đổi.
    expect(sau!.refreshToken).not.toBe(truoc.refreshToken);
    expect(sau!.accessToken).not.toBe(truoc.accessToken);

    // Và phiên vừa làm mới phải dùng tiếp được, không chỉ sống sót một nhịp.
    await page.goto("/backend");
    await expect(page.getByText("Đã chi")).toBeVisible();
    expect(await db.authSession.count()).toBe(1);
  });

  test("13 — refresh token hỏng hẳn thì phiên bị dọn và trang nói rõ phải đăng nhập lại", async ({
    page,
  }) => {
    await dangNhapWeb(page, "owner");
    const phien = (await phienMoiNhat())!;

    // Token hết hạn VÀ refresh token là rác: đây là phiên chết thật, khác hẳn
    // kịch bản 12. Lúc này xoá phiên mới là hành vi đúng.
    await db.authSession.update({
      where: { id: phien.id },
      data: { expiresAt: new Date(0), refreshToken: "refresh-token-da-hong" },
    });

    await page.goto("/backend");
    await expect(page.getByText(/Phiên Identity đã hết hạn/).first()).toBeVisible();
    expect(await db.authSession.count()).toBe(0);
  });
});
