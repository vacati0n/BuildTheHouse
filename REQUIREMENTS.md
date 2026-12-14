# YÊU CẦU XÂY DỰNG: WEBSITE QUẢN LÝ CHI PHÍ XÂY NHÀ

> Tài liệu dành cho **Claude Code**. Đọc toàn bộ trước khi code. Dữ liệu mẫu thật nằm ở `seed-data.json` (cùng thư mục).
> Ngôn ngữ giao diện: **tiếng Việt**. Tiền tệ: **VND**. Người dùng chính: chủ nhà (1 người), nhập liệu chủ yếu trên **điện thoại**, xem dashboard trên laptop.

---

## 1. Bối cảnh & mục tiêu

Chủ nhà đang xây nhà 3 tầng (4 PN, 4 WC), ngân sách 2,5 tỷ. Hiện quản lý bằng một file Excel 4 tab (Tổng quan, Chi tiết, Sổ chi lẻ, Kế hoạch mua). Qua ~2 tháng sử dụng, các vấn đề thực tế đã gặp:

| # | Vấn đề thực tế | Website phải giải quyết |
|---|---|---|
| 1 | Nhập rất nhiều khoản lẻ cùng lúc ("đèn tròn tường 252500", "ổ cắm 161250"…, có lần 27 dòng) | **Nhập nhanh hàng loạt** bằng cách dán văn bản, tự đoán hạng mục |
| 2 | Có hàng đã lấy nhưng **chưa có giá**, chưa trả tiền | Khoản chi cho phép **số tiền trống** + trạng thái chưa thanh toán |
| 3 | Cửa hàng cho **ghi sổ, chốt cuối công trình** (sơn đã lấy ~60tr, mới trả 33tr) | **Tài khoản công nợ theo nhà cung cấp**, có dòng "tạm tính" |
| 4 | Tiền **cọc**, trả nhiều lần cho 1 món (cọc lavabo, cọc đá bếp) | Thanh toán từng phần gắn với 1 món/hợp đồng |
| 5 | Hợp đồng thầu chính trả theo **giai đoạn**; phát sinh được trả **lẫn vào** một đợt tạm ứng; đợt 2 trả dư 1tr | Hợp đồng có **mốc thanh toán**, phát sinh, phát hiện trả dư/thiếu |
| 6 | **Thầu gỗ bỏ trốn** sau khi nhận 71tr; phải tự mua gỗ, thuê thợ làm lại | Trạng thái hợp đồng **"vỡ/bỏ trốn"**, ghi **thất thoát**, **thu hồi**, hạng mục làm lại |
| 7 | Kế hoạch mua và chi thực tế bị **tính trùng** | Liên kết dòng kế hoạch ↔ khoản chi; mua xong tự loại khỏi dự báo |
| 8 | Nhập nhầm, phải sửa (71tr → 21tr, "lót sàn" thực ra là keo dán gạch) | Sửa/chuyển hạng mục dễ, có **lịch sử thay đổi** |
| 9 | Tổng trên Excel **hiển thị số cũ** khi mở ở chế độ xem | Mọi chỉ số **tính trực tiếp, luôn đúng** |
| 10 | Cần biết "còn phải trả bao nhiêu", "dự báo vượt bao nhiêu" | **Dự báo** rõ ràng, có diễn giải từng thành phần |

**Mục tiêu:** một web app gọn, đẹp, tối giản (minimal), trả lời ngay 4 câu hỏi:
1. Đã chi bao nhiêu? Còn lại bao nhiêu so với ngân sách?
2. Đang nợ ai, bao nhiêu? Món nào chưa có giá?
3. Còn phải trả theo hợp đồng bao nhiêu? Đợt tiếp theo là gì?
4. Hoàn thiện xong sẽ tốn tổng bao nhiêu, vượt ngân sách bao nhiêu?

---

## 2. Phạm vi

