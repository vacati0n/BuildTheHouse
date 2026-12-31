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

## Trợ lý đọc sổ và sửa sổ (vòng lặp công cụ)

### Mật khẩu thật từng nằm trong `.env.example` — đã đổi cả hai

`.env.example` được git theo dõi, và hai giá trị trong đó **trùng khớp từng ký
tự** với `.env` thật: `OWNER_PASSWORD` và `AUTH_SECRET`. Nằm đó từ commit đầu
tiên của dự án.

Cái thứ hai nguy hiểm hơn hẳn. Mật khẩu thì còn phải gõ vào ô đăng nhập; khoá
ký cookie thì cho phép **tự làm ra một phiên hợp lệ với vai chủ nhà**, không
cần mật khẩu nào cả.

Đã làm ba việc, và phải đủ cả ba:

1. File mẫu nay là ô trống kèm hướng dẫn tự sinh.
2. **Đổi cả hai giá trị thật.** Làm sạch file hiện tại là chưa đủ: lịch sử git
   vẫn giữ nguyên giá trị cũ ở mọi commit đã chạm vào nó. Chừng nào giá trị còn
   dùng được thì nó vẫn là bí mật đã lộ.
3. Xoá sạch `AuthSession`. Đổi khoá ký xong thì cookie cũ không giải mã được,
   nên những dòng đó thành mồ côi ngay — đúng loại rò rỉ đã vá ở mục trên.

Repo chưa có remote nên phạm vi lộ dừng ở máy này. Nhưng nếu có ngày đẩy lên
GitHub thì lịch sử đi theo, nên việc đổi không hoãn được.

Để ý: `backend/infra/.env.example` làm đúng ngay từ đầu — chỉ chứa giá trị giả,
`setup-dev-secrets.sh` sinh giá trị thật lúc dựng. Sai sót nằm ở file mẫu của
app Next.js, không phải ở quy ước chung.

### Trần số lượt gọi trợ lý, đếm theo link chứ không theo phiên

Từ lúc người xem cũng trò chuyện được, mỗi câu nhắn là một lượt gọi API có tính
tiền — và tiền đó là của chủ nhà. Link chia sẻ chỉ-xem thì gửi cho ai cũng
được, nên chỉ cần nó lọt ra ngoài là hoá đơn tự chạy.

Chỗ dễ làm sai là **khoá đếm**. Đếm theo id phiên thì kẻ cầm link chỉ việc mở
lại link là được cấp hạn mức mới, và cái trần thành đồ trang trí. Nên khoá bám
vào thứ không đổi khi mở phiên mới: token của link với người xem, tên người
dùng với Keycloak. Có một bài kiểm dựng hẳn một phiên mới toanh cùng link cũ để
khẳng định nó vẫn bị chặn.

Đọc ảnh có trần riêng và thấp hơn hẳn: một tấm ảnh tốn gấp nhiều lần một câu
chữ khi gửi lên model, dùng chung một con số thì canh sai hẳn chi phí thật.

Đếm trong bộ nhớ, không ghi database — app chạy một tiến trình trên máy nhà nên
bộ nhớ là đủ, và khởi động lại thì số đếm về 0. Ngày nào bán app cho nhiều nhà
thì chỗ này phải viết lại, cùng lúc với mọi thứ khác phải tách theo từng khách.

### `requireOwner()` trả về phiên thay vì `void`

Phần lớn chỗ gọi nó xong lại gọi `getSession()` ngay sau để biết đang phục vụ
ai — tức đọc database hai lần cho cùng một câu hỏi. Đổi kiểu trả về là mở rộng,
không phá chỗ nào đang `await requireOwner()` mà bỏ kết quả.

### Worktree của agent nền phải nằm ngoài git

`.claude/worktrees/` chứa bản sao đầy đủ của cả cây mã. Lỡ `git add -A` thì repo
tự chứa chính nó, phình gấp nhiều lần, và lịch sử không gỡ ra được. Đã thêm vào
`.gitignore`.

### Vòng lặp viết tay, không dùng Tool Runner của SDK

Tool Runner gặp công cụ nào là chạy công cụ đó rồi lặp tiếp. Ở đây công cụ ghi
phải *dừng lại* chờ người duyệt, nên quyền quyết định "chạy hay không chạy"
phải nằm trong tay mình — chính tài liệu của Tool Runner cũng chỉ sang manual
loop cho trường hợp cần người duyệt.

`lib/chat/agent.ts`: gọi API → `stop_reason === "tool_use"` → công cụ **đọc**
chạy luôn và nhét kết quả vào `tool_result` rồi lặp tiếp; công cụ **ghi** thì
không chạy, vòng lặp thoát và trả đề nghị cho màn hình.

Trần 8 vòng là bắt buộc chứ không phải cho đẹp: model gọi công cụ hỏng → đọc
lỗi → gọi lại → hỏng tiếp là một vòng tròn tốn tiền rất êm ái. Chạm trần thì
trả lời tử tế.

Vòng lặp **không sống qua hai lượt nhắn**. Người dùng duyệt xong thì nhắn tiếp
và lượt mới bắt đầu lại từ đầu. Đổi lại: không phải cất trạng thái vòng lặp ở
đâu cả — một ứng dụng web không có chỗ nào cất thứ đó cho tử tế, và cất nhầm
thì hai tab cùng mở sẽ giẫm lên nhau.

### Thêm một công cụ = một file + một dòng

`lib/chat/tools/types.ts` giữ khuôn: `defineTool({ name, kind, description,
schema, run, apply? })`. `defineTool` sinh JSON Schema từ chính schema Zod dùng
để kiểm đầu vào, nên hai thứ đó không bao giờ lệch nhau, và nó kiểm đầu vào
**trước** khi `run`/`apply` thấy — chỗ hay quên nhất.

Khai báo xong thì thêm vào mảng `TOOLS` trong `registry.ts`. Vòng lặp, server
action và màn hình không cần biết có công cụ mới.

Công cụ không được import Prisma. Nó nhận `ToolDeps` (`loadSummary`,
`saveExpense`) tiêm từ `deps-live.ts` — cùng lý do với `lib/finance`: test chạy
không cần DB, không cần mạng, không cần khoá API. Phần lớn công cụ đọc sẽ không
phải thêm gì vào `ToolDeps`, vì `Summary` đã mang theo cả snapshot.

### Phân quyền đặt ở ba lớp, cố ý trùng nhau

1. `toolsFor(role)` không phát công cụ ghi cho người xem — model không gọi được
   thứ nó không biết là có.
2. Vòng lặp chặn lần nữa, phòng khi model đoán ra tên công cụ.
3. Bản thân `run()` và `apply()` của công cụ ghi tự kiểm `ctx.role`.

Trùng lặp ở đây là có giá: cửa vào trang có thể hở (thêm một route mới, gọi
thẳng server action), nhưng chốt nằm ngay tại công cụ thì mọi đường đều qua nó.

### Số của trợ lý phải là số của dashboard

Công cụ không được tự cộng trừ, kể cả phép "còn lại = ngân sách − đã chi" trông
vô hại. Hai nơi cùng tính một con số thì sẽ có ngày lệch, và lúc đó trợ lý nói
khác màn hình — tệ hơn là không có trợ lý. `doc_tong_quan` chỉ đọc ra từ
`loadSummary()`.

Kết quả trả cho model luôn kèm **cả hai dạng**: `2.243.690.810 ₫ (thô:
2243690810)`. Chỉ đưa số thô thì model tự định dạng, và nó định dạng sai kiểu
Việt Nam khá thường xuyên.

### Công cụ ghi mẫu là *sửa*, vì cái khó là trỏ đúng khoản nào

Model không nhìn thấy sổ, nó chỉ nghe "sửa cái đèn hôm nọ". `sua_khoan_chi`
tìm theo chữ trong diễn giải; ra đúng một khoản thì dựng đề nghị, ra nhiều
khoản thì **không đoán** — trả danh sách ứng viên kèm mã để model gọi lại hoặc
hỏi lại gia chủ. Sửa nhầm khoản là kiểu sai tệ nhất: không ai thấy gì bất
thường cho tới lúc số tổng lệch.

Đề nghị chụp lại giá trị cũ của đúng những trường sắp đổi (`check`). Lúc duyệt,
`apply()` so lại; sổ đã đổi ở chỗ khác thì dừng chứ không ghi đè.

`apply()` đi qua `updateExpense` sẵn có chứ không gọi Prisma: đường đó đã có
kiểm quyền, chuẩn hoá, nhật ký, học từ khoá và làm mới mọi trang. Và nó giữ
nguyên `milestoneId`/`variationId`/`planLineId` — bỏ sót mấy liên kết ấy là làm
lệch số hợp đồng mà không ai thấy ngay.

### `effort: "medium"` cho vòng lặp, `low` vẫn giữ cho phần rút trích

Đọc sổ rồi trả lời nặng hơn hẳn việc rút một câu thành khoản chi: phải chọn
công cụ, đọc một bảng số, rồi diễn giải. Nhưng đây vẫn là một lượt chat và
người dùng đang nhìn màn hình chờ, nên không leo lên `high`. `medium` cũng là
mặc định của Opus 5.5; viết ra để sau này đọc lại biết đây là lựa chọn chứ
không phải bỏ quên.

Không đặt `strict: true` lên định nghĩa công cụ. Nó có ích, nhưng một schema mà
API không nhận sẽ trả 400 — mà máy này chưa có khoá API nên không thử được. Đổi
lại, Zod kiểm đầu vào ở `defineTool`, và sai thì model nhận `tool_result` báo
lỗi rồi tự gọi lại. Có khoá rồi thì bật lên và đo.

### Chọn đường bằng từ khoá, trước khi đụng tới parser

`lib/chat/intent.ts` quyết định câu này đi đường ghi sổ (parser → Claude → thẻ
xác nhận) hay đường trợ lý (vòng lặp công cụ). Phải chạy **trước** parser, vì
parser cố ghép mọi dòng thành khoản chi: đưa "sửa khoản đèn thành 3 triệu" cho
nó thì nó dựng ra một khoản đèn 3 triệu mới toanh.

Bộ lọc này cố tình hẹp: nghi ngờ thì để câu đi đường cũ, vì đường cũ luôn kết
thúc bằng một thẻ xác nhận người dùng nhìn thấy. Đây là chỗ yếu đã biết — một
câu hỏi lạ giọng sẽ bị hiểu thành câu kể chi. Thay bằng một lượt phân loại của
model thì tốn thêm một lượt gọi API cho *mọi* câu; chưa đáng.

## Đọc ảnh biên lai chuyển khoản

### Đọc xong bỏ ảnh, không lưu — và nói thẳng điều đó trước khi gửi

Ảnh chuyển khoản không phải "một tấm ảnh". Nó mang **số tài khoản, tên thật của
cả hai bên, số dư còn lại và mã giao dịch** — của chủ nhà lẫn của người nhận
tiền, người chưa bao giờ đồng ý gì với app này. Gửi nó lên API là đẩy ngần ấy
thứ ra khỏi máy.

Vì vậy đợt này chốt ba điều:

1. **Không ghi ảnh xuống đĩa, không vào database.** Bảng `Attachment` trong
   `prisma/schema.prisma` vẫn còn đó nhưng **không dùng**: chủ nhà đã cân nhắc
   và chọn không lưu. Ảnh đi thẳng từ `FormData` vào bộ nhớ, lên API, rồi hết
   hàm. Không log nội dung ảnh, và `lib/actions/receipt.ts` **không gọi
   `fail(e)`** — `fail` đẩy nguyên `error.message` ra màn hình, mà lỗi từ SDK
   có thể mang theo mẩu nội dung yêu cầu; mọi lỗi được dịch sang một câu cố
   định viết sẵn.
2. **Màn hình nói trước khi gửi.** Chọn ảnh xong *không* gửi ngay: có một bước
   bấm nút ở giữa, bên cạnh một đoạn chữ cỡ thường (không phải tooltip, không
   phải chữ mờ) nói rõ ảnh sẽ được gửi tới Claude và app không giữ lại. Việc
   một tấm biên lai rời khỏi máy phải là một lựa chọn nhìn thấy được, không
   phải hệ quả của một cú chạm nhầm.
3. **Hỏi model ít nhất có thể.** Schema chỉ có bốn trường: có phải biên lai
   không, số tiền, nội dung chuyển khoản, ngày. Prompt nói thẳng **không trả
   về** số tài khoản, tên người, số dư, mã giao dịch. Thứ không được hỏi tới
   thì không có đường nằm lại trong sổ hay trong log.

Đổi lại: không có ảnh để đối chiếu về sau. Chấp nhận — nội dung chuyển khoản
nguyên văn được lưu vào ô ghi chú của khoản chi, đủ để lần ra giao dịch trong
app ngân hàng khi cần.

### Ảnh tải lên là dữ liệu không tin được: kiểm hai lớp, và tin byte chứ không tin đuôi

