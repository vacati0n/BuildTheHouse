# Quyết định kỹ thuật

Ghi lại các lựa chọn đã chốt và lý do, để sau này không phải đoán lại.

## Bước 1 — Khởi tạo

### Next.js 15.5.29 (App Router), không phải 15.1.x
Bản 15.1.6 nằm trong diện cảnh báo bảo mật (CVE-2025-66478). Đã nâng lên bản
15.x ổn định mới nhất. Không dùng `^15.6.0` vì bản đó chưa tồn tại.

### Tailwind CSS v4, không dùng shadcn/ui
Toàn bộ design token ở mục 8 được khai báo một lần trong `app/globals.css`
(`@theme inline` + biến CSS cho light/dark). Component tự viết trong
`components/ui/` — bộ này chỉ cần 6 primitive, kéo cả shadcn/ui về sẽ mang theo
Radix và một lớp style phải gỡ ra để hợp với "Minimal stylist" (không shadow,
viền 1px, bo 14px).

### Dark mode bằng `@custom-variant dark` + class trên `<html>`
Kèm `THEME_SCRIPT` chạy đồng bộ trước khi render để không nháy sáng.

## Bước 2 — Dữ liệu và lõi tính toán

### Tiền là `BigInt`, không bao giờ là float
Cột tiền trong Prisma là `BigInt`, mọi phép tính trong `lib/finance/` làm trên
`bigint`. Chỉ đổi sang `number` ở ranh giới DTO gửi xuống client (VND luôn nhỏ
hơn 2^53 nên an toàn). Đây là yêu cầu bắt buộc của mục 7: sai số 1 đồng cũng
là sai.

### Prisma 6.12.0 (ghim cứng), không phải bản mới nhất
`prisma@latest` lúc cài trỏ vào một bản release candidate (8.0.0-rc) và kéo theo
vài gói có cảnh báo bảo mật. 6.12.0 là bản ổn định mới nhất **nằm ngoài** dải
cảnh báo `6.13.0-dev.1 – 7.10.0`, và không cần biên dịch native (Prisma 7 dùng
driver adapter + better-sqlite3, biên dịch trên Windows rất dễ hỏng).

### SQLite, không dùng enum của Prisma
SQLite không hỗ trợ enum. Các trường kiểu enum khai báo là `String`, kèm chú
thích `///` liệt kê giá trị hợp lệ, và được ràng buộc lại bằng union type của
TypeScript + Zod ở tầng action. Đổi lại: không có ràng buộc ở tầng DB, nên mọi
đường ghi đều phải đi qua `lib/actions/`.

### Chuẩn hoá Unicode NFC — bắt buộc
`seed-data.json` dùng Unicode NFD còn mã nguồn dùng NFC, nên
`"Bảo hành…".startsWith("Bảo hành")` trả về `false` một cách im lặng: loại mốc
HANDOVER/RETENTION không được gán, tiền giữ bảo hành tính ra 0 thay vì
48.300.000. `lib/text.ts` cung cấp `nfc()` (chuẩn hoá) và `fold()` (bỏ dấu để
tìm kiếm). Mọi văn bản từ ngoài vào — seed, import Excel, ô tìm kiếm — phải qua
`nfc()` trước khi so sánh.

### `lib/finance/` là TypeScript thuần, không import gì từ UI hay Prisma
Nhận vào một `Snapshot` (object thường), trả ra số. Nhờ vậy test chạy không cần
database: `tests/unit/helpers/seed-snapshot.ts` dựng `Snapshot` thẳng từ
`seed-data.json`. Có thêm `tests/unit/seed-db.test.ts` đi qua SQLite thật để
chắc rằng tầng Prisma không làm lệch số.

### `buildIndex()` dựng sẵn mọi Map một lần
Gồm cả `paidByMilestone` / `paidByVariation`, nếu không thì thống kê hợp đồng sẽ
là O(số mốc × số khoản chi). Mục tiêu hiệu năng: dashboard dưới 1 giây với 5.000
khoản chi.

### `amount = NULL` nghĩa là "chưa có giá"
Không bao giờ cộng vào bất kỳ tổng nào, nhưng luôn được đếm và hiện trong danh
sách riêng. Không dùng 0 để thay, vì 0 là một con số hợp lệ.

### Phân bổ khoản chi (`ExpenseAllocation`)
Một lần chuyển tiền có thể trả cho nhiều đích. Đợt 2 trả 192 triệu được tách
162 triệu cho mốc "GĐ2" + 30 triệu cho phát sinh móng — chính cách tách này tạo
ra badge "Trả dư 1.000.000" mà mục 9 yêu cầu.

### `kindRemaining()` cộng dồn theo loại mốc rồi mới cắt âm một lần
Nếu cắt âm ở từng mốc thì khoản trả dư 1 triệu ở GĐ2 bị bỏ qua, và
`remainingBeforeHandover + retention` không còn bằng `remaining`.

### Hợp đồng gắn với một hạng mục sẽ "hút" các khoản chi của hạng mục đó
Nhà thầu gỗ tự nhiên bỏ chạy sau khi nhận 71 triệu, không có mốc nào. Hợp đồng
gắn hạng mục (`itemId`) tính luôn các khoản chi trên hạng mục đó dù không khai
báo liên kết; hợp đồng gắn nhóm thì chỉ tính liên kết tường minh, nếu không sẽ
đếm trùng với hợp đồng chính.

### Thu hồi lưu dưới dạng khoản chi âm (`kind = RECOVERY`)
`loss = Σ đã trả cho hợp đồng vỡ − Σ thu hồi`. Cách này làm tiền thu hồi giảm
đúng một lần ở cả "Đã chi" lẫn "Thất thoát".

### Vitest 5.1.2
Bản 2.1.8 kéo theo cảnh báo RCE của `tinypool`. Nâng thẳng lên bản mới nhất
(phải gỡ rồi cài lại vì xung đột peer `vite`).

### Cảnh báo bảo mật còn chấp nhận
`glob` / `unzipper` / `uuid` đi kèm `exceljs@4.4.0`, upstream chưa có bản vá.
Chấp nhận vì exceljs chỉ chạy phía máy chủ, trên file do chính chủ nhà đã đăng
nhập tải lên. `postcss 8.4.31` nằm trong bundle riêng của Next, không gỡ được.

## Bước 3 — Nhập nhanh

### Bộ đọc tiền tự viết, không dùng thư viện
Phải hiểu "1tr1", "250k", "2tr5", "13.740.000", "1,5 tỷ" — không thư viện nào
làm đúng cả. `lib/parse/money.ts` có test cho từng dạng.

### Số dưới 1.000 được hiểu là nghìn, nhưng phải nói ra
Gõ "250" thì hiểu là 250.000 và hiện kèm dòng giải thích "250 hiểu là 250.000 ₫"
(`confidence: "assumed"`). Số từ 1.000 đến dưới 10.000 giữ nguyên nhưng vẫn gắn
cờ nghi ngờ. Đoán mò mà im lặng thì nguy hiểm hơn là đoán sai mà nói rõ.