**Trong phạm vi (v1):** 1 dự án, 1 chủ sở hữu + link chia sẻ chỉ xem; sổ chi; hạng mục 2 cấp; nhà cung cấp/nhà thầu; hợp đồng & mốc thanh toán; công nợ; kế hoạch mua; dashboard; nhập nhanh; import/export Excel; PWA dùng trên điện thoại.

**Ngoài phạm vi (v1):** nhiều dự án, nhiều người cùng sửa, kế toán thuế, OCR hóa đơn (để v2, chỉ cần đính kèm ảnh).

---

## 3. Công nghệ đề xuất

- **Next.js 15 (App Router) + TypeScript (strict)**
- **Tailwind CSS + shadcn/ui** (đã tùy biến theo design system mục 8)
- **Recharts** cho biểu đồ
- **Prisma + SQLite** (chạy local / 1 người dùng); dễ chuyển Postgres khi deploy
- **Zod** validate; **Server Actions** cho thao tác ghi
- **Auth.js**: đăng nhập 1 tài khoản chủ + **link chia sẻ chỉ xem** (token)
- **exceljs**: import file Excel hiện tại & export
- **Vitest** (unit, bắt buộc cho phần tính toán) + **Playwright** (E2E các luồng chính)
- PWA (manifest + service worker cơ bản) để "Thêm vào màn hình chính"

Nếu có lý do kỹ thuật tốt để đổi, ghi lại trong `DECISIONS.md`.

---

## 4. Mô hình dữ liệu

Tiền lưu **số nguyên (VND, BigInt hoặc Int64)**, không dùng float.

```
Project        id, name, budget, currency='VND', contingencyPct=5
CategoryGroup  id, code ('1'..'9'), name, sortOrder, budget? (dự toán cả nhóm, tùy chọn)
Item           id, groupId, code ('3.7'), name, budget? (dự toán/giá trị HĐ của mục, tùy chọn),
               note?, archived
Vendor         id, name, phone?, address?, type: CONTRACTOR | SUPPLIER | WORKER | OTHER,
               status: ACTIVE | DEFAULTED (bỏ trốn/vỡ HĐ) | CLOSED, note?
Contract       id, vendorId, itemId? / groupId?, title, baseValue, signedAt?,
               status: ACTIVE | COMPLETED | TERMINATED_DEFAULT, terminatedAt?, note?
Milestone      id, contractId, name ('Giai đoạn 8', 'Bàn giao', 'Bảo hành 12 tháng'),
               plannedAmount, kind: ADVANCE | HANDOVER | RETENTION, dueDate?, sortOrder
Variation      id, contractId, name ('Phát sinh móng'), estimatedAmount,
               finalAmount? (quyết toán), status: ESTIMATED | SETTLED
Expense        id, date?, itemId, vendorId?, description, amount? (NULL = chưa có giá),
               status: PAID | UNPAID, isEstimate (tạm tính), isDeposit (tiền cọc),
               milestoneId?, variationId?, planLineId?,
               kind: NORMAL | LOSS (thất thoát) | RECOVERY (thu hồi, số âm),
               note?, attachments[], createdAt, updatedAt
PlanLine       id, phase: NOW | INSTALL | MOVE_IN, itemId?, name, qty, unit,
               priceMid, priceSaving, deferrable, status: TODO | DONE | DEFERRED, note?
AuditLog       id, entity, entityId, action, before(json), after(json), at
KeywordRule    id, keyword ('đèn', 'ổ cắm', 'keo'), itemId   ← học từ lịch sử nhập
```

Ghi chú mô hình:
- Một khoản thanh toán thầu (vd. đợt 2 = 192tr) có thể **phân bổ** vào nhiều đích: 162tr cho Milestone "GĐ2" + 30tr cho Variation "Phát sinh móng". Hỗ trợ bằng `ExpenseAllocation (expenseId, milestoneId?|variationId?, amount)`; nếu không có allocation thì toàn bộ thuộc `milestoneId`.
- Khoản có `amount = NULL` **không được cộng** vào bất kỳ tổng nào, nhưng phải đếm & hiển thị ở danh sách "Chưa có giá".

