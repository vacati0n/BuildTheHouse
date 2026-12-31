import { expect, test } from "@playwright/test";
import {
  closeQuickAdd,
  kpiValue,
  planTotal,
  loginAsOwner,
  parseVnd,
  waitForKpiChange,
} from "./helpers";

/**
 * 7 kịch bản bắt buộc của mục 9.
 * Chạy tuần tự trên cùng một database, nên thứ tự có ý nghĩa: kịch bản sau
 * nhìn thấy dữ liệu kịch bản trước để lại.
 */

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  await loginAsOwner(page);
});

// --- 1 ----------------------------------------------------------------------

const PASTE = [
  "đèn ốp trần phòng khách 2.500.000",
  "foam chèn khe cửa 450k",
  "cọc đá bếp 3tr",
  "lavabo 2tr5",
  "ổ cắm điện 1.200.000",
  "keo dán gạch 850k",
  "sơn chống thấm 13.740.000 chưa trả",
  "thanh ray rèm 1tr1",
  "bản lề cửa 250",
].join("\n");

test("1 — dán 9 dòng vào Nhập nhanh, xem trước rồi lưu, Đã chi tăng đúng tổng", async ({
  page,
}) => {
  const before = await kpiValue(page, "Đã chi");
  const debtBefore = await kpiValue(page, "Công nợ");

  await page.getByRole("button", { name: /Thêm khoản chi/ }).click();
  const dialog = page.getByRole("dialog", { name: "Nhập nhanh khoản chi" });
  await expect(dialog).toBeVisible();

  await dialog.getByLabel("Dán danh sách").fill(PASTE);
  await dialog.getByRole("button", { name: "Xem trước" }).click();

  // Xem trước phải hiểu đúng 9 dòng và tổng của đợt này.
  await expect(dialog.getByText("Xem trước 9 dòng")).toBeVisible();
  const total = parseVnd(await dialog.getByText(/^Tổng đợt này/).locator("..").innerText());

  // "250" được hiểu là 250.000 và nói rõ giả định đó.
  await expect(dialog.getByText(/hiểu là 250\.000/)).toBeVisible();
  // "sơn chống thấm … chưa trả" là công nợ, không tính vào Đã chi.
  await expect(dialog.getByText("13.740.000 ₫").first()).toBeVisible();

  // Trong sổ đã có "Sơn chống thấm (3) … – TẠM TÍNH" 13.005.000 đ. Dòng vừa
  // dán là SỐ CHỐT của chính nó, nên app phải đề nghị điền giá chứ không thêm
  // dòng thứ hai (REQUIREMENTS mục 5.6). Đây là lỗi chủ nhà gặp 2026-12-31
  // với "Thiên Phát – đợt 8", gặp lại y hệt trên dữ liệu seed.
  const oChonDienGia = dialog.getByLabel("Dòng này điền giá cho khoản đang treo");
  await expect(oChonDienGia).toBeVisible();
  // Chữ nằm trong <option>, mà option thì Playwright coi là ẩn — nên xem
  // option đang được chọn, không hỏi nó có hiện trên màn hình không.
  await expect(oChonDienGia.locator("option:checked")).toHaveText(
    /Điền giá cho: Sơn chống thấm.*TẠM TÍNH/,
  );
  await expect(dialog.getByText(/1 điền giá cho khoản cũ/)).toBeVisible();

  await dialog.getByRole("button", { name: /^Lưu 8 khoản mới \+ 1 điền giá$/ }).click();
  await closeQuickAdd(page);

  const after = await waitForKpiChange(page, "Đã chi", before);
  // Chỉ các khoản ĐÃ TRẢ mới vào Đã chi; dòng "chưa trả" vào Công nợ.
  expect(after).toBe(before + (total - 13_740_000n));

  // Và đây là chỗ bắt được lỗi thêm dòng trùng: công nợ chỉ nhúc nhích đúng
  // phần CHÊNH giữa số chốt và số tạm tính (13.740.000 − 13.005.000). Nếu app
  // thêm dòng mới thay vì điền giá, nó sẽ cộng nguyên 13.740.000.
  await expect
    .poll(async () => (await kpiValue(page, "Công nợ")).toString(), { timeout: 20_000 })
    .toBe((debtBefore + 735_000n).toString());
});

// --- 2 ----------------------------------------------------------------------