`lib/receipt/validate.ts` chặn hai lần. Lớp một (`checkUpload`) chạy ở **cả
client lẫn server** trên kiểu và dung lượng khai báo — ảnh quá khổ bị chặn ngay
trên máy chủ nhà, không đi một vòng mạng. Lớp hai (`checkBytes`) chạy trên máy
chủ sau khi đọc byte thật.

Kiểu tệp lấy từ **mấy byte đầu** (`sniffMime`), không lấy từ dòng trình duyệt
khai: dòng khai đó do phía người dùng đặt, muốn ghi gì cũng được. Và nếu hai
bên lệch nhau thì **dừng**, chứ không lặng lẽ dùng kiểu thật — biên lai không
phải chỗ để đoán già đoán non.

Trần dung lượng **5 MB byte thật**. API nhận tối đa 10 MB *sau khi mã base64*,
mà base64 phình 4/3, nên 5 MB (≈ 6,7 MB base64) còn dư chỗ. Ảnh chụp màn hình
điện thoại hiếm khi quá 3 MB. `serverActions.bodySizeLimit` đang là 8 MB nên
multipart của 5 MB vẫn lọt.

### Phần đọc ảnh tách khỏi giao diện ngay từ đầu

`lib/receipt/` không import gì từ `components/`, không biết nút nào gọi nó:

- `types.ts` — kiểu dữ liệu. Tiền là **chuỗi chữ số đồng**, cùng quy ước với
  `lib/chat/types.ts` (`bigint` không qua được ranh giới server/client).
- `validate.ts` — hàm thuần, chạy được ở cả hai phía.
- `read.ts` — gọi Claude, structured output, `hasClaude()` như tiền lệ đã có.
- `to-draft.ts` — kiểm lại thứ model trả về rồi dựng thẻ xác nhận.

Đợt này chỉ `components/expenses/receipt-dialog.tsx` (mở từ nút `+` nổi) dùng
tới. Đợt sau trang trợ lý cắm vào thì gọi `readReceiptAction` rồi hiện
`ReceiptDraft` theo kiểu của nó — không phải sửa gì trong `lib/receipt/`.

### Không viết bộ đoán hạng mục thứ hai

Nội dung chuyển khoản được đẩy qua đúng `parseLine` của Nhập nhanh
(`lib/parse/quick-add.ts`), bộ đã hiểu "cọc", "tạm tính" và đoán hạng mục từ
307 từ khoá học được từ sổ thật. Hai bộ đoán song song là hai bộ sẽ lệch nhau
theo thời gian, và lúc đó không ai biết nên tin bộ nào.

**Số tiền mà `parseLine` dò ra bị bỏ qua.** Số trên biên lai là thứ đọc chắc
chắn nhất trong cả tấm ảnh; con số lẫn trong nội dung ("CK 2 trieu tien son")
chỉ là chữ người ta gõ tay và có thể lệch với số thật đã chuyển.

### Nội dung chung chung thì bắt chọn hạng mục, nhưng số tiền thì luôn tự điền

"CHUYEN TIEN", "IBFT", mã giao dịch trơ trọi — những chữ ấy không nói lên hạng
mục nào. Bỏ hết các chữ xuất hiện trong mọi nội dung chuyển khoản mà không còn
gì thì coi là chung chung: diễn giải để tạm "Chuyển khoản ngân hàng" và popup
bắt chủ nhà tự chọn hạng mục.

Số tiền thì **luôn điền sẵn** kể cả trong trường hợp này — nó đọc được từ ảnh,
không phụ thuộc vào nội dung chuyển khoản.

### `effort: "medium"`, không đặt `thinking`

Đọc một tấm biên lai là việc rút trích ngắn, không phải việc suy luận dài.
`medium` (mặc định của `claude-opus-5-5`) đủ cẩn thận với dãy chữ số mà không
bắt chủ nhà ngồi chờ. Không đặt `thinking`: trên Opus 5.5 nó luôn bật và mọi
cấu hình khác đều bị API từ chối — `effort` là nút duy nhất.

Không đặt `cache_control`: prompt hệ thống ở đây ngắn, dưới ngưỡng tối thiểu để
cache ăn, nên thêm vào chỉ là trang trí. (`lib/chat/claude-pass.ts` cache được
vì nó gửi kèm cả bảng hạng mục.)

### Chỗ hụt đã biết: cờ "cọc" không bắt được nội dung viết không dấu

`DEPOSIT_RE` trong `lib/parse/quick-add.ts` đòi chữ "cọc" **có dấu**, mà nội
dung chuyển khoản ngân hàng gần như luôn viết không dấu ("coc tien son"). Hạng
mục vẫn đoán được (bộ đoán có bỏ dấu), riêng cờ "cọc" thì chủ nhà tự bật trong
popup.

Không vá bằng một regex thứ hai đặt trong `lib/receipt/`: đó đúng là cái bẫy
"hai bộ đoán song song" vừa tránh ở trên. Chỗ sửa đúng là làm `DEPOSIT_RE` và
`UNPAID_RE` bỏ dấu, và sửa ở đó thì Nhập nhanh được lợi theo — nhưng đó là đụng
vào đường đi của một tính năng đang chạy, để một đợt riêng.

### Sáu lỗ hổng từ đợt soát bảo mật — đã vá

Một agent soát riêng toàn bộ `lib/`, `app/`, `backend/` và lịch sử git. Phần
lớn các vùng ra sạch (phân quyền Server Action, OIDC/PKCE, kiểm ảnh tải lên,
đường ghi dữ liệu, không có SQL injection, không có XSS). Sáu chỗ thủng thật:

**Vai trò lấy từ cookie, không từ database.** `getSession()` chỉ kiểm dòng
`AuthSession` còn tồn tại rồi trả về vai trò đọc từ cookie. Cookie được ký nên
không giả được, nhưng nó ghi lại vai trò ở **thời điểm đăng nhập** và không bao
giờ tự đổi. Hạ quyền một người trong Keycloak, vô hiệu hoá tài khoản họ, hay
bấm "Logout all sessions" đều **không có tác dụng gì** — họ giữ nguyên quyền cũ
tới khi cookie hết 30 ngày. Nguy nhất là nó im lặng: chủ nhà tin là đã thu hồi.
Nay vai trò đọc từ `AuthSession.roles`, và phiên có hạn tuyệt đối 7 ngày tính
từ lúc đăng nhập.

**Một cú bấm link chia sẻ đá chủ nhà ra khỏi phiên.** Chỗ dọn phiên mồ côi
(viết ở mục trên) không phân biệt phiên mới là loại gì. Phiên link chia sẻ
không có `sid`, nên điều kiện luôn đúng khi chủ nhà đang đăng nhập — gửi cho họ
cái link, họ bấm, phiên Keycloak của họ bị xoá và họ tụt xuống chỉ-xem. Cookie
`SameSite=Lax` vẫn được gửi trong điều hướng cấp cao nhất nên không cần gì thêm.
Nay chỉ dọn khi **cả hai** phiên đều là phiên Keycloak.

**`/api/audit` mở cho người xem.** Chỉ kiểm đã đăng nhập, không kiểm vai trò.
Mã của từng khoản chi có sẵn trong payload gửi xuống trình duyệt, nên người cầm
link chia sẻ mở DevTools là đọc được giá cũ trước khi đính chính, khoản đã bị
xoá, lần chuyển hạng mục — những thứ màn hình chỉ-xem cố ý không hiện.

**Cookie không có hạn trong chính nó.** Payload chỉ là `{"role":"owner"}`. Lộ
một lần là dùng được **vĩnh viễn**: đăng xuất không ảnh hưởng (chỉ xoá cookie ở
máy người dùng), đổi mật khẩu không ảnh hưởng, cách duy nhất cắt được là đổi
`AUTH_SECRET` — tức đá luôn mọi phiên. Nay payload mang `iat`, và cookie phát
trước khi có nó coi như hết hạn.

**`/login` không giới hạn số lần thử.** Không đếm, không khoá, không chậm lại.
Đây là cửa vào mặc định khi chưa dựng Keycloak. Nay khoá sau 8 lần sai trong 15
phút, cộng một bộ đếm chung — đếm theo IP một mình thì né được, vì
`x-forwarded-for` do bên gửi đặt. Trần chung rộng hơn hẳn trần theo IP, để kẻ
dò không khoá được cửa của chủ nhà thật.

**Khôi phục sao lưu ghi lại cả link chia sẻ.** Ai gửi được cho chủ nhà một file
`.json` cũng cài được cửa hậu: thêm một dòng `shareLink` với token họ tự chọn,
nhãn vô hại kiểu "Sao lưu tự động". Link chia sẻ là thông tin đăng nhập, không
phải dữ liệu sổ — nay khôi phục để yên các link đang có.

Cộng hai chỗ nhỏ: `understand.ts` đẩy nguyên `error.message` của SDK ra câu trả
lời (có thể mang mẩu thân yêu cầu, mà người xem qua link cũng đọc được), và
`receiptReadingAvailable()` thiếu `requireOwner()`.

Còn chưa vá, đã ghi lại: `ShareLink` không có hạn dùng; `applyProposal` cho qua
`check` rỗng; `applyImport` tin hoàn toàn dữ liệu client gửi lên; chưa giới hạn
độ dài văn bản khi ghi.

## Tách dữ liệu theo gia chủ — nền móng

Đợt này không bán được cho ai cả: nó chỉ dựng nền để đợt sau sửa 111 lời gọi
Prisma mà không rò dữ liệu. Ba thứ: schema mọc thêm một chiều, một chốt chặn,
và một bộ kiểm chứng rằng chốt đứng vững.

### Dự án là ranh giới, không phải "tenant"

Một cột `projectId` trên 13 bảng, không phải mỗi khách một database.

Mỗi khách một database thì cô lập là chuyện của hạ tầng chứ không phải của mã —
quên `where` cũng không rò được. Đổi lại: 500 khách là 500 file SQLite, mỗi lần
đổi schema là 500 lần chạy migration, và câu hỏi "tổng doanh thu tháng này" trở
thành việc mở 500 kết nối. Với một sản phẩm chưa có khách đầu tiên, cái giá đó
trả trước quá sớm.

Và tên gọi: **dự án**, không phải "tenant" hay "workspace". Một ngôi nhà là một
dự án; `Project` đã có sẵn trong schema từ đầu, chỉ là chưa ai trỏ về nó. Một
người có thể có hai dự án (nhà mình và nhà bố mẹ), hai người có thể cùng một dự
án (hai vợ chồng). Đó đúng là quan hệ nhiều–nhiều mà `Membership` diễn đạt.

### Vai trò chuyển vào database, vì hệ danh tính không có chỗ nhét

`Membership(accountId, projectId, role)`.

App role của Keycloak lẫn của Entra External ID đều gán cho cặp **(người, ứng
dụng)**. Không có chỗ nào ghi được "chủ nhà của dự án X, người-chỉ-xem của dự án
Y" — mà đó là trường hợp bình thường chứ không phải trường hợp lạ. Để vai trò ở
nhà cung cấp danh tính nghĩa là mọi người dùng chỉ có đúng một vai trò cho cả
sản phẩm.

`Account` giữ `(issuer, subject)` chứ không chỉ `subject`. `sub` chỉ duy nhất
TRONG một nhà cung cấp: `sub` của Keycloak và `sub` của Entra có thể trùng nhau
mà là hai người khác hẳn. Giữ cả hai thì việc đổi nhà cung cấp (mục 2
`ROADMAP.md`) là thêm dòng, không phải sửa khoá.

Đợt này chỉ **dựng chỗ**. Đường đăng nhập vẫn đọc vai trò từ `AuthSession.roles`
như cũ, không đụng một dòng nào.

### Bốn ràng buộc `@unique` phải mọc thêm một chiều

```
CategoryGroup.code  @unique → @@unique([projectId, code])
Item.code           @unique → @@unique([projectId, code])
Vendor.name         @unique → @@unique([projectId, name])
KeywordRule.keyword @unique → @@unique([projectId, keyword])
```

Trước đợt này, **hai gia chủ không thể cùng có một nhà cung cấp tên "Anh
Tuấn"**. Không phải lỗi — schema được viết cho đúng một ngôi nhà. Nhưng nó cho
thấy đây không phải chuyện thêm một cột: mọi khái niệm trong mô hình đều phải
mọc thêm một chiều.

`ShareLink.token` giữ nguyên duy nhất toàn cục: nó là thông tin đăng nhập, sinh
ngẫu nhiên, và tra token chính là cách tìm ra dự án.

### Chốt chặn: Prisma client extension, không phải kỷ luật của người viết mã

Đây là quyết định quan trọng nhất của đợt, quan trọng hơn cả schema.

Có 111 lời gọi `prisma.<model>.<op>` trong `app/` và `lib/`. Nếu cách duy nhất
để đúng là "nhớ thêm `where: { projectId }`" thì sẽ có chỗ quên — không phải có
thể, mà chắc chắn — và một chỗ quên là gia chủ này đọc được sổ tiền của gia chủ
kia.

`lib/project-scope.ts` bọc **mọi thao tác của mọi model**:

- Model mang `projectId` → tự chèn `AND: [{ projectId }]` vào `where`, tự đóng
  dấu `projectId` vào `data` khi tạo.