### Cụm trạng thái bị gỡ ra trước khi dò tiền
`findMoneyAtEnd` neo vào cuối chuỗi, nên "sơn chống thấm 13.740.000 chưa trả"
sẽ không khớp. Giải pháp: gỡ các cụm "chưa trả", "chưa có giá", "tạm tính" ra
một bản sao để dò tiền, nhưng cắt token tiền khỏi chuỗi gốc để lấy mô tả.

### Gợi ý hạng mục bằng `KeywordRule` học từ dữ liệu cũ
Seed học 307 cụm từ khoá từ mô tả của 123 khoản chi có sẵn. Mỗi lần người dùng
sửa hạng mục, luật được cập nhật. Không dùng AI/embedding: offline, tức thì,
và giải thích được vì sao đoán ra hạng mục đó.

## Bước 4–5 — Giao diện

### Xác thực bằng cookie ký HMAC, không dùng Auth.js
Chỉ có hai vai: chủ nhà (mật khẩu, sửa được) và người xem (link chia sẻ, chỉ
đọc). Auth.js mang theo adapter, provider và bảng phụ cho một bài toán 60 dòng.
Cookie `qlxn_session` ký bằng HMAC-SHA256, `HttpOnly` + `SameSite=Lax`; phiên
của người xem kiểm tra lại `ShareLink.revokedAt` ở mỗi request nên thu hồi link
có hiệu lực ngay.

### Mọi Server Action gọi `requireOwner()` ở dòng đầu
Kiểm tra quyền ở phía máy chủ, không tin vào việc giao diện đã ẩn nút.
`OwnerOnly` / `useReadOnly` chỉ để giao diện gọn mắt.

### Làm mới dữ liệu bằng `force-dynamic` + `router.refresh()`, không dùng `revalidatePath`
`revalidatePath("/", "layout")` trả về cây RSC gốc ở `/`, khiến trình duyệt
nhảy về dashboard sau mỗi thao tác ghi. Mọi trang trong `(main)` đã là
`force-dynamic` nên không có cache máy chủ để vô hiệu hoá; `router.refresh()`
là đủ và đúng. `revalidateAll()` giữ lại như một hàm rỗng có chú thích để không
ai vô tình thêm lại.

`components/use-action.ts` gọi `router.refresh()` **trước** `onSuccess()`: lệnh
làm mới phát đi từ một component vừa bị gỡ (hộp thoại đóng) sẽ bị bỏ qua, và màn
hình đứng yên với số cũ — đúng cái lỗi mà mục 7 cấm.

### Xoá mềm (`deletedAt`), không xoá hẳn
Yêu cầu có lịch sử sửa đổi. `AuditLog` ghi lại mọi thao tác ghi kèm giá trị
trước/sau.

### "Chốt sổ" thay thế, không cộng thêm
Khi cửa hàng báo tổng tiền cuối kỳ, các dòng tạm tính / chưa có giá của nhà cung
cấp đó bị xoá mềm và thay bằng **một** dòng chốt sổ. Nếu cộng thêm thì tổng sẽ
bị đếm hai lần.

### Biểu đồ Recharts, kèm bảng dữ liệu ẩn
Mỗi biểu đồ có một `<table class="sr-only-table">` chứa đúng số liệu đang vẽ, để
đọc được bằng trình đọc màn hình (mục 7).

### Số rút gọn trên thẻ, số đầy đủ trong tooltip
Thẻ KPI hiện "2,24 tỷ" (`aria-hidden`), kèm `title` và một `sr-only` chứa số
đầy đủ. Vượt ngân sách hiện chữ "Vượt" bên cạnh màu đỏ — không bao giờ chỉ dùng
màu để truyền tin.

## Bước 6 — Kế hoạch mua

### Một dòng kế hoạch chỉ được cộng vào dự báo khi còn ở trạng thái TODO
"Đã mua" và "Hoãn" đều bị loại. Nhờ vậy `planRemainMid` của mục 5.5 luôn là
"phần còn phải mua", không phải "tổng kế hoạch ban đầu".