test("2 — khoản chưa có giá: Chưa có giá tăng 1, Đã chi không đổi", async ({ page }) => {
  const spentBefore = await kpiValue(page, "Đã chi");
  const debtBefore = await kpiValue(page, "Công nợ");
  const pendingBefore = await pendingCount(page);

  await page.getByRole("button", { name: /Thêm khoản chi/ }).click();
  const dialog = page.getByRole("dialog", { name: "Nhập nhanh khoản chi" });
  await dialog.getByLabel("Dán danh sách").fill("nêm + ke ốp gạch chưa có giá");
  await dialog.getByRole("button", { name: "Xem trước" }).click();
  await expect(dialog.getByText("Chưa có giá").first()).toBeVisible();
  await dialog.getByRole("button", { name: /^Lưu 1 khoản$/ }).click();
  await closeQuickAdd(page);

  await expect.poll(async () => await pendingCount(page), { timeout: 20_000 }).toBe(
    pendingBefore + 1,
  );
  expect(await kpiValue(page, "Đã chi")).toBe(spentBefore);
  expect(await kpiValue(page, "Công nợ")).toBe(debtBefore);
});

/**
 * Số khoản "chưa có giá" đang hiện trên dashboard.
 * Dùng .first() vì con số này xuất hiện ở hai chỗ: thẻ Công nợ và mục Cần để ý.
 */
async function pendingCount(page: import("@playwright/test").Page): Promise<number> {
  await page.goto("/");
  const link = page.getByRole("link", { name: /khoản chưa có giá/ }).first();
  if ((await link.count()) === 0) return 0;
  const m = /(\d+)/.exec(await link.innerText());
  return m ? Number(m[1]) : 0;
}

// --- 3 ----------------------------------------------------------------------

test("3 — chốt sổ nhà cung cấp sơn 62tr: dòng tạm tính bị thay, còn nợ = 62tr − đã trả", async ({
  page,
}) => {
  // Kịch bản 1 đã dùng mất dòng tạm tính của nhà sơn: nó dán đúng số chốt nên
  // app điền giá vào đó (mục 5.6). Nên kịch bản này tự dựng lại cái nó cần,
  // thay vì sống nhờ thứ kịch bản khác bỏ lại.
  await page.goto("/expenses");
  const dong = page.getByRole("row").filter({ hasText: "TẠM TÍNH" }).first();
  await expect(dong).toBeVisible();
  await dong.click();
  const formSua = page.getByRole("dialog");
  await formSua.getByLabel("Số tiền").fill("13005000");
  await formSua.getByLabel("Tạm tính").check();
  await formSua.getByRole("button", { name: /^Lưu$/ }).click();
  await expect(formSua).toBeHidden();

  await page.goto("/debts");
  const card = page.locator(".card").filter({ hasText: "Cửa hàng sơn" }).first();
  await expect(card).toBeVisible();
  // `exact` vì chính diễn giải cũng chứa chữ "TẠM TÍNH" — không có nó thì phép
  // kiểm bắt nhầm đoạn chữ của chủ nhà và tưởng là nhãn của app.
  await expect(card.getByText("Tạm tính", { exact: true }).first()).toBeVisible();

  const paid = parseVnd(await card.getByText("Đã trả").locator("..").innerText());

  await card.getByRole("button", { name: "Chốt sổ" }).click();
  const drawer = page.getByRole("dialog");
  await drawer.getByLabel("Tổng thật đã lấy hàng").fill("62000000");
  await drawer.getByRole("button", { name: "Chốt sổ" }).click();
  await expect(drawer).toBeHidden();

  const after = page.locator(".card").filter({ hasText: "Cửa hàng sơn" }).first();
  await expect(after.getByText("Chốt sổ Cửa hàng sơn")).toBeVisible({ timeout: 20_000 });
  // Dòng tạm tính được THAY, không cộng thêm.
  await expect(after.getByText("Tạm tính", { exact: true })).toHaveCount(0);

  const owed = parseVnd(await after.getByText("Còn nợ").locator("..").innerText());
  expect(owed).toBe(62_000_000n - paid);
});

// --- 4 ----------------------------------------------------------------------