- `Project` → lọc bằng chính `id` của nó.
- Gọi mà **chưa có ngữ cảnh dự án → ném lỗi**, không trả dữ liệu của ai cả.
- Model mới mà chưa ai phân loại → cũng ném lỗi. Thêm bảng mà quên xếp nó vào
  nhóm nào thì vỡ ngay bài kiểm đầu tiên, không âm thầm đi qua không lọc.

Ngữ cảnh đi bằng `AsyncLocalStorage`, mở bằng `withProject(projectId, fn)`.

**Vì sao không chọn ba cách kia.**

*Sửa tay 111 chỗ.* Nhanh hơn, và sẽ quên. Không có cách nào biết mình đã quên
chỗ nào, vì chỗ quên không báo lỗi — nó trả về dữ liệu, chỉ là dữ liệu của
người khác. Cái sai này im lặng, đó là lý do nó đáng sợ.

*Một hàm `db(projectId)` phải gọi ở mọi nơi.* Tốt hơn, nhưng vẫn là kỷ luật: ai
đó import thẳng `prisma` là xong. Lớp bọc hiện tại biến chính `prisma` thành
cái an toàn, nên đường dễ đi cũng là đường đúng.

*Row-level security của Postgres.* Đúng tầng nhất — chốt nằm trong database,
không mã nào đi vòng được. Nhưng SQLite không có, và đổi sang Postgres là một
việc riêng 4–7 ngày (mục 5.2 `DECISIONS-ENTRA.md`) mà đợt này cố ý chưa đụng.
Lớp bọc không cản đường RLS: ngày chuyển sang Postgres thì RLS thành lớp thứ
hai, và hai lớp trùng nhau là chuyện tốt, đúng như phân quyền ba lớp của trợ lý.

**Ném lỗi, không lặng lẽ trả rỗng.** Trả mảng rỗng khi thiếu ngữ cảnh thì màn
hình hiện "chưa có khoản chi nào" và không ai biết có gì sai. Ném thì trang đỏ
ngay, bài kiểm đỏ ngay. Thà hỏng to còn hơn im lặng trả nhầm dữ liệu.

### `projectId String @default("")` — một chỗ xấu, cố ý

Chuỗi rỗng không có nghĩa gì cả. Nó ở đó để Prisma coi `projectId` là tuỳ chọn
trong `create`, nhờ vậy **111 lời gọi hiện có không phải sửa một dòng nào** —
lớp bọc điền giá trị thật.

Không có nó thì TypeScript bắt lỗi ở ~20 chỗ `create`, và cách duy nhất làm
`tsc` sạch là đi điền `projectId` bằng tay ở từng chỗ — tức là làm đúng cái
việc mà lớp bọc sinh ra để khỏi phải làm, và làm nửa vời.

Giá phải trả: mất lưới an toàn của trình biên dịch. Đổi lại, lưới ở tầng
database: `projectId` là khoá ngoại tới `Project`, nên chuỗi rỗng đi xuống tới
nơi là bị từ chối. Bỏ qua lớp bọc không ghi được dòng mồ côi nào — chỉ là lỗi
hiện lúc chạy thay vì lúc biên dịch. Có một bài kiểm riêng cho đúng điều này.

### `withProject` cố ý `await` bên trong

`PrismaPromise` lười: câu truy vấn chỉ chạy lúc có người `await` nó. Nếu
`withProject` trả thẳng promise ra ngoài thì
`withProject(id, () => prisma.expense.findMany())` chạy câu truy vấn **sau khi**
ngữ cảnh đã đóng, và ném "thiếu ngữ cảnh" — một lỗi vô lý đến mức mất nửa ngày
mới lần ra. Mất đúng nửa giờ để lần ra lần đầu; đó là lý do nó được ghi ở đây.

### Chốt này không chặn được gì

Ghi ra để đợt sau đừng tưởng là đã kín. Mỗi dòng đều có một bài kiểm tương ứng
trong `tests/unit/project-isolation.test.ts`:

1. **`$queryRaw` / `$executeRaw`** không đi qua lớp bọc (là thao tác của client,
   không của model). Hiện cây mã không dùng chỗ nào.
2. **Ghi lồng nhau** (`data: { allocations: { create: [...] } }`) chỉ được chạm
   ở mức ngoài cùng; dòng con thiếu `projectId` và khoá ngoại từ chối — ồn ào,
   nhưng lúc chạy chứ không lúc biên dịch.
3. **Đọc lồng nhau** qua `include`/`select` không lọc lại. An toàn chừng nào
   khoá ngoại không trỏ chéo dự án, mà **chưa có gì bảo đảm điều đó**:
   `Expense.itemId` vẫn trỏ được sang `Item` của dự án khác. Chốt thật là khoá
   ngoại ghép `(projectId, id)` — việc đợt sau, và là việc bắt buộc.
4. **Dự án đang mở có đúng là dự án người dùng được phép mở không** — lớp bọc
   không biết. Kiểm `Membership` là việc của tầng Server Action. Đây là chỗ
   IDOR cổ điển.
5. **`ShareLink` khi chưa có ngữ cảnh đi qua không lọc.** Ngoại lệ duy nhất, và
   là lỗ hổng đã biết: tra token là cách tìm ra dự án, mà `lib/auth.ts` đợt này
   không được đụng nên không có chỗ đặt ngữ cảnh trước lời gọi của nó. Có ngữ
   cảnh thì nó bị lọc như mọi model khác. Lớp bọc kêu ra console mỗi lần đi qua.
6. **`unscopedPrisma`** vẫn thấy mọi dự án. Nó tồn tại cho seed và sao lưu.
   Import nó trong `app/` là tự mở cửa.

### `db push` trên database cũ không kêu một tiếng — và đó là chỗ nguy

Đã thử thật: dựng một database theo schema cũ, bỏ vào đó một dự án và một nhà
cung cấp, rồi `npx prisma db push --skip-generate` sang schema mới.

Nó báo "in sync", không cảnh báo gì. Dòng nhà cung cấp cũ sống sót với
`projectId = ""` — **khoá ngoại không chặn được**, vì SQLite không kiểm lại
khoá ngoại trên dữ liệu đã có khi dựng lại bảng. Lưới an toàn ở tầng database
chỉ bắt dòng MỚI, không bắt dòng CŨ.

Hậu quả nhìn từ màn hình: app lọc theo dự án nên không thấy dòng nào nữa, y như
mất sạch dữ liệu. Mà dữ liệu vẫn nằm nguyên đó.

Vì vậy có `npm run db:backfill` (`scripts/backfill-project-id.ts`): gán mọi dòng
`projectId = ""` vào một dự án. Chạy lại nhiều lần không sao. Nếu database có
hơn một dự án thì nó **dừng và bắt chỉ rõ id** — đoán bừa ở đó là trộn sổ của
hai gia chủ vào làm một.

Đường đi cho máy đang có dữ liệu: `db push` → `db:backfill`. Đường đi cho máy
sạch: `db:reset` (seed tự tạo dự án và gán hết vào đó).

### Giá phải trả ngay: app không chạy cho tới khi đợt sau nối ngữ cảnh

Chưa có chỗ nào gọi `withProject`, nên mọi trang đều ném "thiếu ngữ cảnh dự án"
khi mở bằng trình duyệt. Đây **không phải tác dụng phụ ngoài ý muốn** — đó
chính là danh sách việc của đợt sau, viết bằng ngoại lệ lúc chạy thay vì bằng
một file `TODO.md` mà không ai đọc. 111 lời gọi vẫn nguyên; thứ phải thêm là
ngữ cảnh ở rìa ngoài mỗi request, không phải `where` ở từng lời gọi.

## Nối ngữ cảnh dự án — app sống lại

Đợt trước dựng chốt chặn rồi để app chết: chưa chỗ nào gọi `withProject`, nên
mọi trang ném "thiếu ngữ cảnh dự án". Đợt này nối ngữ cảnh vào, và lần đầu
tiên mở được app bằng trình duyệt sau khi tách dữ liệu.

### Dự án đang mở nằm trong PHIÊN, không nằm trong URL

`Session.projectId`. Không có `/project/[id]/` trong đường dẫn.

App phục vụ một gia chủ một lúc, và 13 trang hiện có đều không mang id dự án
trong URL. Thêm một tầng đường dẫn nghĩa là sửa cả 13 trang, mọi `revalidatePath`,
mọi link trong thanh bên — một đợt refactor giao diện, để đổi lấy một thứ chưa
ai cần. Khi nào có màn hình chọn dự án thì nó đổi `projectId` trong phiên; URL
vẫn không cần biết.

### Cookie chỉ là một LỜI ĐỀ NGHỊ

Cookie có ký HMAC, nên nó chứng minh được "chính app phát ra cái này". Nó
**không** chứng minh "người cầm nó còn được vào dự án đó". Giữa hai điều ấy là
cả một lỗ hổng: đổi một chuỗi trong cookie mà mở được sổ nhà khác là IDOR cổ
điển, và nó im lặng.

Nên `resolveProject()` coi `projectId` trong cookie là một đề nghị, và chỉ
chấp nhận khi nó khớp một dòng `Membership` có thật. Không khớp thì **mất
phiên**, phải đăng nhập lại — chứ KHÔNG lặng lẽ tụt về dự án của chính họ. Trả
về dự án của họ nghe thì thân thiện, nhưng nó dạy người ta rằng sửa cookie
chẳng mất gì.

Chốt này có bài kiểm riêng hỏi thẳng `resolveProject()`
(`tests/unit/project-context.test.ts`), không hỏi vòng qua trình duyệt: một
chốt bảo mật chỉ kiểm được bằng cách bấm tay thì sớm muộn không còn ai kiểm.

### Hai cổng, qua cả hai mới vào được

Vai trò cuối cùng là cái **hẹp hơn** giữa vai trò realm (Keycloak) và
`Membership.role`.

Không bỏ cổng realm đi, dù `Membership` nay đã có: vai trò đọc từ
`AuthSession.roles` ở mỗi request là thứ làm cho "thu hồi quyền trong Keycloak"
có tác dụng thật (xem mục soát bảo mật ở trên). Chuyển hẳn sang `Membership`
là lặng lẽ tháo mất chốt đó. Giữ cả hai: Keycloak trả lời "người này còn được
dùng app không", `Membership` trả lời "ở nhà nào, với quyền gì".

### Cấp dự án đầu tiên, chỉ khi có đúng một dự án

Người đăng nhập lần đầu chưa có `Membership` nào. Nếu database có **đúng một**
dự án thì họ được cấp membership vào đó, vai trò lấy từ vai trò realm.

Luật này giữ nguyên hành vi cũ ở thế giới hiện tại — một ngôi nhà, ai qua được
cổng Keycloak thì vào được sổ. Ngày có dự án thứ hai, nó **tự tắt**: người mới
không có dự án nào và phải được mời. Đó là hành vi đúng, và nó bật lên mà
không cần ai nhớ quay lại sửa chỗ này — thà không cho vào còn hơn đoán xem họ
thuộc nhà ai.

### Cửa mật khẩu được gán một danh tính tổng hợp

`OWNER_PASSWORD` không đi qua nhà cung cấp danh tính nào, nên nó không có
`sub`. Nó được gán `Account(issuer: "local", subject: "owner")` — đúng một tài
khoản, vì đúng một mật khẩu.

Cách khác là viết một nhánh riêng "nếu là cửa mật khẩu thì bỏ qua kiểm
`Membership`". Hai nhánh là hai chỗ phải nhớ vá, và chỗ bị quên luôn là chỗ ít
ai nhìn tới. Một danh tính tổng hợp thì cả hai cửa đi chung một đường.

### `enterWith()` không dùng được — đã thử, không phải đoán

Mong muốn: `requireOwner()` đặt ngữ cảnh rồi phần còn lại của action cứ thế
chạy, không phải bọc thân hàm vào callback. `AsyncLocalStorage.enterWith()`
đúng là thứ được sinh ra cho việc đó.

Nó không chạy. Trên Node 24 (có `AsyncContextFrame`), `enterWith()` gọi trong
một hàm con KHÔNG lan ngược lên người gọi: thử bằng một file 15 dòng, người
gọi vẫn thấy `getStore() === undefined`, cả khi gọi tuần tự lẫn khi hai
"request" chạy song song.

Nên callback là cách duy nhất chạy được, không phải một lựa chọn về khẩu vị.
Ghi lại ở đây để lần sau không ai mất nửa giờ thử lại.

### Ngữ cảnh mở ở `loadSnapshot()`, không mở ở layout

Chỗ tự nhiên để mở ngữ cảnh là `app/(main)/layout.tsx` — nó chạy trước mọi
trang, nó đã có phiên trong tay. Nhưng trong React Server Components, layout và
page render trong **hai ngữ cảnh async riêng**: `withProject` đặt ở layout
không bao được phần render của page, và trang vẫn ném "thiếu ngữ cảnh".

Nên ngữ cảnh mở ở `loadSnapshot()` / `loadRefData()` — cửa đọc mà trang nào
cũng đi qua. Layout vẫn mở riêng một lần cho đúng lời gọi tên dự án của nó.