---

## 5. Quy tắc tính toán (phần quan trọng nhất)

Đặt toàn bộ trong `lib/finance/` thuần TypeScript, không phụ thuộc UI, **unit test đầy đủ**. Mọi màn hình chỉ đọc từ đây.

### 5.1 Cấp khoản chi
- `paid(x)` = Σ amount của Expense **PAID**, amount ≠ NULL (gồm LOSS; RECOVERY là số âm nên tự trừ).
- `debt(x)` = Σ amount của Expense **UNPAID**, amount ≠ NULL.
- `pendingPriceCount` = số Expense UNPAID có amount = NULL.

### 5.2 Cấp mục (Item)
- `planned(item)` = item.budget + Σ variation.estimated (hoặc finalAmount nếu SETTLED) thuộc mục; NULL nếu cả hai trống.
- `remaining(item)` = planned − paid (chỉ khi planned có giá trị).
- Trạng thái mục: không có planned → chỉ hiện "Đã chi X"; `paid = 0` → **Chưa chi**; `paid < planned` → **Đang chi**; `paid = planned` → **Đã chi đủ**; `paid > planned` → **Vượt dự toán** (đỏ).

### 5.3 Cấp nhóm (CategoryGroup)
- Nếu `group.budget` có giá trị: `planned(group)` = group.budget + Σ phát sinh trong nhóm; `remaining(group)` = planned − paid(group).
- Nếu không: `planned(group)` = Σ planned(item); `remaining(group)` = Σ remaining(item) **chỉ của các mục có planned** (mục không có dự toán không làm âm số còn lại).
- Trạng thái nhóm: Chưa chi / Trong dự toán / **Sắp hết (≥ 90%)** / **Vượt dự toán**.

### 5.4 Hợp đồng
- `contractTotal` = baseValue + Σ variation (final nếu đã quyết toán, nếu chưa thì estimated).
- `contractPaid` = Σ thanh toán gắn hợp đồng (qua milestone/variation/allocation).
- `contractRemaining` = contractTotal − contractPaid. Tách: còn bao nhiêu **trước bàn giao** (ADVANCE + HANDOVER) và **tiền bảo hành giữ lại** (RETENTION, kèm ngày đến hạn = ngày bàn giao + 12 tháng).
- **Phát hiện chênh lệch** từng mốc: trả > kế hoạch → badge "Trả dư 1.000.000" (vd. đợt 2: 192tr so với 161tr + 30tr).
- Hợp đồng `TERMINATED_DEFAULT`: `contractRemaining = 0`; tổng đã trả hiển thị là **Thất thoát**; các Expense RECOVERY (thu hồi) giảm thất thoát.

### 5.5 Chỉ số tổng (dashboard)
```
spent            = Σ paid toàn dự án
debt             = Σ debt toàn dự án
committedRemain  = Σ max(remaining(group), 0)        // "Còn phải trả theo HĐ / dự toán"
forecastNow      = spent + debt + committedRemain    // "Dự báo tổng chi"
planRemainMid    = round( Σ_{PlanLine TODO} qty×priceMid    × (1 + contingency%), -5 )
planRemainSaving = round( Σ_{PlanLine TODO} qty×priceSaving × (1 + contingency%), -5 )
forecastDoneMid  = forecastNow + planRemainMid       // "Dự báo khi hoàn thiện – tầm trung"
forecastDoneSave = forecastNow + planRemainSaving
gap              = budget − forecastDone*            // âm = vượt ngân sách
spentPct         = spent / budget
loss             = Σ paid của hợp đồng TERMINATED_DEFAULT − Σ RECOVERY
```
Mỗi chỉ số trên dashboard phải có tooltip/drawer **"Số này gồm những gì?"** liệt kê từng thành phần (người dùng đã hỏi đúng câu này về "Còn phải trả theo HĐ").