### Chống tính trùng bằng liên kết `Expense.planLineId`, không bằng việc xoá dòng
Khi đánh dấu đã mua, khoản chi được tạo kèm `planLineId` và dòng kế hoạch chuyển
sang DONE. Dòng vẫn nằm đó để còn so dự tính với giá thật ("đắt hơn dự tính
2.000.000"). Gỡ liên kết thì dòng tự quay lại TODO và được cộng vào dự báo trở
lại — xoá dòng sẽ mất luôn phần đối chiếu này.

### Sau khi Nhập nhanh, hệ thống hỏi chứ không tự gắn
`suggestPlanForExpenses` chỉ gợi ý khi điểm khớp ≥ 2 (trùng hạng mục, hoặc trùng
ít nhất một từ ≥ 3 ký tự trong tên) và mỗi dòng kế hoạch chỉ được gợi ý một lần
cho mỗi đợt nhập. Tự động gắn sai sẽ làm dự báo tụt xuống mà người dùng không
biết vì sao — nguy hiểm hơn là bỏ sót.

### So khớp tên bỏ dấu
`suggestPlanLines` dùng `fold()` của `lib/text.ts`, nên gõ "den op tran" vẫn ra
"Đèn ốp trần". Trước đó hàm này chỉ `toLowerCase()`, không khớp được tiếng Việt
có dấu gõ thiếu.

### Kéo thả có kèm ô chọn đợt
Kéo thả không dùng được bằng bàn phím và trên màn hình đọc, nên mỗi dòng có thêm
một `<select>` "Chuyển … sang đợt khác" làm việc y hệt (mục 7 — điều hướng bằng
bàn phím).

### Thứ tự trong đợt lưu bằng `sortOrder` cách nhau 10
Mỗi lần thả, cả đợt được đánh số lại 10, 20, 30… trong một transaction. Cách này
đơn giản và không bao giờ đụng số, đổi lại mỗi lần kéo ghi lại vài chục dòng —
chấp nhận được với quy mô vài chục món.

## Bước 7 — Báo cáo, dữ liệu, PWA

### Làm mới màn hình: `revalidatePath` theo từng đường dẫn
Đây là chỗ đã sai hai lần, nên ghi lại cho rõ.

- `revalidatePath("/", "layout")` trả về cây RSC gốc `/`, nên sau mỗi thao tác
  ghi trình duyệt nhảy về trang Tổng quan. **Không dùng.**
- Chỉ dựa vào `router.refresh()` ở phía client thì *đa số* trường hợp chạy đúng,
  nhưng thỉnh thoảng lệnh làm mới bị bỏ qua và màn hình đứng lại với số cũ —
  đúng điều mục 7 cấm. Lỗi này khó thấy vì nó không xảy ra mọi lần.
- Cách đang dùng: `revalidateAll()` gọi `revalidatePath(path)` cho **từng** trang.
  Phản hồi của Server Action khi đó mang theo cây mới của đúng trang người dùng
  đang mở, không điều hướng đi đâu. `router.refresh()` giữ lại làm lớp dự phòng.

### Service worker không cache trang và API
Chỉ cache tài nguyên tĩnh có vân tay. Mất mạng thì hiện trang `offline.html`
chứ không hiện số cũ: một con số sai nằm trong cache nguy hiểm hơn là không mở
được trang (mục 7). Service worker cũng chỉ đăng ký ở bản production, vì ở chế
độ phát triển nó giữ lại bundle cũ và làm rối việc sửa code.

### PDF bằng hộp thoại in của trình duyệt, không dùng thư viện PDF
Trang `/reports/print` là HTML có stylesheet in sẵn. Thư viện PDF sẽ kéo thêm
vài MB và phải nhúng font tiếng Việt riêng, đổi lại chẳng đẹp hơn bản in của
trình duyệt. "Lưu thành PDF" nằm ngay trong hộp thoại in.

### Nhập Excel: dò cột theo nghĩa, luôn xem trước
Tên tab và tên cột được dò bằng `fold()` (bỏ dấu, không phân biệt hoa thường) và
so khớp một phần, vì file thật hay có thêm dòng tiêu đề, cột trống hay viết tắt
khác nhau. Dòng tổng cộng ("Tổng đã trả", "Cộng ĐỢT 1"…) bị bỏ qua — đọc nhầm
chúng thành khoản chi sẽ làm tổng gấp đôi, và chính file do app xuất ra cũng có
những dòng ấy.

Nhập chỉ **thêm và cập nhật**, không xoá gì, và dòng có lỗi thì bỏ qua chứ không
chặn cả file. Nhập nhầm vẫn còn dữ liệu cũ để đối chiếu.

### "Khoản lớn / chi lẻ" trong tab Tổng quan được định nghĩa lại
File Excel cũ tách theo tab: những gì gõ ở tab trả trực tiếp là "khoản lớn", còn
lại là "chi lẻ" — một thói quen ghi chép, không suy ra được từ dữ liệu (71tr trả
thầu gỗ nằm ở nhóm "lớn" còn 46tr trả thầu gỗ công nghiệp lại nằm ở nhóm "lẻ").
Bản xuất dùng một cách tách có quy tắc rõ ràng: khoản nào gắn vào mốc, phát sinh
hoặc vào hạng mục có hợp đồng thì là "trả theo hợp đồng", còn lại là "chi lẻ
khác". Nhãn trong file ghi đúng như vậy để không ai nhầm với cách tách cũ.

### `lib/excel/*` và `lib/backup-core.ts` KHÔNG import `server-only`
Chúng là hàm thuần: nhận dữ liệu, trả dữ liệu, không đụng session hay database.
Nhờ vậy unit test và script dòng lệnh dùng lại được. Việc kiểm tra quyền nằm ở
route và ở Server Action gọi chúng.

### Link chia sẻ là Route Handler, không phải page
Next.js chỉ cho đặt cookie trong Route Handler hoặc Server Action. Viết
`/share/[token]` thành page thì lúc chạy đổ lỗi 500 "Cookies can only be
modified in a Server Action or Route Handler" — typecheck không bắt được.

### Người xem qua link chia sẻ vẫn vào được trang đăng nhập
Trước đó `/login` chuyển hướng mọi phiên đã đăng nhập về `/`, nên người xem bị
kẹt trong chế độ chỉ xem, không có đường đăng nhập làm chủ nhà. Giờ chỉ chủ nhà
mới bị chuyển hướng, và trang đăng nhập có thêm nút thoát link chia sẻ.

### Trang chỉ dành cho chủ nhà thì nói rõ lý do, không ném lỗi
`/settings` gọi `getSession()` rồi hiện một thẻ giải thích, thay vì
`requireOwner()` ném lỗi và cho ra trang 500.

### Test `seed-db` tự dựng database riêng
Trước đó nó đọc thẳng `dev.db`, nên mỗi lần thử tay trên trình duyệt lại làm
test đỏ — mà test đỏ vì dữ liệu thử nghiệm thì chẳng nói lên điều gì. Giờ nó tạo
một file SQLite tạm, chạy `prisma db push` + seed vào đó rồi xoá đi.

## Bước 8 — Hoàn thiện

### Kiểm thử đầu-cuối chạy trên database và cổng riêng
`playwright.config.ts` dựng lại `prisma/e2e.db` từ seed trước mỗi lần chạy và
khởi động máy chủ ở cổng 3100 — không bao giờ đụng `dev.db` hay cổng 3000. Một
máy chủ thứ hai ở cổng 3101 chạy trên `prisma/e2e-empty.db` (dự án trống) để
kiểm tra trạng thái rỗng. Các kịch bản chạy tuần tự (`workers: 1`) vì chúng ghi
vào cùng một database và kịch bản sau nhìn thấy dữ liệu kịch bản trước để lại.

### Màn hình gắn `data-kpi` / `data-plan-total` cho kiểm thử
Thẻ KPI hiện số rút gọn ("2,24 tỷ") và còn có hiệu ứng đếm lên, nên đọc chữ trên
màn hình để so sánh thì vừa mong manh vừa sai. Mỗi thẻ mang thêm `data-value` là
số đồng đầy đủ; kiểm thử so `bigint`, đúng tinh thần mục 7.

### Luật gợi ý dòng kế hoạch được siết chặt
Luật cũ (trùng một từ là đủ) cho ra gợi ý sai hàng loạt: "sơn chống thấm" khớp
"Máy nước nóng NLMT 180L (**Sơn** Hà / Đại Thành)", "đèn ốp trần **phòng khách**"
khớp "Rèm cửa 2 lớp + màn (4 PN + **phòng khách**)". Dán 9 dòng vào Nhập nhanh
thì 6 dòng bị gợi ý nhầm.

Gợi ý sai nguy hiểm hơn là không gợi ý: bấm "đã mua" nhầm dòng thì một món vẫn
phải mua lại biến mất khỏi dự báo. Luật mới: bỏ từ chung (dùng chung bộ từ với
`lib/keywords.ts`), phải trùng **ít nhất hai** từ có nghĩa, và số từ trùng phải
phủ ít nhất 40% tên dòng kế hoạch — trừ khi khoản chi nằm đúng hạng mục của dòng
ấy, khi đó một từ là đủ. Sau khi sửa: 9 dòng trên không còn gợi ý sai nào, các
trường hợp khớp thật vẫn khớp.

### Hai màu trong bảng màu mục 8 được đậm thêm cho đủ AA
Mục 8 ghi `--muted: #7A766F` và `--warning: #A15C07`, nhưng mục 7 đòi tương phản
AA (4,5:1). Đo thật: muted chỉ đạt 4,32:1 trên nền `#FAFAF8` và 4,11:1 trên
`#F5F4F1`; warning đạt 4,45:1 trên nền `--warning-soft`. Hai yêu cầu đá nhau, và
"đọc được" thắng "đúng mã màu": `#6E6A63` (4,89:1 ở nền khó nhất) và `#9A5806`
(4,78:1). Nhìn gần như không khác. Bảng màu chế độ tối đã đạt sẵn, giữ nguyên.

Chỗ dùng `opacity-70` trong thẻ dự báo cũng bị bỏ: nó kéo chữ xuống 2,56:1.

### Biểu đồ: ẩn ruột SVG khỏi trình đọc màn hình
Recharts sinh ra hàng chục `<path role="img">` không tên. `ChartShell` giữ
`role="img"` + nhãn ở ngoài, còn ruột thì `aria-hidden` và bị gỡ `tabindex` (một
`MutationObserver` theo dõi vì Recharts vẽ lại khi đổi kích thước). Trình đọc màn
hình đọc nhãn và **bảng số** đi kèm — vốn đã có sẵn trong `ChartShell`.

### Hộp thoại dùng chung một cách cư xử bàn phím
`useModalKeys` (tách từ `Drawer`) khoá tiêu điểm, đóng bằng Esc, khoá cuộn nền và
trả tiêu điểm về chỗ cũ. Trước đó hộp Nhập nhanh tự dựng riêng nên **không đóng
được bằng Esc** và không khoá tiêu điểm.

### Sổ chi trống và sổ bị lọc hết là hai chuyện khác nhau
Trước đó cả hai đều hiện "Không có khoản chi nào khớp bộ lọc" — người dùng mới
mở app đi tìm cái bộ lọc không tồn tại. Giờ `ExpenseTable` nhận thêm
`totalInProject` để phân biệt.

### Hiệu năng
`npm run perf` nhân seed lên 5.000 khoản chi rồi đo đúng phần máy chủ làm mỗi
lần mở trang (đọc snapshot + dựng index + tính mọi chỉ số), lấy lần **chậm
nhất** trong 5 lần — người dùng cảm nhận lần chậm nhất. Kết quả: ~240 ms, ngưỡng
1.000 ms. Không cần cache, nên cũng không có cache nào có thể trả về số cũ.

## Trợ lý ghi chi (/chat)

### Bot chỉ ĐỀ NGHỊ, người dùng mới là người ghi
Mục 7 đặt "đúng số là ưu tiên số 1". Một mô hình ngôn ngữ ghi thẳng vào sổ thì
mâu thuẫn với chính điều đó: nó nghe nhầm một lần là sổ sai, mà sổ sai thì cả
dashboard, dự báo và công nợ sai theo. Nên luồng là **nhắn → thẻ xác nhận →
bấm Lưu**. Thẻ sửa được mọi ô, và trên màn hình ghi rõ "chưa có gì vào sổ cả".

### Hai lượt, parser trước Claude sau
Bộ phân tích ở `lib/parse/` đã làm được phần lớn việc: nó hiểu "1tr1", "450k",
"chưa trả", "tạm tính", và đoán hạng mục từ 307 từ khoá học từ chính sổ chi của
nhà này. Gọi Claude cho những câu ấy là trả tiền cho một việc đã xong, chậm hơn,
và mất mạng là tịt.

Nên `lib/chat/understand.ts` chạy parser trước. Chỉ khi parser **không chắc** —
thiếu số tiền, hoặc không đoán ra hạng mục — mới gọi Claude. Không có khoá API
thì app vẫn chạy, chỉ kém thông minh hơn, và nói thẳng điều đó ra màn hình thay
vì báo lỗi.

Phần quan trọng nhất của lượt 1 không phải "hiểu được nhiều" mà là **biết lúc
nào mình không hiểu**: `fullyUnderstood()` đòi có cả số tiền lẫn hạng mục, còn
`looksConversational()` chặn câu hỏi han trước khi parser kịp ghép bừa thành
khoản chi.

### Structured output thay vì để model tự viết JSON
`client.messages.parse()` + `zodOutputFormat` ép phản hồi đúng schema, nên không
có bước "đoán xem model trả về gì". Dùng `claude-opus-5-5`; `effort: "low"` vì
rút trích một câu ngắn là việc nhẹ. Danh sách 76 hạng mục nằm trong system
prompt và được `cache_control` — nó không đổi giữa các lượt.

### Câu trả lời của model vẫn bị kiểm lại (`lib/chat/map-draft.ts`)
Đúng schema không có nghĩa là đúng. `toDraft()` là chốt chặn:

- Số tiền phải là **số nguyên dương** dưới 1.000 tỷ. Gặp số thực, số âm, `NaN`
  hay số vô lý thì **bỏ trống** chứ không làm tròn — thà bắt gõ lại còn hơn ghi
  sai. Bỏ trống thì khoản đó thành "chưa có giá", tức là không cộng vào tổng nào.
- Mã hạng mục phải có thật; mã lạ thì để trống cho người dùng chọn.
- Nhà cung cấp chỉ nối với tên **đã có trong sổ**, không tự tạo mới: một cái tên
  gõ sai sẽ đẻ ra nhà cung cấp rác và làm công nợ sai.
- Ngày sai định dạng thì bỏ, không đoán.

Tách thành module riêng (không import SDK) nên test được mà không cần mạng —
13 trong 28 test của trợ lý nhắm vào đúng chốt chặn này.

### Thẻ đi qua ranh giới server/client mang số tiền dạng CHUỖI
`bigint` không qua được ranh giới ấy của Next.js, và chuyển qua `number` thì mở
đường cho số thực. Nên `ChatDraft.amount` là chuỗi chữ số, đổi về `bigint` ngay
khi dùng.

### Kiểm thử đầu-cuối chạy không có khoá API
Máy chủ E2E không nhận `ANTHROPIC_API_KEY`, nên `/chat` chỉ chạy lượt parser —
tất định, không tốn tiền, không phụ thuộc mạng. Kịch bản 8 kiểm đúng hai điều
quan trọng nhất: chưa bấm Lưu thì Đã chi không đổi, và bấm rồi thì tăng đúng số.
Kịch bản 8b kiểm bot **không bịa** khi không hiểu câu.

### `useModalKeys` giữ `onClose` trong ref
Nơi gọi truyền hàm viết thẳng tại chỗ nên nó đổi danh tính mỗi lần render; để
trong mảng phụ thuộc thì effect gỡ rồi gắn lại listener sau mỗi render, và mỗi
lần dọn dẹp lại trả tiêu điểm về nút cũ. Tiêu điểm bị giật ra khỏi hộp thoại và
có lúc nuốt luôn phím Esc — kiểm thử bàn phím chập chờn vì chuyện này.

## Nối web với backend .NET qua Keycloak

### Keycloak thay mật khẩu, nhưng không xoá mật khẩu

`KEYCLOAK_ISSUER` để trống thì app đăng nhập bằng `OWNER_PASSWORD` y như cũ.
Đây không phải "hai cửa cùng mở" — chỉ có một cửa, và cấu hình chọn cửa nào.

Lý do giữ lại: app này để chủ nhà theo dõi tiền xây nhà của mình. Bắt nó phải
có Docker, Postgres và Keycloak cùng chạy chỉ để mở xem đã chi bao nhiêu là
đánh đổi tồi. Toàn bộ 42 bài kiểm thử đầu-cuối chạy trên đường mật khẩu, nên
đường đó được kiểm thật ở mỗi lần chạy, không phải lối thoát hiểm mục rỗng.

### Link chia sẻ KHÔNG đi qua Keycloak

Người xem qua link chia sẻ vẫn vào thẳng, không cần tài khoản. Bắt họ đăng ký
tài khoản Keycloak để xem một trang chỉ-đọc là giết chính tính năng đó.

Hệ quả: phiên link chia sẻ không có token nên không gọi được backend. Đó là
đúng chứ không phải thiếu sót — link chia sẻ mở dữ liệu của app này, không mở
cả hệ thống phía sau.

Vì giờ có hai loại "người xem" đến từ hai đường khác hẳn nhau, chỗ hiển thị
phải nói đúng đường. Bản đầu dùng chung một câu "Bạn đang xem qua link chia
sẻ" cho cả hai, nên tài khoản `khach` đăng nhập bằng Keycloak lại bị báo là
đang dùng link chia sẻ — và đi tìm nút "thoát link chia sẻ" không liên quan gì
tới mình.

### Token nằm trong database, không nằm trong cookie

Cách hiển nhiên là nhét cả ba token vào cookie phiên. Đo trên token thật của
realm này: access 1.205 byte, refresh 786, id 1.065. Gói lại thành JSON, mã
base64url, thêm chữ ký HMAC thì ra **4.255 byte** — vượt giới hạn 4.096 của
trình duyệt. Cookie quá cỡ bị **bỏ im lặng**: không lỗi, không cảnh báo, người
dùng chỉ thấy đăng nhập xong lại quay về trang đăng nhập.

Hai lý do nữa, độc lập với kích thước:

- Realm xoay vòng refresh token sau mỗi lần dùng, nên mỗi lần làm mới là phải
  ghi lại. Next.js chỉ cho ghi cookie trong Server Action và Route Handler —
  không ghi được từ một Server Component đang render, mà đó chính là chỗ cần
  làm mới token để lấy dữ liệu.
- Có bảng `AuthSession` thì thu hồi phiên được thật: xoá dòng là phiên chết
  ngay. Cookie tự ký thì sống tới khi hết hạn, không gọi về được.

### Làm mới token: gộp các lần trùng nhau

Lỗi tìm được khi chạy thử, và là loại tệ nhất — chập chờn.

Trang Backend gọi hai API song song bằng `Promise.all`. Khi access token hết
hạn, **cả hai** cùng thấy hết hạn và cùng đem một refresh token đi đổi. Realm
bật `revokeRefreshToken` với `maxReuse: 0`, nên lần thứ hai bị Keycloak từ
chối — và code lúc đó coi mọi lỗi làm mới là "phiên chết", xoá luôn cả phiên.

Triệu chứng: nửa trang hiện số, nửa kia báo lỗi, và lần tải sau thì bị đá ra
đăng nhập lại. Chỉ xảy ra khi token hết hạn đúng lúc có nhiều request, tức là
cứ 5 phút một lần, tức là thường xuyên nhưng không bao giờ lặp lại y hệt.

Sửa bằng một `Map` giữ lần làm mới đang chạy của từng phiên: ai đến sau thì
chờ kết quả của người đi trước thay vì đổi lần nữa. Kiểm lại bằng đúng kịch
bản cũ — ép hạn về quá khứ rồi tải trang gọi hai API: cả hai đều chạy, refresh
token xoay đúng một lần, phiên còn sống.

**Giới hạn:** `Map` này nằm trong bộ nhớ của một tiến trình. Chạy nhiều bản
Next.js sau một bộ cân bằng tải thì hai tiến trình vẫn có thể cùng làm mới một
phiên. Lúc đó phải khoá ở tầng database (`SELECT ... FOR UPDATE`, hoặc một cột
`refreshingUntil`). Chưa làm vì app đang chạy một bản.

### Không trộn số của hai hệ vào Tổng quan

Backend .NET và app Next.js giữ hai cơ sở dữ liệu riêng, nên số của hai bên
khác nhau. Đưa số backend vào thẳng trang Tổng quan sẽ tạo ra một màn hình mà
người xem không biết con số nào đến từ đâu — hỏng đúng ưu tiên "đúng số là số
1" của mục 7.

Nên có một trang riêng, nói thẳng ngay đầu trang rằng đây là nguồn dữ liệu
khác. Thà một trang nữa còn hơn một con số không rõ gốc.

Khi nào thật sự muốn backend làm nguồn duy nhất thì đó là việc chuyển cả tầng
dữ liệu, không phải việc nối thêm: backend hiện mới có khoản chi và kế hoạch
mua, chưa có hợp đồng, công nợ, link chia sẻ, nhật ký hay báo cáo.

### Token đi theo từng người, không phải một khoá chung của app

Mỗi lần gọi backend mang access token của chính người đang đăng nhập. Dùng một
tài khoản dịch vụ chung cho cả app thì backend chỉ thấy "cái app" gọi: phân
quyền bên đó mất tác dụng (người chỉ có quyền xem vẫn ghi được), và dấu vết
kiểm toán ghi tên app thay vì tên người.

### Không kiểm chữ ký token ở phía web

`readClaims` đọc payload JWT mà không kiểm chữ ký. An toàn, vì token đó vừa
đến thẳng từ Keycloak qua kênh máy-chủ-tới-máy-chủ, không phải do trình duyệt
đưa lên. Nơi kiểm chữ ký là backend .NET, và nó kiểm thật — token bịa hay token
sửa chữ ký đều bị trả 401 (có bài kiểm trong `backend/scripts-smoke.sh`).

Kiểm thêm một lần ở web cần tải JWKS và xoay khoá, mà không chặn thêm được gì:
web không ra quyết định nào dựa trên token ngoài việc hiển thị tên.

### Đăng ký và quên mật khẩu để Keycloak lo, app không dựng trang riêng

App chỉ có hai đường dẫn mới — `/login/dang-ky` và một link trên trang đăng
nhập — và cả hai chỉ làm một việc: đẩy người dùng sang đúng trang của Keycloak
(`/protocol/openid-connect/registrations`).

Dựng trang riêng trong app nghĩa là dựng lại, bằng tay, những thứ realm đã có
và đã được kiểm: chính sách mật khẩu 12 ký tự, chống dò mật khẩu, sinh và kiểm
hạn token đặt lại mật khẩu, gửi email, chống trùng email. Mỗi cái dựng lại là
một chỗ để sai, mà sai ở đây thì sai về bảo mật.

Nặng hơn: app sẽ phải giữ quyền quản trị Keycloak để tạo được người dùng. Lúc
đó một lỗi trong app không còn là lỗi của app nữa mà mở được cả realm — realm
này còn cấp token cho ba service .NET phía sau.

`buildRegisterUrl()` giống hệt `buildAuthUrl()` trừ đường dẫn cuối, vì đây vẫn
là **một** luồng authorization code chứ không phải luồng thứ hai. Keycloak mở
form đăng ký trước, đăng ký xong thì đi tiếp đúng luồng ấy và quay về
`redirect_uri` như một lần đăng nhập thường.

Hệ quả bắt buộc nhớ: đường đăng ký **phải đặt cùng cặp cookie `state` +
`verifier`** như đường đăng nhập. Quên là callback từ chối với `kc=state` ngay
sau khi người ta vừa đăng ký xong — một thông báo chẳng nói gì về nguyên nhân.
Nên hai đường dùng chung đúng một hàm `startFlow()` trong `lib/oidc-start.ts`,
không chép đôi.

### Đăng ký tự do, nhưng chưa có vai trò thì chưa vào được

Mở `registrationAllowed` không phải là mở cửa. Tài khoản mới không có vai trò
nào, mà `mapRealmRoles()` trả `null` cho mọi thứ không phải `owner`/`viewer`,
nên callback xoá phiên vừa tạo và trả người dùng về trang đăng nhập.

Chỗ này mới là chỗ phải cẩn thận về mặt chữ nghĩa, không phải về mặt code:
thông báo `vaitro` cũ chỉ nói "tài khoản này không có quyền". Người vừa qua ba
bước đăng ký + xác minh email đọc câu đó sẽ tưởng đăng ký hỏng và đi đăng ký
lại. Thông báo mới nói đủ ba điều: tài khoản **đã** tạo xong, đang chờ cấp
quyền, và chủ nhà cấp ở đâu.

### Mật khẩu SMTP không bao giờ nằm trong file realm

`realm-xaynha-dev.json` có trong git, nên nó không được chứa bí mật nào. Cấu
hình Mailpit ghi sẵn trong đó được, vì Mailpit không có mật khẩu.

Cách "hiển nhiên" là viết `${env.SMTP_PASSWORD}` trong file realm. **Nó không
chạy**: Keycloak lấy nguyên chuỗi `${env.SMTP_PASSWORD}` làm giá trị. Lần trước
đúng cái bẫy này làm Keycloak chết lúc khởi động, vì chuỗi ấy không đạt chính
sách mật khẩu — và thông báo lỗi không nhắc gì tới biến môi trường.

Nên mọi bí mật được đặt **sau**, qua Admin API: `setup-dev-secrets.sh` cho mật
khẩu hai tài khoản thử, `setup-smtp.sh` cho SMTP. Đổi sang SMTP thật chỉ là sửa
`SMTP_*` trong `backend/infra/.env` rồi chạy lại script — không sửa file realm,
không dựng lại gì.

Có lý do thứ hai, độc lập: **file realm chỉ được nhập một lần**, lúc container
Keycloak sinh ra. Sửa file rồi `docker compose up -d` thì Keycloak đang chạy
không đọc lại. Nên mọi thay đổi realm phải làm hai chỗ — ghi vào file (cho máy
dựng mới) *và* vá sống qua Admin API (cho máy đang chạy). Đó là lý do có
`setup-login-flows.sh` dù file realm đã ghi sẵn đúng mấy cờ ấy. Cách "ép nhập
lại" bằng `docker compose down -v` là mất sạch user đã tạo — không bao giờ làm.

### Kiểm thử: cái gì có, cái gì không

Ba lớp, cố ý xếp theo thứ tự "chạy được ở đâu":

**Đơn vị, không cần gì cả** (`tests/unit/oidc.test.ts`, `oidc-session.test.ts`).
18 bài cho ánh xạ vai trò, PKCE và dựng địa chỉ chuyển hướng, phần lớn kiểm thứ
**không** được xảy ra: vai trò lạ không được vào, `code_challenge` không bao giờ
là `plain`, verifier không lọt vào địa chỉ gửi qua trình duyệt. Thêm 11 bài cho
việc làm mới token.

**Đầu-cuối không cần Keycloak** (`scenarios`, `a11y`, `empty`). Chạy với
`KEYCLOAK_ISSUER` để trống, tức là đi đường mật khẩu. Đây là lý do đường mật
khẩu không phải lối thoát hiểm mục rỗng: nó được kiểm ở mỗi lần chạy.

**Đầu-cuối có Keycloak thật** (`tests/e2e/keycloak.spec.ts`). Máy chủ thứ ba,
cổng 3102, database riêng, là chỗ duy nhất BẬT OIDC.

### Bộ Keycloak tự bỏ qua, không báo đỏ

Bộ này cần Docker với Keycloak đang chạy và mật khẩu trong `backend/infra/.env`.
Thiếu bất cứ thứ gì, cả nhóm tự bỏ qua kèm lý do đọc được, chứ không báo đỏ.

Vì một bài kiểm thử đỏ vì máy chưa chạy Docker sẽ bị người ta học cách phớt lờ
— rồi phớt lờ luôn cả lúc nó đỏ thật. Màu đỏ chỉ nên dành cho "code hỏng".

`tests/e2e/keycloak-env.ts` chỉ *đọc* và *dò*, không bao giờ đặt mật khẩu mặc
định. Mật khẩu hai tài khoản thử sinh ngẫu nhiên mỗi máy, nên đoán bừa thì được
một bộ test đỏ vì lý do chẳng liên quan gì tới code.

Nó còn vá sống client `xaynha-web` qua Admin API để thêm cổng 3102. File realm
đã khai cổng đó, nhưng realm chỉ được nhập một lần lúc container sinh ra: máy
nào chạy Keycloak từ trước khi có bộ test này thì Keycloak từ chối với `Invalid
parameter: redirect_uri` — một câu không nói gì về nguyên nhân thật.

### Bài quan trọng nhất là bài về lỗi đua tranh

Kịch bản 10 ép token hết hạn rồi tải trang gọi hai API song song, đòi **cả hai**
cùng ra số và phiên phải còn sống. Đó đúng là tình huống đã làm hỏng phiên của
người dùng (xem *Làm mới token: gộp các lần trùng nhau*).

Bài đơn vị tương ứng đã được thử bằng cách gỡ cơ chế ra: gỡ xong thì 3 bài đỏ.
Một bài kiểm thử chưa bao giờ đỏ được thì chưa biết nó có bắt được gì không.

### Kịch bản 7 và 8 đi thành cặp

7 chứng minh Keycloak **đang** nhớ phiên (vào lại không bị hỏi mật khẩu), 8
chứng minh sau khi đăng xuất thì **không** còn nhớ. Thiếu bài 7 thì bài 8 có
thể xanh vì một lý do hoàn toàn khác — ví dụ trình duyệt vốn chẳng giữ cookie
nào — và lúc đó nó không còn kiểm cái gì nữa.

### Phiên mồ côi khi quay vòng SSO — đã sửa

Kịch bản 7 đo được: đang đăng nhập mà đi lại `/login/keycloak` thì Keycloak trả
về ngay (nó còn nhớ phiên), app mở **một dòng mới** trong `AuthSession`, và dòng
cũ nằm lại cùng refresh token còn sống. Không ai dọn, không ai thu hồi — vì từ
lúc cookie trỏ sang dòng mới thì không còn đường nào với tới dòng cũ nữa, kể cả
`endSession`.

Chưa khai thác được từ bên ngoài: phải đọc được database mới chạm tới. Nhưng đó
là một chiếc chìa khoá còn dùng được bị bỏ quên trong ngăn kéo, và số dòng chỉ
tăng chứ không bao giờ giảm. Luồng đặt lại mật khẩu làm nó xảy ra thường xuyên
hơn hẳn, vì đặt xong người ta thường đăng nhập lại ngay.

**Chỗ sửa: `startSession` trong `lib/auth.ts`**, không phải `createAuthSession`.
`startSession` là nơi cookie bị ghi đè, tức đúng cái giây mà dòng cũ trở thành
không-với-tới-được. Đặt phần dọn ở đó thì mọi đường vào đều được phủ — đăng nhập
Keycloak, đăng nhập bằng mật khẩu, lẫn mở link chia sẻ — chứ không chỉ riêng
đường Keycloak.

**Chỉ dọn đúng dòng mà cookie này đang trỏ tới, không dọn mọi phiên cùng tên
người dùng.** Dọn theo tên người dùng thì thành một-phiên-một-người: chủ nhà mở
sổ trên máy tính ở nhà sẽ đá luôn cái điện thoại đang dùng ngoài công trường.
Chỗ rò rỉ là những dòng không ai với tới được, không phải việc có nhiều phiên.

Kịch bản 7 nay khẳng định đúng dòng cũ đã biến mất, chứ không chỉ đếm số dòng —
đếm thôi thì bài vẫn xanh cả khi dọn nhầm dòng mới và giữ lại dòng cũ.

**Còn lại chưa làm:** phiên của người dùng bỏ đi mà không đăng xuất vẫn nằm lại
tới khi cookie hết hạn 30 ngày. Những dòng đó vẫn với tới được bằng cookie nên
không phải mồ côi, nhưng muốn sạch hẳn thì cần một lượt quét theo tuổi.

### Kiểm thử build ra thư mục riêng

`next dev` và `next build` cùng ghi vào `.next`. Chạy e2e trong lúc dev server
đang bật thì hai bên giẫm lên nhau và trang đổ lỗi 500 kiểu `Cannot read
properties of undefined`.

Cách cũ là dặn nhau "nhớ tắt dev trước". Lời dặn thì có ngày quên, nên nay
Playwright đặt `NEXT_DIST_DIR=.next-e2e` và hai bên không còn chung thư mục.

## App điện thoại — chọn Expo, không chọn PWA hay Capacitor

### Capacitor loại vì app này không có bản dựng client để bọc

Capacitor bọc một **thư mục tài sản tĩnh** vào vỏ native. App này không có thư
mục đó và sẽ không bao giờ có: nó là Next.js App Router chạy Server Component
và Server Action, với Prisma/SQLite nằm trong chính tiến trình máy chủ.
`next build` cho ra một **máy chủ**, không phải một thư mục HTML. Chuyển sang
`output: "export"` thì mất Server Action, tức là mất toàn bộ đường ghi dữ liệu
— chính là thứ app điện thoại sinh ra để làm.

Đường còn lại của Capacitor là trỏ `server.url` vào máy chủ thật, nhưng lúc đó
nó chỉ còn là một vỏ mở URL, và cầm về đúng một thứ PWA đã có: cái icon ngoài
màn hình chính. Chụp ảnh thì `<input type="file" capture>` trong WebView đã
làm được, không cần plugin nào. Đổi lại, tiêm cầu nối native vào trang tải từ
xa nghĩa là mọi lỗi XSS trên máy chủ đều với tới máy ảnh và hệ thống tệp của
điện thoại. Vẫn cần máy Mac để build iOS, và App Store mục 4.2 từ chối vỏ
WebView thuần.

Nói ngắn: Capacitor không dở, nhưng kiến trúc server-rendered của app này làm
bay mất đúng cái Capacitor giỏi.

### PWA không bị loại — nó ở lại làm đường song song

Bản web đã có manifest, service worker và trang offline từ Bước 7. Chụp ảnh
chạy được trên cả hai hệ, và đăng nhập Keycloak chạy **y nguyên**, vì PWA vẫn
là trình duyệt nên cookie `httpOnly` vẫn hoạt động. Công thêm gần bằng không.

Không chọn làm hướng chính vì ba chỗ:

- **Mất phiên trên iOS.** Cookie phiên đặt 30 ngày, nhưng ITP của Safari dọn
  dữ liệu site sau 7 ngày không dùng. Chủ nhà mở sổ mỗi tuần một lần sẽ phải
  đăng nhập lại gần như mỗi lần. Keychain thì không bị dọn.
- **Không có hàng đợi ngoại tuyến.** Công trường sóng yếu là chuyện thường.
  App server-rendered mất sóng là trang trắng; app native giữ tấm ảnh trong
  máy rồi gửi sau. Đây là lý do nghiệp vụ mạnh nhất, mạnh hơn cả chuyện store.
- **Cài đặt vòng vo trên iOS**: Safari → Share → Thêm vào màn hình chính.

Nên PWA ở lại làm đường dự phòng, không bị gỡ.

### Expo được chọn vì phần code đáng giá nhất không phải giao diện

README đặt luật: "mọi con số hiển thị đều đi ra từ `lib/finance/`". Đó là
TypeScript thuần, không dính UI, có 188 bài kiểm thử canh. Viết lại giao diện
bằng React Native **không đụng tới một dòng nào** của nó — nó ở lại máy chủ,
sau `/api/mobile/summary`, và phục vụ cả hai mặt. Thứ bị viết lại là tầng hiển
thị, mà trong dự án này tầng đó là tầng rẻ nhất.

Thêm ba lý do nữa: `eas build --platform ios` build iOS **không cần máy Mac**;
`expo-auth-session` + `expo-secure-store` có sẵn đường đi đàng hoàng cho OIDC
trên máy; và vẫn là TypeScript + React nên một mình nuôi được.

Giá phải trả, nói thẳng: tầng giao diện thành codebase thứ hai. Tailwind không
chạy, Recharts không chạy, Server Action không chạy. Đổi một nhãn phải sửa hai
chỗ. Đó là cái giá đã biết trước.

### Trên điện thoại thì PHẢI kiểm chữ ký token — ngược hẳn bản web

Mục "Không kiểm chữ ký token ở phía web" ở trên vẫn đúng nguyên, và lý do của
nó cũng vậy: token của bản web đến thẳng từ Keycloak qua kênh máy-chủ-tới-máy-
chủ trong `exchangeCode()`, trình duyệt không bao giờ chạm vào. Cái gì mình tự
đi lấy thì không phải hỏi lại xem có phải của mình không.

Đường điện thoại đảo ngược đúng tiền đề ấy. App tự nói chuyện với Keycloak,
giữ token trong Keychain, rồi gửi lên qua header `Authorization` — tức là một
thứ đi vào từ ngoài mạng, do chương trình mình không kiểm soát gửi tới. Bỏ
kiểm chữ ký ở đây nghĩa là ai cũng tự bịa được một JWT có
`realm_access.roles = ["owner"]` và ghi đè sổ chi; không còn đăng nhập nữa.

Backend .NET không gánh thay được: `/api/mobile/*` đọc thẳng SQLite của app
Next.js, không đi qua backend.

Nên `lib/mobile-auth.ts` tải JWKS của realm và kiểm thật: chữ ký, `exp`,
`iss`, `azp`/`aud`, và `typ` (để refresh token không dùng thay access token
được). Thuật toán chỉ nhận RS256/384/512 — đặc biệt từ chối `alg: "none"`.
`tests/unit/mobile-auth.test.ts` có 16 bài và gần hết là các ca **từ chối**;
ca "token thật thì vào được" chỉ có một, vì nếu chỉ kiểm mỗi ca đó thì một hàm
`return { role: "owner" }` cũng qua.

JWKS được nhớ lại giữa các request và chỉ tải lại khi gặp `kid` lạ. Tải ở mỗi
request nghĩa là mỗi màn hình của điện thoại kéo theo một lượt gọi Keycloak
nữa, và thêm một chỗ để hỏng khi Keycloak bận.

### Lỗi làm mới token song song đi theo sang điện thoại

Mục "Làm mới token: gộp các lần trùng nhau" ở trên mô tả một lỗi chập chờn:
realm bật `revokeRefreshToken` với `maxReuse: 0`, nên hai lần làm mới song song
thì lần thứ hai bị từ chối và phiên chết. Lỗi đó **không tự biến mất khi đổi
framework** — nó là tính chất của realm, không phải của Next.js.

Nên `mobile/src/auth/phien.tsx` chép đúng cách chữa: một `useRef` giữ lần làm
mới đang chạy, ai đến sau thì chờ kết quả của người đi trước. Và vì vậy
`src/api/goi.ts` **nhận `layToken` làm tham số** thay vì tự đọc kho token: tự
đọc là mở ra một đường làm mới thứ hai không qua cái khoá đó.

### File realm lại phải vá sống, lần thứ ba

`setup-mobile-client.sh` thêm `xaynha://dang-nhap` vào `redirectUris` của
client `xaynha-web`, vì cùng một lý do đã khiến `setup-login-flows.sh` và
`setup-smtp.sh` tồn tại: Keycloak chỉ nhập `realm-xaynha-dev.json` đúng một
lần, lúc container sinh ra. Đã xác nhận bằng tay trên Keycloak đang chạy —
chưa vá thì màn hình đăng nhập trả về **"Tham số không hợp lệ: redirect_uri"**.

Script này còn bật `pkce.code.challenge.method=S256` ở **phía Keycloak**, tức
là Keycloak từ chối mọi yêu cầu không kèm `code_challenge`. Trên web, PKCE là
lớp phòng thêm; trên điện thoại nó là thứ **duy nhất** chống đỡ, vì
`xaynha://` là một cái tên mà ứng dụng khác cũng đăng ký trùng được, nên
authorization code có thể rơi vào tay app khác. Ép ở phía Keycloak thì không
còn phụ thuộc vào việc app nhớ gửi. Bản web vốn đã gửi S256 nên không ảnh
hưởng gì.

### Điện thoại không hiểu `localhost`, và Keycloak đang chỉ nghe trên loopback

`localhost` trên điện thoại là **chính cái điện thoại**. App tự đoán địa chỉ
máy chủ từ `Constants.expoConfig.hostUri` — IP mà Metro vừa dùng để gửi gói
JavaScript sang, nên chắc chắn điện thoại với tới được.

Nhưng `docker-compose.yml` bind Keycloak ở `127.0.0.1:8080`, nên điện thoại
thật **không** gọi được Keycloak dù cùng Wi‑Fi. Máy ảo Android thoát bằng
`adb reverse tcp:8080 tcp:8080`; máy ảo iOS dùng chung mạng với Mac nên không
vướng; **iPhone thật thì chưa có đường**.

Sửa đúng là đổi binding sang `0.0.0.0:8080` **và** đổi `KC_HOSTNAME` sang địa
chỉ LAN — hai thứ phải đi cùng nhau, vì `KC_HOSTNAME` quyết định `issuer` ghi
trong token và mọi URL trong tài liệu discovery; đổi một cái thôi thì app bị
đẩy ngược về `localhost` giữa luồng đăng nhập. Đợt này **không làm**, vì phải
tạo lại container Keycloak, mà tạo lại là mất sạch tài khoản người dùng.

### Ảnh biên lai: cầm lấy, nhưng không đọc

`/api/mobile/bien-lai` ghi tệp vào `public/uploads/bien-lai/` rồi trả metadata
kèm `trangThaiDoc: "chua-doc"`. Nó **cố ý không** đọc ra số tiền: phần đọc ảnh
bằng AI đang được làm ở cây mã chính, và hai nơi cùng quyết định "biên lai này
bao nhiêu tiền" thì tới lúc hai nơi trả lời khác nhau sẽ không ai biết tin bên
nào.

Tên tệp do điện thoại gửi lên không được dùng để đặt tên trên đĩa — nó là
chuỗi người ngoài kiểm soát, và một cái tên kiểu `../../.env` ghi ra chỗ không
ngờ tới. Tên thật chỉ giữ trong JSON trả về.

Chưa đụng tới schema Prisma, dù bảng `Attachment` đã có: `Attachment.expenseId`
không cho rỗng, mà ảnh chụp trước khi có khoản chi thì chưa có khoản chi nào
để trỏ tới. Sửa schema lúc này là giẫm lên agent đang làm phần đọc ảnh. Hệ quả
phải nhớ: **ảnh tải lên hiện không được dọn và không ai tham chiếu tới.**