### `ownerAction()` thay cho `try { await requireOwner(); … } catch`

31 Server Action đổi từ

```ts
try { await requireOwner(); …thân hàm… } catch (e) { return fail(e); }
```

sang

```ts
return ownerAction(async () => { …thân hàm… });
```

Thân hàm **không đổi một dòng, không đổi một mức thụt đầu dòng** — cái mất đi
chỉ là hai dòng khung ở trên và dưới. Khung mới làm ba việc: kiểm quyền, mở
ngữ cảnh dự án, và chuyển lỗi thành `{ ok: false }`.

Việc thứ hai là lý do nó tồn tại. Thiếu ngữ cảnh thì mọi lời gọi Prisma trong
thân hàm ném lỗi, nên **không có cách nào viết một action mới mà quên lọc theo
dự án** — quên là action đó không chạy được một lần nào, ngay từ lần thử đầu
tiên.

`ownerAction` ném tiếp lỗi mang `digest` thay vì nuốt: `redirect()` của Next
báo hiệu bằng cách ném, và nuốt nó thì một cú điều hướng biến thành một dòng
chữ đỏ vô nghĩa.

### Ngoại lệ `ShareLink` trong lớp bọc — đã gỡ

Đợt trước lớp bọc có một luật riêng: `ShareLink` mà chưa có ngữ cảnh thì cho đi
qua không lọc, kèm `console.warn`. Lý do khi đó là `lib/auth.ts` bị cấm sửa.

Nay luật đó biến mất. `ShareLink` bị lọc như 12 model còn lại. Tra token vẫn
phải không lọc — tra token LÀ cách tìm ra dự án — nhưng nay nó viết rõ
`unscopedPrisma` tại đúng **hai** chỗ (`lib/auth.ts` và
`app/share/[token]/route.ts`), đọc được, `grep` ra được, thay cho một ngoại lệ
mù chạy ngầm trong lớp bọc cho mọi lời gọi.

Cả cây mã nay có đúng ba lời gọi `unscopedPrisma`, cả ba trong `lib/auth.ts` và
route link chia sẻ: hai lần tra token, một lần đếm dự án cho luật cấp-dự-án-
đầu-tiên.

### Sao lưu từ app nay chỉ còn sao lưu MỘT dự án

`exportBackup()` chạy trong ngữ cảnh dự án, nên nút "Tải bản sao lưu" chỉ xuất
dữ liệu của nhà đang mở. Trước đó nó xuất toàn bộ database — ở chế độ nhiều nhà
đó là một vụ rò rỉ dữ liệu đóng gói sẵn, đúng như mục 5.2 `DECISIONS-ENTRA.md`
đã lo.

Khôi phục cũng đổi theo, và theo hướng tốt: xoá-rồi-ghi nay chỉ xoá dữ liệu
của dự án đang mở. Khôi phục nhầm file sao lưu của nhà khác thì khoá ngoại
không cho, cả giao dịch quay lại — hỏng to, không hỏng im.

`scripts/backup.ts` vẫn xuất toàn bộ database: nó là công cụ quản trị chạy ở
máy chủ, không phải nút bấm của người dùng.

### Đã chạy thật trên trình duyệt

13 trang, hai cửa đăng nhập, ba route API. Không một lỗi nào trong log máy chủ.
Chi tiết ở phần báo cáo của đợt; điều đáng ghi lại ở đây là **bài kiểm không
chứng minh được chuyện này**: 325 bài đơn vị vẫn xanh suốt cả đợt trước, trong
khi app không mở nổi một trang nào.

## Khoá ngoại ghép `(projectId, id)` — ranh giới xuống tới database

Hai đợt trước đều kết lại bằng cùng một câu: lớp bọc `lib/project-scope.ts`
lách được. Ai cũng `import { unscopedPrisma }` được, và `include` lồng nhau thì
lớp bọc không với tới. Chừng nào một `Expense` của nhà A còn **trỏ được** sang
`Item` của nhà B thì ranh giới vẫn nằm trong kỷ luật của người viết mã.

Đợt này 19 quan hệ nội bộ đổi sang trỏ bằng **cặp** cột `(projectId, <fk>)`, và
8 model đích mang thêm `@@unique([projectId, id])` để làm đích trỏ. Từ đây,
trỏ chéo dự án không phải là "bị chặn" — nó **không tồn tại được**.

### 19, không phải 20

Đếm lại thì schema có 34 `@relation`: 14 về `Project` (13 bảng sổ + `Membership`),
1 là `Membership.account → Account`, còn **19** là quan hệ nội bộ. `Membership.account`
cố ý KHÔNG ghép: `Account` là toàn cục, một người ở được nhiều dự án — ghép vào
là tự khoá mình.

### `SetNull` không còn dùng được, và đó không phải lựa chọn

9 quan hệ tuỳ chọn trước đây dùng `onDelete: SetNull`. Khoá ngoại ghép set null
**cả cặp cột**, kể cả `projectId` vốn bắt buộc. Prisma không cho qua:

> The `onDelete` referential action of a relation must not be set to `SetNull`
> when a referenced field is required.

Đây là chỗ đáng mừng chứ không phải chỗ vướng. Nếu Prisma cho qua thì xoá một
`Item` sẽ làm hàng loạt `Expense` mất `projectId` — mồ côi đúng kiểu `db push`
để lại ở đợt đầu, và lần này là do chính ràng buộc ta vừa thêm gây ra.

### `NoAction`, không phải `Restrict` — đã thử trên SQLite thật

Còn lại hai đường: `Restrict` hoặc `NoAction`. Hai cái nhìn thì giống nhau —
đều từ chối xoá dòng cha khi dòng con còn trỏ tới. Khác nhau ở **thời điểm
kiểm**: SQLite kiểm `RESTRICT` ngay lập tức, kiểm `NO ACTION` ở **cuối câu
lệnh**.

Khác biệt đó quyết định một chuyện rất thật: xoá một `Project` là xoá dây
chuyền. Cùng một câu lệnh đó vừa xoá `Vendor` vừa xoá `Expense` trỏ vào nó.
Với `RESTRICT`, nếu SQLite đụng `Vendor` trước thì nó chặn — chặn nhầm chính cú
xoá dây chuyền hợp lệ. Với `NO ACTION`, tới cuối câu lệnh cả hai đều đã biến
mất nên không còn gì để vi phạm.

Không đoán chuyện này. Dựng hai database trong bộ nhớ chỉ khác nhau thứ tự
`CREATE TABLE`:

| thứ tự bảng | `RESTRICT` | `NO ACTION` |
| --- | --- | --- |
| `Vendor` trước `Expense` | xoá `Project` chạy được | chạy được |
| `Expense` trước `Vendor` | **bị chặn** | chạy được |

`RESTRICT` đúng hay sai tuỳ thứ tự bảng — tức là tuỳ một thứ không ai kiểm soát.
Chọn `NoAction`.

### Hành vi người dùng đổi ở đâu — ít hơn tưởng

Câu hỏi đặt ra là "xoá một `Item` đang được 20 khoản chi tham chiếu thì sao".
Trả lời: **20 khoản chi bị xoá theo, y như trước đợt này**. `Expense.item` vốn
đã là `Cascade` chứ không phải `SetNull` — đợt này chỉ ghép thêm `projectId`
vào, không đổi hành vi.

Và `grep` cả `lib/actions/` lẫn `components/`: **không có đường nào trên giao
diện xoá hạng mục**. Chỉ có `setItemArchived` (lưu trữ). Xoá cứng trong toàn bộ
app đúng ba chỗ: `deletePlanLine`, xoá mềm khoản chi (`deletedAt`), và
`restoreBackup`.

Nên chỗ hành vi thật sự đổi chỉ còn một: **xoá một hạng mục mà còn hợp đồng /
mốc / phát sinh / dòng kế hoạch trỏ tới thì nay bị từ chối**, trước đây thì gỡ
liên kết rồi xoá. Vì không có nút nào gọi tới nó, người dùng hôm nay không
thấy gì khác. Nhưng ai thêm nút đó sau này phải tự gỡ liên kết trước — ghi lại
ở đây để không ai phải đoán.

### `deletePlanLine` phải gỡ liên kết trước

Chỗ duy nhất trong app xoá cứng một dòng cha. Nó **đã** từ chối xoá khi còn
khoản chi sống trỏ tới — nhưng khoản chi **đã xoá mềm** vẫn giữ `planLineId`,
và `NoAction` không tha. Không sửa thì người dùng nhận một dòng lỗi khoá ngoại
khó hiểu thay vì câu tiếng Việt.

Nay nó `updateMany` gỡ `planLineId` rồi mới `delete`, cả hai trong một giao
dịch. Đó đúng là việc `SetNull` vẫn làm, chỉ khác là viết rõ ra và **chỉ đụng
cột `planLineId`, không đụng `projectId`**.

### Đường nâng cấp: `--accept-data-loss`, và lần này `db push` có kêu

Đợt đầu `db push` báo "in sync" trong 1,14 giây rồi để lại 582 dòng mồ côi.
Lần này nó **từ chối chạy**:

> A unique constraint covering the columns `[projectId,id]` on the table
> `CategoryGroup` will be added. If there are existing duplicate values, this
> will fail. → Use the `--accept-data-loss` flag

Cảnh báo này vô hại ở đây — `id` là khoá chính nên `(projectId, id)` không thể
trùng — nhưng vẫn phải thêm cờ. Đã thử trên bản sao database thật (598 dòng):
sau khi push vẫn **598 dòng**, `PRAGMA foreign_key_check` sạch, 0 dòng
`projectId` rỗng, và insert trỏ chéo dự án bị database từ chối.

Thứ tự chạy khi nâng cấp một database đang có dữ liệu:

1. sao lưu file `.db`
2. `npx prisma db push --skip-generate --accept-data-loss`
3. `npm run db:backfill` — chỉ cần nếu đây là lần đầu có `projectId`
4. `npm run db:check-refs` — phải ra "sạch" ở cả ba câu

### `npm run db:check-refs` — vì vẫn không được tin `db push`

SQLite dựng lại bảng khi khoá ngoại đổi, và **không kiểm lại dữ liệu đã có**.
Ràng buộc mới chỉ chặn dòng ghi từ đó trở đi; một dòng trỏ chéo có sẵn từ trước
sẽ sống sót qua `db push` mà không ai hay. Bài học đợt đầu, áp dụng lại.

`scripts/check-refs.ts` hỏi ba câu: `PRAGMA foreign_key_check`, còn dòng nào
`projectId` rỗng không, và có dòng con nào trỏ sang dự án khác không (soát đủ
19 quan hệ). Đã thử gieo lỗi để chắc nó biết kêu — gieo 1 `Item` của B dưới
nhóm của A, 1 `Expense` của A trỏ sang `Item` của B, 1 `Vendor` `projectId`
rỗng: nó bắt cả ba và trả mã thoát khác 0. Một script soát không bao giờ đỏ
được là một script vô dụng.

### Chỉ mục `@@index([projectId])` nay thừa ở 7 model — cố ý không gỡ

`@@unique([projectId, id])` đã phục vụ được mọi truy vấn lọc theo `projectId`
(cột trái nhất). Bảy `@@index([projectId])` cũ thành thừa. Không gỡ: gỡ chúng
bắt `db push` dựng lại bảng thêm một vòng nữa trên database thật, đổi lấy một
chút tốc độ ghi. Đợt này rủi ro lớn nhất là dữ liệu, không phải tốc độ.

### Còn hở chỗ nào

- **`$queryRaw` vẫn thấy cả hai nhà.** Khoá ngoại không giúp gì ở đây, nó chỉ
  chặn GHI sai chứ không lọc ĐỌC. Vẫn phải tự nhớ.
- **Khoá ngoại ghép không thay lớp bọc, nó bọc lưng cho lớp bọc.** Lớp bọc lo
  việc "đọc đúng nhà"; khoá ngoại lo việc "không nhà nào trỏ sang nhà khác".
  Thiếu một trong hai đều hở.
- **`Account` và `Membership` vẫn ngoài ranh giới**, đúng như thiết kế. Ai sửa
  được `Membership` thì vào được sổ nhà khác — chốt ở đó là phân quyền, không
  phải khoá ngoại.
- **`ShareLink.token` vẫn duy nhất toàn cục.** Tra token là cách tìm ra dự án,
  nên nó phải đi bằng client không bọc. Hai chỗ, đều viết rõ tại chỗ.

---

## Đẩy lên GitHub công khai (2026-12-16)

### Viết lại lịch sử trước khi đẩy — cửa sổ duy nhất

`.env.example` được git theo dõi, và từ commit đầu `e1f0747` qua ba commit nó
chứa ĐÚNG giá trị thật của `OWNER_PASSWORD` và `AUTH_SECRET`. Đã vá file ở
`1d6c86c` và đổi cả hai giá trị, nhưng lịch sử thì vẫn mang giá trị cũ.