### 5.6 Chống tính trùng
- PlanLine liên kết Expense (`planLineId`): khi tổng chi của dòng kế hoạch > 0 và người dùng xác nhận → `status = DONE`, loại khỏi planRemain. Gợi ý tự động khi khoản chi mới khớp tên/hạng mục với dòng kế hoạch TODO.
- Dòng "tạm tính" (isEstimate) của một nhà cung cấp: khi nhập số chốt thật, **thay thế** dòng tạm tính, không cộng thêm.

---

## 6. Chức năng & màn hình

### 6.1 Dashboard (`/`)
Bố cục desktop 12 cột; mobile 1 cột theo thứ tự ưu tiên.

1. **Hàng KPI (4 thẻ):**
   - **Ngân sách** 2,5 tỷ, thanh tiến độ `spentPct` (90%).
   - **Đã chi**: số lớn + "còn lại 256,3 tr so với ngân sách".
   - **Công nợ**: 26,7 tr + "2 khoản chưa có giá" (link).
   - **Dự báo khi hoàn thiện**: 3,03 tỷ (tầm trung) / 2,95 tỷ (tiết kiệm), có công tắc chọn mức; badge đỏ "Vượt 529 tr".
2. **Biểu đồ thác nước (waterfall)** "Từ ngân sách tới dự báo": Đã chi → + Công nợ → + Còn phải trả HĐ → + Kế hoạch mua → = Dự báo, đường kẻ ngang tại mức ngân sách.
3. **Chi theo nhóm hạng mục**: bar ngang, mỗi nhóm hiện *đã chi* (đậm) chồng trên *dự kiến* (nhạt) nếu có dự toán; click mở nhóm.
4. **Cơ cấu chi**: donut tỷ trọng đã chi theo nhóm (tối đa 6 lát + "Khác").
5. **Hợp đồng đang chạy**: mỗi hợp đồng một dòng timeline mốc (đã trả = chấm đặc, chưa = chấm rỗng), "Đợt tiếp theo: GĐ10 – 161 tr", "Bảo hành giữ lại 48,3 tr – đến hạn …".
6. **Cần chú ý** (alerts): mục vượt dự toán; trả dư mốc; khoản chưa có giá; hợp đồng vỡ (thất thoát 71 tr); nhóm sắp hết (≥90%).
7. **Khoản chi gần đây** (8 dòng) + nút "Thêm khoản chi".

### 6.2 Sổ chi (`/expenses`)
- Bảng lọc/tìm: ngày, hạng mục, NCC, trạng thái (Đã TT / Chưa TT / Chưa có giá / Tạm tính / Cọc), khoảng tiền. Tổng theo bộ lọc ở chân bảng.
- Sửa nhanh inline; **chuyển hạng mục** 1 click; xóa mềm; lịch sử thay đổi (AuditLog) xem được.
- **Nhập nhanh (Quick add)** — luồng quan trọng nhất trên điện thoại:
  - Ô văn bản cho dán nhiều dòng, ví dụ:
    ```
    đèn tròn tường 252500
    2 foam đen : 294000
    cọc đá bếp 10 triệu
    lavabo master 2tr5
    ```
  - Parser hiểu: `252500`, `1.231.056`, `10 triệu`, `10tr`, `2tr5`, `1tr1`, `450k`, `250` (khi ngữ cảnh là tiền vận chuyển nhỏ → hỏi lại), số lượng đầu dòng.
  - Từ khóa "cọc" → isDeposit; "chưa thanh toán/chưa trả/nợ" → UNPAID; "chưa có giá/chưa báo số" → amount NULL.
  - Tự đoán hạng mục bằng KeywordRule + lịch sử; hiển thị bảng **xem trước** để xác nhận/sửa từng dòng rồi mới lưu. Lưu xong cập nhật KeywordRule.
  - Hiện "Tổng đợt này" trước khi xác nhận.