test("4 — trả mốc giai đoạn 10 (161tr): hợp đồng còn 79,5tr, dự báo tổng KHÔNG đổi", async ({
  page,
}) => {
  const forecastBefore = await kpiValue(page, "Dự báo tổng chi");

  await page.goto("/contracts");
  await page.getByRole("link", { name: /trọn gói phần thô/ }).first().click();
  await expect(page).toHaveURL(/\/contracts\//);

  await page.getByRole("button", { name: "Ghi thanh toán mốc" }).click();
  const drawer = page.getByRole("dialog", { name: "Ghi thanh toán mốc" });
  // Nhãn option có kèm số kế hoạch nên chọn theo value của đúng mốc.
  const select = drawer.getByLabel("Mốc thanh toán");
  const value = await select
    .locator("option", { hasText: "Tạm ứng giai đoạn 10" })
    .first()
    .getAttribute("value");
  await select.selectOption(value!);

  // Số tiền tự điền theo kế hoạch của mốc — đúng 161.000.000.
  await expect(drawer.getByLabel("Tổng khoản chi")).toHaveValue("161000000");
  await drawer.getByRole("button", { name: "Ghi thanh toán" }).click();
  await expect(drawer).toBeHidden();

  // Đã trả 1.576.014.858 + 161.000.000 = 1.737.014.858.
  await expect(page.getByText("1.737.014.858 ₫").first()).toBeVisible({ timeout: 20_000 });
  // Mốc 10 đã đủ.
  const paidRow = page.getByRole("row", { name: /Tạm ứng giai đoạn 10/ });
  await expect(paidRow.getByText("Đủ")).toBeVisible();
  // Còn phải trả trước bàn giao = 79.500.000 − 48.300.000 giữ lại bảo hành.
  await expect(page.getByText("31.200.000 ₫").first()).toBeVisible();

  // Trên danh sách hợp đồng, phần còn lại của hợp đồng này là 79.500.000.
  await page.goto("/contracts");
  const card = page.locator(".card").filter({ hasText: "trọn gói phần thô" }).first();
  await expect(card.getByText("79.500.000 ₫")).toBeVisible();

  // Tiền này đã nằm trong "còn phải trả theo hợp đồng" nên dự báo tổng giữ nguyên.
  await page.goto("/");
  expect(await kpiValue(page, "Dự báo tổng chi")).toBe(forecastBefore);
});

// --- 5 ----------------------------------------------------------------------

test("5 — đánh dấu Máy sấy đã mua 7tr: kế hoạch giảm đúng giá × 1,05, Đã chi tăng 7tr", async ({
  page,
}) => {
  const spentBefore = await kpiValue(page, "Đã chi");
  const forecastBefore = await kpiValue(page, "Dự báo khi hoàn thiện");

  await page.goto("/plan");
  const planRemainBefore = await planTotal(page, "mid");

  const item = page.locator("li").filter({ hasText: "Máy sấy" }).first();
  await item.getByRole("button", { name: "Đánh dấu đã mua" }).click();

  const drawer = page.getByRole("dialog", { name: /Đã mua — Máy sấy/ });
  // Số tiền tự điền theo dự tính tầm trung; kịch bản này mua rẻ hơn.
  await expect(drawer.getByLabel("Số tiền thật đã trả")).toHaveValue("10000000");

  await drawer.getByRole("button", { name: "Hạng mục" }).click();
  // Gõ không dấu vẫn tìm được.
  await drawer.getByPlaceholder(/Tìm hạng mục/).fill("gia dung");
  await drawer.getByRole("option").first().click();

  await drawer.getByLabel("Số tiền thật đã trả").fill("7000000");
  await expect(drawer.getByText(/rẻ hơn dự tính/)).toBeVisible();
  await drawer.getByRole("button", { name: "Ghi khoản chi" }).click();
  await expect(drawer).toBeHidden();

  await expect
    .poll(async () => (await planTotal(page, "mid")).toString(), { timeout: 20_000 })
    .not.toBe(planRemainBefore.toString());

  const planRemainAfter = await planTotal(page, "mid");

  // Giá kế hoạch của Máy sấy là 10.000.000 → giảm 10.000.000 × 1,05 = 10.500.000.
  expect(planRemainBefore - planRemainAfter).toBe(10_500_000n);

  await page.goto("/");
  expect(await kpiValue(page, "Đã chi")).toBe(spentBefore + 7_000_000n);
  // Dự báo: +7tr đã chi − 10,5tr kế hoạch.
  expect(await kpiValue(page, "Dự báo khi hoàn thiện")).toBe(
    forecastBefore + 7_000_000n - 10_500_000n,
  );
});

// --- 6 ----------------------------------------------------------------------

test("6 — thu hồi 20tr từ thầu gỗ: thất thoát còn 51tr, Đã chi giảm 20tr", async ({ page }) => {
  const spentBefore = await kpiValue(page, "Đã chi");

  await page.goto("/contracts");
  await page.getByRole("link", { name: /gỗ tự nhiên/ }).first().click();
  await expect(page).toHaveURL(/\/contracts\//);
  await expect(page.getByText("71.000.000 ₫").first()).toBeVisible();

  await page.getByRole("button", { name: "Ghi thu hồi" }).click();
  const drawer = page.getByRole("dialog", { name: "Ghi thu hồi" });
  await drawer.getByLabel(/Số tiền/).first().fill("20000000");
  await drawer.getByRole("button", { name: "Ghi thu hồi" }).click();
  await expect(drawer).toBeHidden();

  // 71.000.000 − 20.000.000 = 51.000.000.
  await expect(page.getByText("51.000.000 ₫").first()).toBeVisible({ timeout: 20_000 });

  await page.goto("/");
  expect(await kpiValue(page, "Đã chi")).toBe(spentBefore - 20_000_000n);
});

// --- 7 ----------------------------------------------------------------------

test("7 — link chia sẻ chỉ xem: thấy dashboard, không có nút sửa", async ({ page }) => {
  await page.goto("/settings");
  await page.getByLabel(/Đặt tên link/).fill("Người nhà");
  await page.getByRole("button", { name: "Tạo link mới" }).click();

  const link = page.getByText(/\/share\//).first();
  await expect(link).toBeVisible({ timeout: 20_000 });
  const url = (await link.innerText()).trim();

  await page.goto(url);
  await expect(page).toHaveURL("/");

  // Vẫn thấy số liệu…
  await expect(page.locator('[data-kpi="Đã chi"]')).toBeVisible();
  await expect(page.getByText(/chỉ xem, không sửa được dữ liệu/)).toBeVisible();

  // …nhưng không còn đường nào để sửa.
  await expect(page.getByRole("button", { name: /Thêm khoản chi/ })).toHaveCount(0);

  await page.goto("/plan");
  await expect(page.getByRole("button", { name: "Đánh dấu đã mua" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Thêm món" })).toHaveCount(0);

  await page.goto("/debts");
  await expect(page.getByRole("button", { name: "Chốt sổ" })).toHaveCount(0);

  await page.goto("/settings");
  await expect(page.getByText("Chỉ chủ nhà mở được trang này")).toBeVisible();
});

// --- 8 (ngoài mục 9) ----------------------------------------------------------

test("8 — trợ lý: nhắn một câu, xác nhận rồi mới vào sổ", async ({ page }) => {
  const before = await kpiValue(page, "Đã chi");

  await page.goto("/chat");
  const box = page.getByLabel("Nhắn cho trợ lý");
  await box.fill("đèn ốp trần phòng khách 2.500.000");
  await box.press("Enter");

  // Bot đọc ra thẻ xác nhận — và nói rõ là chưa ghi gì.
  const card = page.getByRole("region", { name: "Khoản chi chờ xác nhận" });
  await expect(card).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("chưa có gì vào sổ cả")).toBeVisible();
  await expect(card.getByText("2.500.000 ₫").first()).toBeVisible();

  // Chưa bấm Lưu thì Đã chi phải y nguyên.
  await page.goto("/");
  expect(await kpiValue(page, "Đã chi")).toBe(before);

  // Nhắn lại rồi lưu.
  await page.goto("/chat");
  const box2 = page.getByLabel("Nhắn cho trợ lý");
  await box2.fill("đèn ốp trần phòng khách 2.500.000");
  await box2.press("Enter");
  await expect(page.getByRole("button", { name: /^Lưu khoản này$/ })).toBeVisible({
    timeout: 20_000,
  });
  await page.getByRole("button", { name: /^Lưu khoản này$/ }).click();
  await expect(page.getByText(/Ghi xong .* vào sổ rồi/)).toBeVisible({ timeout: 20_000 });

  await page.goto("/");
  expect(await kpiValue(page, "Đã chi")).toBe(before + 2_500_000n);
});

test("8b — trợ lý không bịa: câu không hiểu thì không tạo khoản nào", async ({ page }) => {
  const before = await kpiValue(page, "Đã chi");

  await page.goto("/chat");
  const box = page.getByLabel("Nhắn cho trợ lý");
  await box.fill("mình còn bao nhiêu tiền?");
  await box.press("Enter");

  // Đây là câu HỎI, không phải câu ghi chi. Không có API key trong môi trường
  // kiểm thử nên trợ lý phải nói thật là thiếu khoá — tuyệt đối không được
  // quay sang đoán bừa ra một khoản chi tên "mình còn bao nhiêu tiền".
  //
  // Trước khi có vòng lặp công cụ, câu này rơi vào bộ phân tích và bot trả lời
  // "chưa hiểu". Giờ nó nhận ra là câu hỏi tra sổ nên trả lời khác, nhưng điều
  // bài này canh thì không đổi: không có khoản chi nào được sinh ra.
  await expect(page.getByText(/ANTHROPIC_API_KEY/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("region", { name: "Khoản chi chờ xác nhận" })).toHaveCount(0);

  await page.goto("/");
  expect(await kpiValue(page, "Đã chi")).toBe(before);
});