Lúc repo chưa có remote, phạm vi lộ chỉ là một ổ đĩa. Đẩy lên GitHub công khai
đổi hẳn bản chất: GitHub giữ bản sao của commit kể cả sau force-push, có bot
quét, có bên lưu lại. Nên đã chạy `git filter-repo --replace-text` trên cả 28
commit, thay hai giá trị bằng `XOA-KHOI-LICH-SU`, TRƯỚC lần đẩy đầu tiên.

Làm lúc đó được vì repo còn trống: chưa ai clone, chưa ai fork, không ai phải
sửa remote. Sau lần đẩy đầu thì không còn cửa sổ ấy nữa.

Kiểm ba lớp: quét giá trị cũ trên toàn lịch sử (không còn), quét mẫu khoá API
và private key (0), và đọc `.env.example` của commit đầu tiên QUA API GITHUB —
máy chủ trả về `XOA-KHOI-LICH-SU`. Lớp thứ ba mới là bằng chứng thật, hai lớp
đầu chỉ chứng minh máy mình sạch.

Mã nguồn không đổi một dòng (17.635 dòng y nguyên), `tsc` sạch, 335 bài xanh
sau khi viết lại. `.env` thật không bị đụng vì nó chưa bao giờ trong git.

Phải gỡ cả ba worktree trước khi viết lại — chúng trỏ vào commit sắp bị thay.
Việc commit phần mobile và Entra ngay trước đó hoá ra là điều kiện cần: nếu
còn code chưa commit trong worktree thì lúc gỡ là mất.

Bản sao lưu mirror đủ 4 nhánh với lịch sử cũ nằm ở scratchpad.

### Giữ `seed-data.json` với số liệu thật, dù repo công khai

`seed-data.json` có trong git từ commit đầu: 123 khoản chi, 11 thanh toán trực
tiếp, tổng 2.270.435.810 ₫, kèm tên hai nhà thầu thật (Thiên Phát, Sinh Thu)
và số tiền từng đợt của họ.

Đã nêu với chủ dự án trước khi để công khai, gồm cả điểm khác căn bản so với
chuyện mật khẩu: mật khẩu đổi được, dữ liệu này thì không — ai tải về rồi thì
giữ vĩnh viễn. Và hai nhà thầu không được hỏi ý kiến, trong khi giá họ nhận và
lịch tạm ứng của họ giờ công khai cho đối thủ của họ đọc.

Chủ dự án quyết định giữ nguyên số thật. Ghi lại ở đây để đợt sau không ai mở
ra hỏi lại, và để ai đọc repo biết đây là lựa chọn có cân nhắc chứ không phải
sơ suất.

Hệ quả cho các đợt sau: `dev.db` chưa bao giờ trong git và PHẢI giữ nguyên như
vậy — `seed-data.json` là ảnh chụp một lần, còn `dev.db` thì lớn dần theo mọi
thứ nhập vào sau này.

### Token `gh` trong môi trường này chỉ đọc được

Token đăng nhập bằng một tài khoản, repo thuộc tài khoản khác: `admin: false`,
`push: false`. Nên `gh api` không bật được Push protection và không đọc được
`security_and_analysis` (trả rỗng, không phải "đã tắt"). Chủ dự án tự bật trên
web. Git đẩy được là nhờ credential khác trong Windows Credential Manager.

---

## Chuyển từ SQLite sang PostgreSQL (2026-12-16)

### Một database RIÊNG trong container đang chạy, không dựng container mới

Container `xaynha-postgres` (PostgreSQL 18, cổng 5433) đã chạy sẵn cho backend
.NET và Keycloak, trong đó có ba database không được đụng: `keycloak`,
`xaynha_expenses`, `xaynha_planning`. App web thêm hai cái của riêng nó:

- `xaynha_web` — dữ liệu thật, schema `public`
- `xaynha_web_test` — nơi mọi bộ kiểm thử dựng schema tạm

Hai database chứ không phải một, vì bộ test chạy `prisma db push --force-reset`
— lệnh đó XOÁ SẠCH cái nó trỏ tới. Để schema test nằm chung database với dữ
liệu thật là để một lỗi gõ nhầm cách sổ chi đúng một dấu cách. Tách ra thì
nhầm thế nào cũng chỉ rơi vào `xaynha_web_test`.

`tests/pg-schema.ts` còn chặn thêm một lớp: nếu `TEST_DATABASE_URL` trỏ đúng
`host:cổng/database` của `DATABASE_URL` thì nó ném lỗi chứ không chạy.

### Mỗi file test một SCHEMA, không phải một database

Đây là phần lớn nhất của đợt này, lớn hơn chuyện đổi `provider` nhiều lần.

Năm file tự dựng database (`project-context`, `project-isolation`,
`project-switch`, `seed-db`, và `check-refs` mới) cộng ba database E2E cộng
`scripts/perf.ts` — chín chỗ, tất cả đều dựa trên một tiền đề của SQLite: "một
database mới là một file mới". Postgres không có khái niệm đó. Vitest chạy các
file test SONG SONG, nên chín chỗ ấy mà cùng trỏ một database là chúng
`--force-reset` lên nhau giữa chừng.

Ba hướng khả dĩ: schema riêng, database riêng, hay bắt chạy tuần tự. Chọn
schema riêng.

- **Tuần tự** là hướng tệ nhất: nó đổi một vấn đề cô lập lấy một vấn đề tốc độ,
  và tốc độ thì mất vĩnh viễn, còn cô lập thì vẫn phải nghĩ lại từ đầu nếu sau
  này ai đó bật song song lên.
- **Database riêng** chạy được, nhưng `CREATE DATABASE` đắt hơn `CREATE SCHEMA`
  và để lại rác ở cấp cao hơn khi một lần chạy bị ngắt giữa chừng.
- **Schema riêng** giữ nguyên chạy song song. Đã đo tận mắt trước khi tin: dựng
  schema `canary` có dữ liệu, rồi `prisma db push --force-reset` với
  `?schema=t_probe` — `t_probe` được dựng lại, `canary` không suy suyển một
  dòng. Prisma chỉ xoá đúng schema ghi trong URL.

Đo thật, không đoán: 376 bài cũ chạy **19,8 giây** trên SQLite, **10–12 giây**
trên Postgres. Bộ đầy đủ 381 bài (thêm 5 bài gieo lỗi, mỗi bài đẻ hai tiến
trình `tsx`) là 22–24 giây. Chạy ba lần liên tiếp, cả ba xanh.

Tên schema đặt CỐ ĐỊNH theo từng file (`test_ctx`, `test_iso`, …) chứ không
sinh ngẫu nhiên. Đổi lại: không chạy được hai `vitest run` cùng lúc trên cùng
một máy. Chấp nhận — đổi lấy việc dọn dẹp đơn giản và không bao giờ để lại một
đống schema rác tên lạ khi một lần chạy bị Ctrl-C.

### `PRAGMA foreign_key_check` không có bên Postgres — và câu hỏi cũng đã khác

Dễ nhất là xoá câu đó rồi bảo "Postgres kiểm khoá ngoại lúc ghi nên không cần".
Nửa đầu đúng, nửa sau sai: Postgres chỉ kiểm nếu ràng buộc CÓ MẶT. Mà cái
`db push` làm im lặng trên Postgres không phải là bỏ qua dữ liệu cũ — nó dựng
lại bảng, báo "in sync", và không ai đếm lại xem 19 khoá ngoại ghép có còn đủ
19 không. Thiếu một cái thì cửa mở toang mà màn hình vẫn xanh.

Nên `scripts/check-refs.ts` nay hỏi BỐN câu thay vì ba:

1. 19 khoá ngoại ghép `(projectId, <fk>)` + 15 khoá `projectId → Project` có
   đủ, trỏ đúng `(projectId, id)`, và `convalidated` chưa? (`NOT VALID` nghĩa
   là dữ liệu cũ chưa bao giờ bị soát.) Đọc từ `pg_constraint`, lọc theo
   `current_schema()` để soát được đúng schema đang trỏ tới.
2. Có dòng con nào trỏ vào khoảng không? Hỏi bằng `LEFT JOIN` chứ KHÔNG hỏi
   database — vì nếu câu 1 đỏ thì database chẳng có ràng buộc nào để trả lời.
3. Còn dòng nào `projectId = ""`?
4. Còn dòng nào trỏ chéo sang dự án khác?

### Script soát phải đỏ được — và giờ nó tự chứng minh mỗi lần chạy

Nguyên tắc cũ: một script soát không bao giờ đỏ được là một script vô dụng.
Thời SQLite nó được kiểm bằng tay một lần rồi thôi.

Lần này làm thành bài kiểm thường trực: `tests/unit/check-refs.test.ts` gỡ tạm
một khoá ngoại ra (lấy định nghĩa bằng `pg_get_constraintdef` rồi lắp lại y
nguyên), nhét dòng hỏng vào, chạy `scripts/check-refs.ts` bằng tiến trình
riêng, và đòi mã thoát khác 0. Bốn loại lỗi:

- thiếu một khoá ngoại ghép, dù không dòng nào sai
- dòng trỏ chéo sang dự án khác
- dòng trỏ vào khoảng không
- dòng còn `projectId = ""`

Cộng một bài thứ năm: database sạch thì phải xanh và trả 0. Không có bài đó
thì bốn bài kia vẫn xanh kể cả khi script hỏng theo kiểu "đỏ với mọi thứ".

Trên Postgres, gieo lỗi BẮT BUỘC phải gỡ ràng buộc trước. Đó không phải là
lách luật — đó đúng là kịch bản thật đang đề phòng: một `db push` làm rơi mất
ràng buộc, rồi dữ liệu sai đi vào bằng cửa đang mở.

### Chuyển 583 dòng: `node:sqlite` + DMMF, `INSERT` thô, một giao dịch

`scripts/sqlite-sang-postgres.ts`. Ba chỗ cố ý đi vòng:

- **Không dựng client Prisma thứ hai cho SQLite.** Một file schema chỉ khai
  được một `provider`, nên đọc bên SQLite phải có client riêng — trừ khi đọc
  thẳng bằng `node:sqlite` (Node 22+). Kiểu cột thì lấy từ
  `Prisma.dmmf.datamodel`, nên không phải chép tay bảng ánh xạ kiểu của 18
  model và không phải nhớ cập nhật nó.
- **`setReadBigInts(true)`.** Mặc định `node:sqlite` trả số nguyên về `number`.
  2,5 tỉ nằm thừa trong vùng an toàn của `number`, nhưng "thừa chỗ" không phải
  là "chắc chắn", và đây là tiền. Bật cờ đó thì mọi số nguyên ra khỏi SQLite
  đều là `bigint`, không đi qua float một bước nào.
- **`INSERT` thô có tham số, không `createMany`.** Prisma TỰ ĐẶT `@updatedAt`
  mỗi lần `create`. Đi qua `createMany` là cả 583 dòng mang dấu thời gian của
  hôm chuyển — mất sạch ngày tháng thật, mà không có lời cảnh báo nào.

Toàn bộ nằm trong một `$transaction`: lệch một dòng là dừng, và bên đích không
còn lại thứ gì dở dang để phải đoán.

Script đếm TỪNG BẢNG trước, chuyển, đếm lại TỪNG BẢNG, so; rồi tính tổng đã chi
ở CẢ HAI bên và so với nhau; rồi tự gọi `db:check-refs`. Chạy lần hai mà bên
đích đã có dòng thì nó từ chối, phải thêm `--lam-lai` mới xoá và làm lại.

Đã chạy thật trên bản sao của `prisma/dev.db`: 18 bảng khớp từng dòng, tổng
583; `2.243.690.810 ₫` qua 130 khoản PAID; 134 khoản chi; 307 từ khoá; ngân
sách `2.500.000.000`. Và so thêm từng trường của cả 134 khoản chi giữa hai bên
— `amount`, `date`, `createdAt`, `updatedAt`, `deletedAt`, `isEstimate`,
`status` — lệch 0. `createdAt = 1797391858985` bên SQLite ra
`2026-12-16T03:30:58.985Z` bên Postgres, đúng tới mili-giây.

### Vẫn giữ `String` cho các trường kiểu enum, dù Postgres có enum thật

Thời SQLite đó là bắt buộc. Giờ thì không còn bắt buộc, nhưng vẫn giữ: đổi sang
enum thật là đổi kiểu trên 9 cột đang có dữ liệu thật, trong khi ràng buộc đã
nằm sẵn ở Zod và union type của TypeScript ở tầng action. Đợt này rủi ro lớn
nhất là dữ liệu, không phải là chặt chẽ thêm một tầng nữa.

### `onDelete: NoAction` vẫn đúng trên Postgres — đã thử lại

Chú thích trong `schema.prisma` chọn `NoAction` thay `Restrict` vì SQLite kiểm
`NO ACTION` ở cuối câu lệnh. Postgres cũng vậy, nhưng lý lẽ "cũng vậy" không
phải là bằng chứng. Đã thử thật sau khi chuyển: xoá một `Project` có 134 khoản
chi, 76 hạng mục, 307 từ khoá — xoá dây chuyền đi qua trọn vẹn, không vướng
ràng buộc nào, không còn dòng nào sót lại.