- Đính kèm ảnh hóa đơn/chuyển khoản cho mỗi khoản.

### 6.3 Hạng mục (`/categories`)
- Cây 2 cấp nhóm → mục; cột: dự toán/giá trị HĐ, phát sinh, dự kiến, đã chi, còn lại, %, trạng thái.
- Thêm/đổi tên/sắp xếp/lưu trữ mục; đặt dự toán ở cấp nhóm **hoặc** cấp mục (cảnh báo nếu đặt cả hai gây trùng).
- Trang chi tiết mục: danh sách khoản chi, biểu đồ tích lũy theo thời gian.

### 6.4 Nhà thầu & hợp đồng (`/contracts`)
- Danh sách hợp đồng với tiến độ thanh toán (vd. thầu chính 1.576 / 1.816 tr = 87%).
- Chi tiết: mốc thanh toán (kế hoạch, đã trả, chênh lệch), phát sinh (ước tính → quyết toán), ghi chú, tệp hợp đồng.
- Hành động: **Ghi thanh toán mốc** (tự điền số kế hoạch), **Phân bổ** 1 khoản cho mốc + phát sinh, **Quyết toán phát sinh**, **Đánh dấu vỡ hợp đồng/bỏ trốn** → mở checklist: lưu bằng chứng (ảnh, tin nhắn, sao kê), ngày trình báo, ghi chú; tạo mục "làm lại" liên kết; ghi nhận **thu hồi** sau này.

### 6.5 Công nợ (`/debts`)
- Nhóm theo nhà cung cấp: đã lấy, đã trả, còn nợ, số khoản chưa có giá, dòng tạm tính.
- Hành động "**Chốt sổ**": nhập tổng thật → hệ thống thay dòng tạm tính, hiển thị chênh lệch; "**Thanh toán**" một phần hoặc toàn bộ.

### 6.6 Kế hoạch mua (`/plan`)
- 3 đợt: **Ngay bây giờ** / **Lắp thiết bị** / **Trước khi dọn vào**. Mỗi dòng: SL, ĐVT, giá tầm trung, giá tiết kiệm, có thể hoãn, trạng thái, ghi chú.
- Tổng theo đợt và toàn bộ (có dự phòng %), so sánh 2 mức giá.
- Kéo thả đổi đợt; "Đánh dấu đã mua" → mở form khoản chi điền sẵn (chống tính trùng, mục 5.6).

### 6.7 Báo cáo & dữ liệu (`/reports`)
- Xuất Excel giữ cấu trúc 4 tab như file hiện tại (Tổng quan, Chi tiết, Sổ chi lẻ, Kế hoạch mua), số tổng đã tính sẵn.
- Xuất PDF 1 trang "Tình hình tài chính" (cho người nhà xem).
- **Import** file Excel hiện tại (`Quan_ly_chi_phi_lam_nha_chi_tiet.xlsx`): đọc tab Chi tiết (nhóm/mục/dự toán/phát sinh/đã chi trực tiếp) + Sổ chi lẻ + Kế hoạch mua. Có màn hình xem trước & báo lỗi dòng.

### 6.8 Cài đặt (`/settings`)
Tên dự án, ngân sách, % dự phòng, ngưỡng "sắp hết" (mặc định 90%), quản lý link chia sẻ chỉ xem, sao lưu/khôi phục (JSON).

---

## 7. Yêu cầu phi chức năng

- **Đúng số là ưu tiên số 1.** Không cache số tổng ở client mà không có cơ chế làm mới; sau mỗi thao tác ghi, dashboard cập nhật ngay.
- Mobile-first: thao tác nhập 1 khoản ≤ 3 lần chạm sau khi mở app; nút "+" nổi cố định.
- Hiệu năng: dashboard < 1s với 5.000 khoản chi.
- Accessibility: tương phản AA, điều hướng bàn phím, nhãn aria cho biểu đồ (kèm bảng số liệu ẩn).
- Dữ liệu tài chính riêng tư: mặc định yêu cầu đăng nhập; link chia sẻ chỉ đọc, thu hồi được.
- Sao lưu tự động hằng ngày (file JSON) khi chạy local.