### `SELECT … FROM Expense` không có nháy kép là một lỗi chỉ Postgres mới thấy

`tests/unit/project-isolation.test.ts` có một bài dùng `$queryRaw` thô để
chứng minh `$queryRaw` KHÔNG đi qua lớp bọc dự án. Câu đó viết
`FROM Expense` không nháy. SQLite không phân biệt hoa thường nên nó chạy;
Postgres hạ tên không nháy thành chữ thường và báo không có bảng `expense`.
Đổi thành `FROM "Expense"`.

Đây là loại lỗi mà `tsc` không thấy, `prisma validate` không thấy, và chỉ có
chạy thật mới thấy. Trong cây mã này chỉ có đúng một chỗ như vậy — đã soát
toàn bộ `$queryRaw`/`$executeRaw`.

### Docker thành điều kiện bắt buộc để dev — khác hẳn trải nghiệm cũ

Thời SQLite, clone về là chạy được: file `dev.db` luôn có đó. Bây giờ Docker
tắt thì `npm run dev`, `npm test`, `npm run e2e` đều chết với
`Can't reach database server at 127.0.0.1:5433`. Đã viết thẳng điều này lên
đầu `README.md` kèm lệnh bật lại và cảnh báo đừng bao giờ `docker compose down -v`
(volume đó giữ toàn bộ người dùng Keycloak).

Đó là cái giá của đợt này. Đổi lại: một database thật dùng chung được với
backend .NET, khoá ngoại được kiểm ngay lúc ghi thay vì cuối câu lệnh, và
`information_schema`/`pg_constraint` cho soát lại được chính cái schema vừa
push — thứ SQLite không có.

`npm run perf` đã đo lại trên Postgres: 5.000 khoản chi, nhanh nhất 308 ms,
chậm nhất 408 ms, ngưỡng 1.000 ms. Đi qua socket vẫn thừa chỗ.

### Còn hở chỗ nào

- ~~Chưa chạy `npm run db:chuyen` trên `prisma/dev.db` THẬT.~~ **Đã chạy
  (2026-12-22).** 583 dòng sang đủ, 18 bảng khớp từng dòng, `2.243.690.810 ₫`
  khớp từng đồng, `db:check-refs` sạch cả bốn câu. Bốn file `.db` cũ đã xoá
  sau khi xuất một bản sao lưu JSON vào `backups/`.
- **`node:sqlite` còn là tính năng thử nghiệm của Node.** Nó in một dòng
  `ExperimentalWarning` mỗi lần chạy. Chấp nhận được vì script chuyển dữ liệu
  chạy đúng một lần rồi thôi, nhưng nếu Node đổi API thì script này hỏng.
- **Không chạy được hai `vitest run` cùng lúc.** Tên schema cố định theo file
  test. Trên máy một người thì không thành vấn đề; CI chạy nhiều nhánh song
  song trên cùng một Postgres thì phải đặt `TEST_DATABASE_URL` khác nhau cho
  mỗi nhánh.
- ~~E2E Keycloak chưa chạy.~~ **Đã chạy ở cây chính (2026-12-22):** 51 xanh,
  2 bỏ qua (hai bài làm mới token cần gateway .NET). Gồm đủ 9 bài Keycloak
  trên máy chủ Keycloak thật.
- **Chưa có migration thật.** Vẫn `db push` như cũ, không `prisma migrate`.
  Postgres thì `prisma migrate` dùng được đàng hoàng (SQLite trước đây mới là
  chỗ nó hay dựng lại cả bảng) — nhưng đổi sang nó là một đợt riêng, và đợt này
  đã đủ dài.

---

## Dọn lặt vặt (2026-12-22)

### Xoá bốn file SQLite, sau khi có đường lui

`prisma/dev.db` và ba file e2e (~2 MB) là bản sổ chi thật ở dạng cũ. Trước khi
xoá: chạy `npm run backup` xuất 583 dòng ra `backups/` (đã gitignore), và kiểm
Postgres vẫn đúng `2.243.690.810 ₫` / 134 khoản. Scratchpad cũng còn bốn bản
`.bak`, nhưng scratchpad có thể bị dọn bất cứ lúc nào — nên không tính là
đường lui.

Giữ dòng `prisma/*.db` trong `.gitignore` dù file đã xoá: ai chạy lại
`npm run db:chuyen` sẽ lại sinh ra file ở đó, và file đó mang nguyên sổ chi.

### Keycloak: container chạy theo cấu hình cũ hơn compose

E2E Keycloak bỏ qua 9 bài, báo "Keycloak không chạy ở localhost:8080", trong
khi container `healthy`. Nguyên nhân: container tạo **15/12 03:47**, dòng
`ports: 127.0.0.1:8080:8080` thêm vào compose **15/12 14:38** — sau đó. Docker
không đổi được ánh xạ cổng của container đang có, nên phải tạo lại.

Tạo lại container Keycloak từng bị cấm trong tài liệu này, vì sợ mất user. Soát
lại thì nỗi sợ ấy sai: user, realm và mọi vá sống nằm trong database `keycloak`
của Postgres, không trong container. Vẫn `pg_dump` 374 KB trước khi động vào.
Sau khi tạo lại: 6 tài khoản còn nguyên, 7 dòng `realm_smtp_config` còn nguyên.

Lần `--force-recreate` đầu hỏng: cổng 9000 đã bị `aeagent` (một chương trình
của máy, không phải của dự án) giữ trên `0.0.0.0`. Bỏ ánh xạ 9000 khỏi compose
thay vì tắt chương trình kia — cổng quản trị không cần mở ra host, health check
chạy bên trong container.

**Bài học cho sau này:** container `healthy` không có nghĩa là cấu hình của nó
khớp compose. `docker compose up -d` cũng KHÔNG tự sửa — nó so hash cấu hình và
thấy khớp. Phải `--force-recreate`.

### Dọn lời mời đã chết

`createInviteAction` xoá lời mời đã chết quá 30 ngày của dự án đang mở, trước
khi thêm cái mới. Ba lựa chọn, mỗi cái có lý do:

- **30 ngày, không phải xoá ngay:** chủ nhà còn muốn thấy "link gửi cho anh
  Tuấn đã có người dùng hôm kia". Bảng sạch mà mất vết ai vào bằng đường nào
  thì không đáng.
- **Gắn vào lúc tạo, không phải lịch chạy nền:** dọn đúng lúc bảng sắp dài
  thêm, và không phải nuôi một thứ chạy ngầm chỉ để xoá vài dòng. Đổi lại, dự
  án không ai mời ai nữa thì không bao giờ được dọn — khi ấy bảng cũng không
  dài thêm.
- **Qua `prisma` có lớp bọc, không `unscopedPrisma`:** cú dọn chỉ thấy dự án
  đang mở. Có một bài kiểm riêng gieo lời mời chết của nhà B rồi khẳng định nó
  còn nguyên sau khi nhà A tạo link.

Ba bài kiểm, và đã gỡ đoạn dọn ra chạy thử để chắc chúng biết kêu: đỏ đúng một
bài, trả lại thì xanh.

---

## CI trên GitHub Actions (2026-12-22)

### Hai việc song song, không nối tiếp

Kiểu dữ liệu + 384 bài đơn vị xong trong 57 giây; 64 kịch bản đầu-cuối mất 3
phút 19. Nối tiếp thì một lỗi gõ nhầm kiểu cũng phải chờ hết e2e mới biết.
Song song tốn gấp đôi máy ảo nhưng người đẩy mã lên biết sớm hơn ba phút, và
máy ảo cho repo công khai thì miễn phí.

### Keycloak chạy bằng `docker run`, không phải service container

Service container của Actions không gắn được thư mục vào, mà Keycloak cần thư
mục realm để `--import-realm` đọc. Nên `docker run` tay, đặt tên đúng
`xaynha-keycloak` vì `setup-dev-secrets.sh` gọi `docker exec` theo tên ấy.

Dùng `start-dev` với H2 nhúng, không nối vào Postgres: container này sống đúng
một lần chạy rồi bị xoá, không có gì để giữ.

### CI chạy đúng script mà người chạy

Hai tài khoản thử nằm trong file realm nhưng **không có mật khẩu** — file ấy
công khai trên git. CI sinh `backend/infra/.env` rồi gọi
`setup-dev-secrets.sh`, đúng script mà máy lập trình gọi.

Có thể viết riêng một đường tắt cho CI, nhưng thế thì script thật không ai
kiểm. Giờ nếu nó hỏng, CI đỏ ngay.

### Lần chạy đầu đỏ, và nó đỏ vì một lý do đúng

Bước đặt mật khẩu trả về: *"Mật khẩu không hợp lệ: phải chứa ít nhất 1 ký tự
viết hoa"*. Realm có `passwordPolicy: length(12) and upperCase(1) and
lowerCase(1) and digits(1) and specialChars(1) and notUsername and
passwordHistory(3)` — mật khẩu CI toàn chữ thường.

Hai đường sửa: nới chính sách cho CI dễ chạy, hoặc chiều nó. Chọn đường thứ
hai. Một realm dễ dãi trong CI là một realm không còn kiểm được thứ nó sinh ra
để kiểm, và chính sách ấy đang bảo vệ tài khoản thật.

### Mật khẩu trong file workflow là cố ý

`.github/workflows/kiem-thu.yml` công khai và chứa mật khẩu nhìn thấy được.
Không lấy từ Secrets, vì:

- Chúng chỉ sống trong một Postgres và một Keycloak vứt đi sau mỗi lần chạy.
- Để trong Secrets thì người đọc workflow tưởng chúng là thật, và sớm muộn ai
  đó mang một giá trị như thế sang chỗ thật.
- Mọi giá trị đều mang chữ `Khong-Bi-Mat` ngay trong nó, để ai đọc cũng thấy.

### Chưa có phần đưa lên máy chủ

CI xong; CD chưa. Chưa chọn nơi chạy thật, mà nơi ấy quyết định gần như mọi
thứ của phần CD: dựng ảnh hay đẩy mã, database ở đâu, Keycloak ở đâu, bí mật
giữ bằng gì. Chọn trước, viết sau.

---

## Đăng nhập chuyển từ Keycloak sang XayNha.Identity.Api (2026-12-31)

Keycloak không còn nằm trên đường đăng nhập. App gọi thẳng service .NET của
chính dự án, cổng 8003. Container Keycloak vẫn còn trong `docker compose` và
backend vẫn dựng được nó, nhưng web không đi qua đó nữa.

### Identity không phải OIDC provider đầy đủ, nên form phải nằm trong app

Không có `/authorize`, không có authorization code, không có PKCE. Đăng nhập
là `POST /identity/dang-nhap` với JSON `{email, matKhau}`, trả token ngay
trong thân.

Hệ quả kéo theo cả loạt: trang đăng nhập phải tự dựng form mật khẩu (trước đó
cố ý KHÔNG dựng, vì realm đã có sẵn), `lib/oidc-start.ts` và cặp cookie
`qlxn_oidc_state`/`qlxn_oidc_verifier` không còn gì để giữ,
`app/api/auth/callback/` không còn ai gọi, và toàn bộ phần PKCE trong
`lib/oidc.ts` biến mất cùng 11 bài kiểm thử của nó. Những bài ấy bị xoá vì
**hành vi chúng giữ không còn tồn tại**, không phải vì chúng đỏ.

Mất theo luôn hai thứ thật sự có giá: trang quên mật khẩu (realm bật
`resetPasswordAllowed`) và xác minh email. Identity chưa mở endpoint nào cho
cả hai. Đây là một bước lùi có ý thức, ghi ra đây để không ai tưởng là quên.

### Vai trò nằm phẳng ở gốc token, và đó là cái bẫy nguy hiểm nhất

Keycloak gói trong `realm_access.roles`; Identity để `roles` phẳng ở gốc
payload. Đọc nhầm chỗ thì mảng vai trò rỗng → `mapVaiTro` trả null →
`getSessionState()` trả `{kind:"none"}` → người dùng đăng nhập **thành công**
rồi bị đá về trang đăng nhập, không một thông báo lỗi nào. Không có gì đỏ,
không có gì vào nhật ký.

Chốt: `tests/unit/identity.test.ts` có một cặp bài — một bài khẳng định token
kiểu Keycloak cho ra mảng rỗng, một bài khẳng định token Identity thật cho ra
`owner`. Một mình bài đầu vẫn xanh khi code đọc nhầm chỗ; phải có cả hai.

### `roles` phải được chuẩn hoá về MẢNG, không phải vì gọn

`mapVaiTro` gọi `roles.includes("owner")`. Một **chuỗi** cũng có `.includes`,
nên nếu token mang `roles: "owners"` mà không chuẩn hoá thì
`"owners".includes("owner")` ra `true` và người đó thành chủ nhà. Đây không
phải phòng xa: `BoPhatToken` bên .NET có hẳn một đoạn chú thích cảnh báo đúng
chuyện ghi ra chuỗi thay vì mảng.

`readClaims` ép về mảng ngay tại chỗ đọc, và có bài kiểm riêng cho nó.

### Vai trò vẫn đọc từ database, không đọc từ token ở mỗi request

Giữ nguyên thiết kế cũ, và lý do cũng không đổi: cookie đã ký không giả được
nhưng nó ghi lại vai trò ở thời điểm **đăng nhập**. Tin nó nghĩa là hạ quyền
một người xong họ vẫn giữ quyền cũ tới khi cookie hết hạn.

Nên chỗ duy nhất đọc vai trò ra khỏi token là `createAuthSession()`, lúc
**tạo** phiên. Từ đó trở đi `AuthSession.roles` là nguồn sự thật, và
`getSessionState()` tra lại nó mỗi request.

Identity làm phần việc còn lại của mình: `PUT /identity/nguoi-dung/{id}/vai-tro`
huỷ luôn mọi chuỗi refresh token của người bị đổi quyền, nên họ không làm mới
được nữa.

### Khoá chống đua khi làm mới token: giữ nguyên, và lý do còn nặng hơn trước

`lib/auth-session.ts` (đổi tên từ `lib/oidc-session.ts`) vẫn có `Map`
`dangLamMoi` chặn hai request song song cùng đem một refresh token đi đổi.

Keycloak bật xoay vòng bằng cấu hình realm, tức là về lý thuyết tắt được.
Identity thì xoay vòng là chuyện đã nướng sẵn vào `BoRefreshToken`, không có
công tắc nào — và nó còn chặt hơn: đem một token đi đổi lần thứ hai thì cả
**chuỗi** bị huỷ, vì khi một token được dùng hai lần thì không ai biết trong
hai bên ai là kẻ trộm. Gỡ khoá đó không còn chỉ làm hỏng một lượt gọi; nó giết
phiên.

### `OWNER_PASSWORD` giữ lại làm cửa cứu hộ, mở đúng một trường hợp

Trước đợt này, cắm Keycloak vào là đường mật khẩu đơn **tắt hẳn**. Giờ thì
không: app đang được dùng thật hằng ngày, và nếu Identity chết thì chủ nhà mất
luôn đường vào sổ chi của chính mình.

Cửa sau chỉ mở khi lời gọi Identity hỏng ở tầng **kết nối** — không gọi tới
được, hoặc service trả 5xx. Identity trả lời "sai mật khẩu" thì cửa này đóng.
Nếu mở cả ở nhánh kia thì mỗi lần ai đó gõ một email bất kỳ kèm đúng mật khẩu
chủ nhà là vào thẳng, và cả tầng xác thực vừa dựng thành vô nghĩa.

Hai nửa đều có bài kiểm, và **dùng chung một mật khẩu** (`CUA_SAU_PASSWORD`):

- `tests/e2e/identity.spec.ts` bài 2 — Identity sống, cửa phải đóng. Máy chủ
  3102 vì vậy CÓ đặt `OWNER_PASSWORD`, ngược hẳn với thời Keycloak (hồi đó bỏ
  trống để chứng minh cửa kia đóng).
- `tests/e2e/identity-hong.spec.ts` — máy chủ 3103, `IDENTITY_URL` trỏ vào
  cổng 9 (không ai nghe), cửa phải mở.

Tách mật khẩu ra hai giá trị khác nhau thì bài "cửa đóng" vẫn xanh kể cả khi
cửa sau mở toang, vì nó gõ một mật khẩu không đúng với cái gì cả.

Nhóm 3103 không cần Docker, không cần .NET. Đó là cố ý: một cửa thoát hiểm
không ai thử bao giờ là một cửa thoát hiểm đã khoá.

### 429 là một lý do RIÊNG, và nó không được mở cửa sau

Identity chặn 10 lần gọi `/identity/dang-nhap` + `/identity/dang-ky` mỗi phút
cho mỗi địa chỉ IP. Phát hiện ra lúc chạy e2e: từ khoảng bài thứ sáu trở đi,
cả bộ dùng chung một suất và bắt đầu ăn 429.

Hai việc phải làm, và việc thứ hai mới là việc quan trọng:

1. Đặt tên cho nó (`qua-nhieu`) và nói ra màn hình "chờ một phút rồi thử
   lại", thay vì câu "đăng nhập không thành công" chẳng chỉ đường cho ai.
2. **Không** gộp nó vào `khong-ket-noi`. 429 nghĩa là Identity đang sống và
   đang từ chối. Gộp vào nghĩa là kẻ dò mật khẩu chỉ việc bắn đủ nhanh để tự
   làm Identity im lặng, rồi gõ tiếp vào cửa sau `OWNER_PASSWORD` — tức là
   biến chính cơ chế chống dò thành đường mở cửa.

Bộ e2e tự ghìm mình lại bằng một cửa sổ trượt 9 lượt / 60 giây
(`choPhepGoiCuaDangNhap`), chứ **không** nới trần ở phía Identity cho dễ
chạy. Cái trần ấy là thật, và nó đang bảo vệ đúng cái cửa mà người ta mang
danh sách mật khẩu rò rỉ tới.

### Danh tính `Account` đổi issuer — và nó đổi cả tài khoản

`identityOf()` dựng `(issuer, subject)` từ `KEYCLOAK_ISSUER` + tên người dùng
Keycloak; nay là `IDENTITY_URL` + email. **Cả hai vế đều đổi**, nên tài khoản
cũ (`keycloak`/`chunha`) và tài khoản mới (`http://localhost:8003`/
`chunha@xaynha.local`) là hai dòng `Account` khác nhau, và `Membership` của
dòng cũ không theo sang.

Chấp nhận được hôm nay vì luật cấp-dự-án-đầu-tiên còn bật: database có đúng
một dự án nên người đăng nhập mới được cấp `Membership` ngay. Ngày có dự án
thứ hai thì luật tự tắt, và lúc đó việc chuyển nhà cung cấp sẽ cần một bước
chuyển `Account` thật sự. Chưa viết, vì chưa có dự án thứ hai.

`subject` dùng email chứ không dùng `sub` (GUID) — dù `sub` mới là thứ ổn định
suốt đời tài khoản theo đúng chú thích trong `BoPhatToken`. Lý do: cột
`AuthSession.username` vừa là danh tính vừa là tên hiển thị, tách đôi nó là
thêm một cột và sửa cả đường Entra. Hôm nay vô hại vì Identity **không có**
endpoint đổi email. Ngày nó có thì đây là chỗ phải sửa trước.

### `AuthSession.idToken` giữ nguyên trong schema, nhưng đường Identity để rỗng

Identity không phát `id_token`, và đăng xuất bên đó nhận `refreshToken` chứ
không nhận `id_token_hint`. Cột vẫn còn vì `lib/entra-session.ts` đang dùng
thật. Không xoá cột, không bịa giá trị vào đó — có một bài kiểm riêng khẳng
định lúc làm mới token thì câu `update` **không chạm** vào `idToken`, để lần
sau ai đó "cho đồng bộ" sẽ thấy đỏ.

### Đăng xuất phải báo cho Identity

`endSession()` xoá dòng `AuthSession`, nhưng chuỗi refresh bên Identity sống
tới 14 ngày. Một bản sao lọt ra ngoài trong khoảng đó vẫn đổi được access
token mới. Nên `logoutAction` lấy refresh token ra **trước**, xoá phiên, rồi
gọi `POST /identity/dang-xuat`. Gọi sau chứ không gọi trước: lời gọi ấy có thể
hỏng vì mạng, và đăng xuất thì không bao giờ được phép hỏng.

### Đường Entra không đụng tới

`app/login/entra/`, `app/api/auth/entra-callback/`, `lib/entra*.ts` giữ
nguyên, vẫn tắt. `/identity/dang-nhap/microsoft/xong` trả token trong thân
JSON chứ không điều hướng, nên nối web vào nó cần thiết kế lại hẳn — đó là
việc của một đợt khác.

### CI dựng Identity thật, và có chốt chống xanh giả

Job e2e cài .NET 10, tạo database `xaynha_identity`, sinh khoá ký bằng đúng
`backend/infra/sinh-khoa-jwt.sh` mà máy lập trình chạy, rồi khởi động
`XayNha.Identity.Api` (nó tự chạy migration và gieo vai trò lúc khởi động).

Chỉ dựng Identity, không dựng cả bốn service: hai service nghiệp vụ cần
RabbitMQ, mà bộ e2e chỉ gọi tới gateway ở hai bài làm mới token. Hai bài đó
**được bỏ qua trong CI**, kèm lý do in ra màn hình. Đây là một khoảng hở đã
biết, không phải một chỗ quên.

Chốt chống xanh giả: `E2E_IDENTITY_BAT_BUOC=1` chỉ đặt trong CI. Có nó thì
global setup **dừng hẳn** khi nhóm Identity không chạy được, thay vì tự bỏ qua
rồi báo xanh. Trên máy lập trình biến này không đặt, vì ở đó thiếu backend là
chuyện thường và một bài đỏ vì chưa chạy Docker sẽ bị học cách phớt lờ.

## Đổi mật khẩu chủ nhà sau khi nó lọt ra ngoài (2026-12-31)

### Vì sao phải đổi

Trong lúc dọn sau đợt chuyển sang Identity, `tests/e2e/.keycloak-ready.json`
bị đọc ra để xem nó còn dùng được không. File đó ghi `ownerPassword` và
`viewerPassword` ở **dạng rõ**, nên cả hai giá trị lọt vào một nơi không xoá
được. Mật khẩu chưa bao giờ vào git, nhưng "chưa vào git" không phải là
"chưa lộ".

Đổi **cả hai**, không chỉ của chủ nhà: chúng nằm cùng một file và lộ cùng một
lúc. Đổi một cái rồi bảo xong là tự lừa mình.

### Đổi bằng cách nào — và vì sao phải xoá tài khoản

Identity **chưa có endpoint đổi mật khẩu** (cũng chưa có quên mật khẩu). Ba
đường khả dĩ:

1. Viết thẳng hash PBKDF2 vào cột `PasswordHash` — phải tự dựng đúng định dạng
   Identity v3. Sai một byte thì tài khoản chết mà không ai biết vì sao.
2. Thêm endpoint đổi mật khẩu — đúng về lâu dài, nhưng là một tính năng mới,
   không phải việc của một lần vá rò rỉ.
3. **Xoá tài khoản rồi đăng ký lại** — đã chọn.

Chọn (3) vì database `xaynha_identity` **không giữ gì ngoài danh tính**: sổ
chi, dự án, hạng mục đều nằm ở `xaynha_web`. Đã kiểm trước khi xoá:
`Account` và `Membership` bên web đều **rỗng**, nên không có liên kết nào đứt.
`user_logins` cũng rỗng — chưa ai nối tài khoản Microsoft.

### Thứ tự xoá và đăng ký lại — chỗ dễ sai nhất

Vai trò chủ nhà do luật **"tài khoản đầu tiên của hệ thống"** cấp
(`GanVaiTroBanDauAsync`, điều kiện `Users.Count() == 1`). Nên phải:

1. Xoá **cả hai** tài khoản (xoá mỗi chủ nhà thì người xem thành "đầu tiên").
2. Đăng ký `chunha@xaynha.local` **trước** → nhận `owner`.
3. Đăng ký `khach@xaynha.local` → không có vai trò nào.
4. Chủ nhà gọi `PUT /identity/nguoi-dung/{id}/vai-tro` cấp `viewer`.
5. Người xem **đăng nhập lại**: token phát trước đó chưa mang vai trò.

Đăng ký ngược thứ tự thì người xem chiếm mất suất chủ nhà, và không có đường
nào sửa trong app — triệu chứng là "đăng nhập xong bị đá về /login".

### Đã kiểm những gì

| Kiểm | Kết quả |
|---|---|
| Mật khẩu **cũ** gọi `/identity/dang-nhap` | **401** — đã chết |
| Mật khẩu mới, token qua gateway `/api/expenses` | 200 |
| Vai trò trong token chủ nhà | `["owner"]` |
| Vai trò người xem sau khi cấp và đăng nhập lại | `["viewer"]` |
| `npx playwright test --project=identity --project=identity-hong` | **18 xanh** |
| Sổ chi sau khi xoá tài khoản | 134 khoản, còn nguyên |

Một lần sai mật khẩu (lúc thử mật khẩu cũ) có ghi vào `AccessFailedCount`; đã
đặt lại về 0 để chủ nhà vào với đủ 5 lượt.

### Mật khẩu mới sinh thế nào

24 ký tự, đủ bốn nhóm (hoa, thường, số, ký tự đặc biệt) — vượt xa chính sách
12 ký tự trong `Program.cs`. Bảng ký tự **bỏ hẳn** `" ' ` $ \ #`: những ký tự
đó làm vỡ cú pháp shell, heredoc, hoặc bị `docker compose` hiểu nhầm là chú
thích giữa dòng. Một mật khẩu đúng chính sách mà làm container không khởi
động nổi thì vẫn là một mật khẩu hỏng.

### Chỗ còn hở: Keycloak vẫn giữ mật khẩu cũ