---

## 8. Design system — "Minimal stylist"

Tinh thần: **yên tĩnh, rõ ràng, sang**. Nhiều khoảng trắng, ít màu, chữ số là nhân vật chính.

**Màu (light):**
| Token | Giá trị | Dùng cho |
|---|---|---|
| `--bg` | `#FAFAF8` | nền trang |
| `--surface` | `#FFFFFF` | thẻ |
| `--border` | `#E8E6E1` | viền 1px |
| `--ink` | `#1C1B19` | chữ chính, số lớn |
| `--muted` | `#7A766F` | nhãn, chú thích |
| `--accent` | `#2F5D50` (xanh rêu đậm) | 1 màu nhấn duy nhất: tiến độ, nút chính, series "đã chi" |
| `--accent-soft` | `#DCE7E2` | series "dự kiến", nền chip |
| `--danger` | `#B3261E` | vượt ngân sách, thất thoát |
| `--warning` | `#A15C07` | sắp hết, chưa có giá, công nợ |
Dark mode: nền `#121211`, surface `#1A1A18`, border `#2A2926`, ink `#F2F1EE`, muted `#9C988F`, accent `#7FB7A4`.

**Chữ:** `Be Vietnam Pro` (hiển thị tiếng Việt chuẩn) cho toàn bộ; số dùng `font-variant-numeric: tabular-nums`. Thang: 12 / 14 / 16 / 20 / 28 / 40 (số KPI). Tiêu đề chữ thường đậm vừa (600), không viết HOA toàn bộ.

**Bố cục:** lưới 8px; thẻ bo 14px, viền 1px, **không đổ bóng** (chỉ bóng rất nhẹ khi hover); khoảng cách giữa thẻ 24px; sidebar trái thu gọn được (desktop), tab bar dưới (mobile).

**Biểu đồ:** đơn sắc theo accent + xám; không lưới dày (chỉ đường ngang mảnh); nhãn trực tiếp trên thanh thay vì chú giải khi được; tooltip trắng, viền mảnh. Đỏ/cam chỉ dùng cho tín hiệu cảnh báo.

**Định dạng số:**
- Đầy đủ: `2.243.690.810 ₫` (dấu chấm phân cách nghìn).
- Rút gọn trên thẻ/biểu đồ: `2,24 tỷ`, `256,3 tr`, `950 k`.
- Âm (vượt): `−529 tr` màu danger, có chữ "Vượt" đi kèm (không chỉ dựa vào màu).
- Ngày: `15/12/2026`.

**Vi tương tác:** chuyển cảnh 150–200ms; số KPI đếm lên nhẹ khi tải; skeleton khi chờ; trạng thái rỗng có câu hướng dẫn ngắn.

---

## 9. Dữ liệu mẫu & tiêu chí nghiệm thu

`seed-data.json` chứa dữ liệu thật trích từ file Excel ngày 15/12/2026: 9 nhóm, 76 mục, 11 khoản trả trực tiếp (chủ yếu các đợt thầu chính), 123 dòng sổ chi lẻ, 32 dòng kế hoạch mua, và `expected_kpis`.

Viết script `prisma/seed.ts` nạp file này (chuyển "khoản trả trực tiếp" thành Expense gắn Milestone tương ứng; nhóm 2 tạo Contract "Thầu chính" với mốc từ các mục 2.1–2.12; mục 7.2 tạo Contract gỗ tự nhiên trạng thái TERMINATED_DEFAULT).