Container `xaynha-keycloak` vẫn chạy, và tài khoản `chunha` trong đó **vẫn
dùng mật khẩu cũ đã lộ**. Keycloak đã rời khỏi đường chạy của cả web lẫn
backend nên không ai gọi tới nó, và cổng 8080 chỉ mở ra `127.0.0.1` — nhưng
đó vẫn là một dịch vụ đang sống nhận một mật khẩu nằm trong lịch sử trò
chuyện.

**Đã dừng container** (cùng ngày). Dừng chứ không xoá: dữ liệu nằm ở
database `keycloak` trong Postgres — 101 bảng, đã đếm lại sau khi dừng, còn
nguyên.

Dùng `docker compose stop keycloak`, không dùng `down` và tuyệt đối không
`down -v`.

### Vì sao thêm `profiles` chứ không chỉ dừng container

Dừng container là một trạng thái, không phải một quyết định. Lần sau ai gõ
`docker compose up -d` — đúng cái lệnh README bảo gõ — là Keycloak sống lại,
mang theo mật khẩu cũ, và không ai biết.

Nên khối `keycloak` trong `docker-compose.yml` nhận `profiles: ["keycloak"]`.
Từ đó `up -d` bỏ qua nó. Đã kiểm hai chiều: `docker compose config --services`
liệt kê 3 service, thêm `--profile keycloak` thì liệt kê 4; `up -d --dry-run`
chỉ đụng tới Postgres, RabbitMQ, Mailpit.

Không xoá hẳn khối đó khỏi file, vì database vẫn còn nên vẫn có đường quay
lại. Ghi ngay trong chú thích rằng bật lại thì phải đổi mật khẩu `chunha`
trước — chỗ người ta sẽ đọc là file compose, không phải tài liệu này.

### Mailpit từ nay không nhận thư nào

Mailpit vẫn chạy, nhưng mọi thư nó từng hứng đều do Keycloak gửi (xác minh
email, đặt lại mật khẩu), mà Identity chưa có hai luồng đó. Giữ container lại
vì ngày Identity có email thì cần ngay và nó gần như không tốn gì — nhưng đã
sửa chú thích trong `docker-compose.yml`, vì một chú thích nói nó "nhận mọi
thư Keycloak gửi" giờ là sai, và chú thích sai tệ hơn không có chú thích.

## Ba lỗi chủ nhà báo cùng một buổi (2026-12-31)

Ba lỗi khác nhau, nhưng cùng một hình dạng: **tiền vào sổ rồi mà không về
đúng chỗ, và màn hình không nói gì cả.** Cái nguy không phải app báo sai — là
app báo một con số trông hoàn toàn bình thường.

### Lỗi 1 — nhập tạm ứng giai đoạn 10, dashboard không nhúc nhích

Chủ nhà nhập "tạm ứng nhà thầu giai đoạn 10 – 161 tr". Hạng mục đúng (2.10),
nhà thầu đúng. Dashboard vẫn 1,58 tỷ / 87%, vẫn "Đợt tiếp theo: Tạm ứng giai
đoạn 10".

**Nguyên nhân.** Hợp đồng trong app có hai kiểu, và chúng nhận tiền theo hai
luật khác nhau:

| Kiểu | Nhận khoản chi khi |
|---|---|
| Gắn thẳng một hạng mục (`Contract.itemId`) | khoản chi cùng hạng mục |
| Gắn một nhóm (`Contract.groupId`) | **chỉ** khi có `milestoneId`, `variationId`, hoặc dòng phân bổ |

HĐ trọn gói là hợp đồng cấp nhóm. Luật thứ hai cố ý — `amountTowardsContract()`
có chú thích "để không tính trùng" — nhưng **bốn trong năm đường ghi khoản chi
không có ô chọn mốc**: nhập nhanh, form sổ chi, đọc ảnh chuyển khoản, trợ lý.
Chỉ trang hợp đồng mới gắn được.

Nên 161 triệu nằm trong sổ mà **không thuộc về đâu cả**. Bằng chứng nằm ngay
trong ảnh chủ nhà gửi: cùng màn hình, cùng lúc, khoản 55 tr nhập cho HĐ nội
thất lên số ngay (110 tr / 74%) vì hợp đồng đó gắn thẳng hạng mục.

**Vá.** `lib/actions/lien-ket-moc.ts`: khi tạo khoản chi mà không có liên kết
nào, nếu hạng mục ứng với **đúng một** mốc (hoặc đúng một phát sinh) thì tự
gắn. Mốc ↔ hạng mục trong sổ thật là 1–1, nên đây là suy ra, không phải đoán.

Ba chốt, mỗi chốt một bài kiểm:
- Hai mốc trở lên → **để trống**. Ghi vào nhầm đợt tệ hơn chưa gắn.
- Người dùng đã chỉ rõ mốc → **không ghi đè**.
- Mốc của hợp đồng **vỡ** → **không nhận**. Tiền mua gỗ làm lại không phải
  tiền trả cho kẻ đã bỏ trốn; gắn vào đó là làm phình số thất thoát.

Điều kiện lọc viết một lần (`locTheoHangMuc()`) cho cả mã thật lẫn bài kiểm:
bài kiểm chép lại điều kiện là bài kiểm đang kiểm bản chép của chính nó.

### Lỗi 1b — sửa diễn giải là mất liên kết mốc

Tìm thấy trong lúc vá lỗi 1, **chưa ai báo, và nặng hơn**.

`updateExpense` ghi `milestoneId: data.milestoneId ?? null`. Form sửa khoản
chi ở `/expenses` **không có ba ô** `milestoneId`, `variationId`, `planLineId`
nên không gửi chúng. Kết quả: sửa một chữ trong diễn giải của một khoản thanh
toán mốc là liên kết mốc biến mất, lặng lẽ, và tiền rời khỏi hợp đồng.

`lienKetKhiSua()` phân biệt hai thứ mà `?? null` gộp làm một: `undefined` là
"không gửi, giữ nguyên"; `null` là "gửi và nói rõ: bỏ liên kết".

### Lỗi 2 — nhập giá cho khoản đang treo thì app thêm dòng mới

Trong sổ có "Thiên Phát – đợt 8 (đang lấy vật tư lẻ)", chưa có giá. Chủ nhà gõ
"thiên phát đợt 8 đã thanh toán 16.944.818" → app **thêm dòng thứ hai**. Một
dòng treo mãi ở "Chưa có giá", một dòng vừa trả, công nợ với Thiên Phát sai.

REQUIREMENTS mục 5.6 đã nói từ đầu: *"Dòng tạm tính của một nhà cung cấp: khi
nhập số chốt thật, **thay thế** dòng tạm tính, không cộng thêm."* Chưa ai làm.
Khoản "chưa có giá" là anh em sinh đôi của nó.

**Vá.** `lib/parse/khop-khoan-mo.ts` + ô chọn trong bảng xem trước của Nhập
nhanh. Luật cố ý hẹp — gộp nhầm là xoá mất một khoản chi thật:

1. Khoản cũ phải đang **mở**: chưa có giá, hoặc tạm tính.
2. **Cùng** hạng mục.
3. Chữ nghĩa trùng đủ mạnh (ngưỡng 3 điểm; số thứ tự ăn 2 điểm, chữ 1 điểm;
   những từ có ở mọi dòng — "đợt", "đã", "thanh toán" — không tính).

**Luật thứ tư, do bài kiểm tìm ra.** Bài "gõ 'thiên phát đợt 9' thì KHÔNG đụng
vào đợt 8" **đỏ** ngay lần chạy đầu: "thiên"+"phát" được 2 điểm, cộng 1 điểm
tên nhà cung cấp là đủ ngưỡng — app sẽ chốt giá một đợt hàng MỚI vào đợt 8
đang treo. Sổ thật có tám dòng "Thiên Phát – đợt 1..8" chỉ khác nhau mỗi con
số, nên đây không phải tình huống hiếm.

Thêm `soChoiNhau()`: **số thứ tự khác nhau là bằng chứng CHỐNG lại**, không
phải chỉ là thiếu bằng chứng. Hai bên cùng có số mà không chung số nào → loại
thẳng.

Và dù khớp, app vẫn **hỏi**: bảng xem trước hiện "Điền giá cho: …", đổi về
"thêm dòng mới" bằng một cú bấm, nút lưu đổi thành "Lưu N khoản mới + M điền
giá". Cả đợt đi trong **một** `$transaction` — hỏng nửa chừng mà để lại khoản
mới trong khi khoản cũ vẫn treo là tệ hơn hỏng hẳn.

Khi điền giá, **giữ nguyên** diễn giải, hạng mục, nhà cung cấp và mọi liên kết
của khoản cũ — chúng do chủ nhà đặt lúc ghi sổ; dòng vừa gõ vội chỉ mang thêm
con số. Câu vừa gõ được lưu vào nhật ký để không mất.

**Bộ e2e tìm ra một ca thứ hai, trên dữ liệu seed.** Kịch bản 1 dán 9 dòng vào
Nhập nhanh, trong đó có "sơn chống thấm 13.740.000 chưa trả". Sổ seed đã có
"Sơn chống thấm (3) + lô + các đợt lấy lẻ sau – **TẠM TÍNH**" 13.005.000 đ —
đúng ca mục 5.6 mô tả, nằm sẵn trong bộ kiểm từ lâu mà chưa ai nhận ra. App cũ
thêm dòng thứ hai và cộng nguyên 13.740.000 vào công nợ.

Kịch bản 1 nay khẳng định điều đó bằng con số: công nợ chỉ được nhúc nhích
đúng phần **chênh** 735.000 đ. Thêm dòng mới thay vì điền giá là bài đỏ.

Việc đó làm lộ ra hai chỗ mục trong chính bộ kiểm, cả hai đều có từ trước:

- **Kịch bản 3 sống nhờ thứ kịch bản 1 bỏ lại.** Nó cần một dòng tạm tính của
  nhà sơn, mà dòng ấy chỉ tồn tại vì kịch bản 1 không đụng tới. Cả bộ dùng
  chung một database và chạy tuần tự, nên một kịch bản đổi hành vi là kịch bản
  sau mất chỗ dựa. Nay kịch bản 3 tự dựng lại dòng tạm tính nó cần.
- **`getByText("Tạm tính")` bắt nhầm.** Playwright so chuỗi không phân biệt hoa
  thường, nên nó khớp cả nhãn của app lẫn mấy chữ "TẠM TÍNH" trong diễn giải
  chủ nhà tự gõ. Phép kiểm "không còn dòng tạm tính nào" thật ra đang hỏi
  "diễn giải có chứa chữ đó không" — xanh hay đỏ vì lý do chẳng liên quan.
  Thêm `exact: true` để nó hỏi đúng cái nó định hỏi.

### Lỗi 3 — ô chọn hạng mục dừng ở 7.5, không có 7.7

`ItemPicker` cắt danh sách bằng `items.slice(0, 60)` khi chưa gõ gì. Sổ thật
có **76 hạng mục**. Mục thứ 60 là 7.5 "Điều hòa" — đúng chỗ chủ nhà thấy danh
sách dừng lại. 16 mục sau đó không có cách nào chọn được, trong đó có **7.7
"Gỗ tự nhiên làm lại"**, chính cái mục sinh ra để hứng tiền làm lại sau khi
thầu gỗ bỏ trốn.

Chủ nhà đã nhập 5 khoản thợ gỗ (14.873.000 đ) vào nhầm 7.2 rồi mắc kẹt. Vì HĐ
gỗ tự nhiên gắn thẳng 7.2, tiền làm lại cộng vào hợp đồng vỡ: **thất thoát
hiện 85.873.000 thay vì 71.000.000**.

**Vá.** Cái sai không phải là *có* trần — danh sách vài nghìn dòng thì trình
duyệt đứng. Cái sai là **cắt im lặng**: màn hình trông y hệt một danh sách đầy
đủ. Nên `locHangMuc()` trả về luôn số mục bị cắt, trần nâng lên 200, và ô chọn
nói ra: "Còn N mục nữa — gõ để tìm."

Bài kiểm dựng đúng 76 hạng mục của sổ thật và hỏi thẳng: chưa gõ gì có thấy
7.7 không. Hạ trần về 60 là bài đó đỏ.

### Sửa dữ liệu thật (có ghi nhật ký, xem được trong app)

| Việc | Trước | Sau |
|---|---|---|
| Gắn "tạm ứng giai đoạn 10" vào mốc của nó | không thuộc hợp đồng nào | mốc đủ 161 tr |
| Điền giá vào "Thiên Phát – đợt 8", **ẩn** dòng trùng | 2 dòng | 1 dòng, 16.944.818 đ |
| Chuyển 5 khoản thợ gỗ 7.2 → 7.7 | thất thoát 85.873.000 | **71.000.000** |

Dòng trùng **ẩn đi** (`deletedAt`), không xoá hẳn — còn đường quay lại.

| Số trên dashboard | Trước | Sau |
|---|---|---|
| HĐ trọn gói | 1,58 tỷ · 87% · đợt tiếp theo: giai đoạn 10 | **1,74 tỷ · 96% · Bàn giao nhà** |
| Thất thoát HĐ gỗ | 85.873.000 | **71.000.000** |