**Kiểm thử bắt buộc (Vitest), với seed phải ra đúng:**
| Chỉ số | Kỳ vọng |
|---|---|
| Đã chi | **2.243.690.810** |
| Còn lại so với ngân sách | 256.309.190 |
| % ngân sách đã chi | 89,75% |
| Công nợ | 26.745.000 |
| Số khoản chưa có giá | 2 |
| Còn phải trả theo HĐ / dự toán | 470.861.330 |
| Dự báo tổng chi | 2.741.297.140 |
| Kế hoạch mua còn lại – tầm trung / tiết kiệm | 287.700.000 / 204.100.000 |
| Dự báo khi hoàn thiện – tầm trung / tiết kiệm | 3.028.997.140 / 2.945.397.140 |
| Thầu chính: tổng / đã trả / còn lại | 1.816.514.858 / 1.576.014.858 / 240.500.000 |
| Thất thoát (hợp đồng vỡ) | 71.000.000 |

**Kịch bản E2E (Playwright):**
1. Dán 9 dòng vào Nhập nhanh → xem trước đúng hạng mục/số tiền → lưu → Đã chi tăng đúng tổng.
2. Thêm khoản "nêm + ke ốp gạch" không có giá, chưa TT → "Chưa có giá" tăng 1, Đã chi không đổi.
3. Chốt sổ nhà cung cấp sơn với tổng 62.000.000 → dòng tạm tính được thay, công nợ = 62tr − đã trả.
4. Ghi thanh toán GĐ10 161tr → thầu chính còn 79,5tr; dự báo tổng **không đổi** (đã nằm trong cam kết).
5. Đánh dấu dòng kế hoạch "Máy sấy" đã mua với 7tr → planRemain giảm đúng giá kế hoạch × (1+5%), Đã chi tăng 7tr.
6. Ghi thu hồi 20tr từ thầu gỗ → Thất thoát còn 51tr, Đã chi giảm 20tr.
7. Mở link chia sẻ chỉ xem → thấy dashboard, không có nút sửa.

---

## 10. Lộ trình triển khai (để Claude Code làm theo thứ tự)

1. **Khởi tạo** dự án, design tokens, layout (sidebar/tab bar), font, dark mode.
2. **Schema Prisma + seed + `lib/finance`** với toàn bộ unit test ở mục 9 — *không làm UI trước khi test xanh*.
3. **Sổ chi + Nhập nhanh** (parser có unit test cho các định dạng số tiền tiếng Việt).
4. **Dashboard** đầy đủ các khối mục 6.1 + drawer "Số này gồm những gì?".
5. **Hạng mục, Hợp đồng, Công nợ.**
6. **Kế hoạch mua** + chống tính trùng.
7. **Import/Export Excel, PDF, PWA, chia sẻ chỉ xem, sao lưu.**
8. **Hoàn thiện**: E2E, accessibility, trạng thái rỗng, hiệu năng.

Mỗi bước: commit riêng, cập nhật `README.md` (cách chạy) và `DECISIONS.md` (lựa chọn kỹ thuật).

---

## 11. Định nghĩa thuật ngữ (cho UI)

| Thuật ngữ | Nghĩa |
|---|---|
| Đã chi | Tiền đã thực sự trả (kể cả tiền mất do thầu bỏ trốn) |
| Công nợ | Hàng đã lấy, đã có giá, chưa trả |
| Chưa có giá | Hàng đã lấy, chưa biết số tiền |
| Tạm tính | Số ước để theo dõi, sẽ thay bằng số chốt |
| Còn phải trả theo HĐ / dự toán | Phần chưa trả của các hợp đồng/dự toán đã cam kết |
| Dự báo tổng chi | Đã chi + công nợ + còn phải trả theo HĐ |
| Dự báo khi hoàn thiện | Dự báo tổng chi + kế hoạch mua còn lại (kèm dự phòng) |
| Thất thoát | Tiền đã trả cho hợp đồng bị vỡ mà không nhận lại được |
| Phát sinh | Chi phí ngoài giá trị hợp đồng ban đầu |
