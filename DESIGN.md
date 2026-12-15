# SỔ CÔNG TRÌNH — hệ thiết kế

> Bản đặc tả bắt buộc cho mọi trang của app này. Tầng token
> (`app/globals.css`) và tầng primitive (`components/ui/*`) đã **đóng
> băng**: dùng, đừng sửa. Cần một primitive mới thì báo, đừng tự thêm
> style riêng cho một trang.

---

## 1. Tinh thần

**Đây là sổ sách tiền nong của một ngôi nhà đang xây, không phải một sản
phẩm phần mềm đi chào hàng.**

Hình mẫu là tờ dự toán của kỹ sư định giá đặt trên mặt bàn công trường:
nét mảnh, cột thẳng, lề rộng, không một vệt mực nào thừa. Trang là **mặt
bàn** (`--bg`, xám xi măng), mỗi khối là một **tờ giấy** (`--surface`,
trắng) có viền 1px. Thứ bậc dựng bằng **nét kẻ, khoảng trắng và kích
cỡ** — không bao giờ bằng bóng đổ, gradient hay viền phát sáng.

Ba câu luật, theo thứ tự ưu tiên:

1. **Con số đúng là trên hết.** Giao diện tồn tại để người ta đọc đúng
   số. Mọi thứ khác nhường đường cho việc đó.
2. **Màu chỉ xuất hiện khi nó mang một nghĩa đã quy ước.** Không có màu
   trang trí. Mục 4 liệt kê hết các nghĩa; không có nghĩa thứ năm.
3. **Mỗi tín hiệu phải đọc được khi không có màu.** Người mù màu, màn
   hình dưới nắng và bản in đen trắng đều phải hiểu đúng. Màu luôn đi
   kèm chữ, hình hoặc kiểu nét.

Hai hoàn cảnh dùng, hai cách xếp cùng một thứ:

| | Ngoài công trường | Buổi tối ở nhà |
|---|---|---|
| Thiết bị | điện thoại, một tay, nắng chói | máy tính |
| Cần | chữ to, vùng bấm lớn, ít bước | mật độ cao, số thẳng cột |
| Hệ này trả lời | nút ≥ 44px, chữ ô nhập 16px, số KPI 28px | nút 36px, chữ 14px, bảng nét mảnh |

---

## 2. Bảng màu

Mọi giá trị dưới đây đã **đo tỉ số tương phản WCAG**, không ước lượng
bằng mắt. Mục 7 của `REQUIREMENTS.md` bắt buộc **AA 4,5:1 cho mọi chữ, ở
cả hai chế độ**, và có 16 bài e2e quét 8 trang × 2 chế độ.

> **Đổi một giá trị thì phải tính lại và sửa con số trong comment của
> `globals.css`.** Bài học đã trả giá: mục 8 REQUIREMENTS ghi
> `--muted: #7A766F`, màu ấy chỉ đạt 4,32:1 — trượt AA, và không ai
> nhận ra cho tới khi bài kiểm thử đỏ.

### Sáng

| Token | Giá trị | Dùng cho |
|---|---|---|
| `--bg` | `#F2F2EF` | nền trang (mặt bàn) |
| `--surface` | `#FFFFFF` | nền thẻ (tờ giấy) |
| `--surface-2` | `#E9E9E4` | dải tiêu đề bảng, ô lõm — **nền khó nhất** |
| `--border` | `#D7D7D1` | nét kẻ 1px thường |
| `--rule` | `#B2B2AA` | nét kẻ đậm: dòng tổng, chân bảng |
| `--ink` | `#17181A` | chữ chính, số lớn |
| `--ink-2` | `#3A3D41` | chữ phụ còn cần đậm |
| `--muted` | `#5E6266` | nhãn, chú thích |
| `--accent` | `#1C4F58` | **một màu nhấn duy nhất** — xanh mực bản vẽ |
| `--accent-ink` | `#FFFFFF` | chữ trên nền nhấn |
| `--accent-soft` | `#DCE8EA` | nền chip, series "dự kiến" |
| `--danger` | `#9E2420` | vượt ngân sách, thất thoát |
| `--danger-soft` | `#F6E2DF` | nền chip nguy hiểm |
| `--warning` | `#8A5208` | chưa trả, chưa có giá, công nợ |
| `--warning-soft` | `#F5E7D2` | nền chip cảnh báo |

**Tương phản (sáng)** — ba cột là ba nền mà chữ có thể nằm lên:

| Chữ | trên `--surface` | trên `--bg` | trên `--surface-2` |
|---|---|---|---|
| `--ink` | 17,77 | 15,84 | 14,59 |
| `--ink-2` | 10,92 | 9,73 | 8,96 |
| `--muted` | 6,15 | 5,48 | **5,05** |
| `--accent` | 9,10 | 8,11 | 7,47 |
| `--danger` | 7,70 | 6,87 | 6,32 |
| `--warning` | 6,38 | 5,69 | 5,24 |

| Cặp chữ/nền riêng | Tỉ số |
|---|---|
| `--accent-ink` trên `--accent` | 9,10 |
| `--accent` trên `--accent-soft` | 7,27 |
| `--muted` trên `--accent-soft` | 4,91 |
| `--danger` trên `--danger-soft` | 6,18 |
| `--muted` trên `--danger-soft` | 4,94 |
| `--warning` trên `--warning-soft` | 5,24 |
| `--muted` trên `--warning-soft` | 5,05 |
| `#FFFFFF` trên `--danger` | 7,70 |

### Tối

| Token | Giá trị |
|---|---|
| `--bg` | `#101214` |
| `--surface` | `#171A1C` |
| `--surface-2` | `#1F2326` (**nền khó nhất**) |
| `--border` | `#2E3337` |
| `--rule` | `#474E53` |
| `--ink` | `#ECEEF0` |
| `--ink-2` | `#C3C8CC` |
| `--muted` | `#9BA2A8` |
| `--accent` | `#86C5D0` |
| `--accent-ink` | `#0A2126` |
| `--accent-soft` | `#1D3940` |
| `--danger` | `#F09890` |
| `--danger-soft` | `#3A1F1C` |
| `--warning` | `#E2AF66` |
| `--warning-soft` | `#352814` |

**Tương phản (tối)**

| Chữ | trên `--surface` | trên `--bg` | trên `--surface-2` |
|---|---|---|---|
| `--ink` | 15,03 | 16,14 | 13,61 |
| `--ink-2` | 10,37 | 11,13 | 9,39 |
| `--muted` | 6,77 | 7,27 | **6,13** |
| `--accent` | 9,09 | 9,75 | 8,22 |
| `--danger` | 7,99 | 8,58 | 7,24 |
| `--warning` | 8,79 | 9,44 | 7,96 |

| Cặp chữ/nền riêng | Tỉ số |
|---|---|
| `--accent-ink` trên `--accent` | 8,67 |
| `--accent` trên `--accent-soft` | 6,38 |
| `--muted` trên `--accent-soft` | **4,75** |
| `--danger` trên `--danger-soft` | 6,89 |
| `--warning` trên `--warning-soft` | 7,21 |

### Bản in

`@media print` nạp đè một bộ token đen trắng: nền trắng, chữ đen, nét kẻ
xám đậm — kể cả khi màn hình đang ở chế độ tối. Không phải lo gì thêm,
nhưng **đừng ghi màu cứng vào style của trang in**, cứ dùng token.

---

## 3. Chữ, lưới, nét

### Hai font, hai việc

| | Font | Dùng cho |
|---|---|---|
| Chữ | **Be Vietnam Pro** (400/500/600/700) | mọi chữ tiếng Việt |
| Số | **IBM Plex Mono** (400/500/600) | mọi con số tiền, ngày, mã, tỷ lệ |

**Vì sao phải có font số riêng.** Be Vietnam Pro **không có bộ chữ số đều
bề ngang** — nó thiếu feature OpenType `tnum`, nên
`font-variant-numeric: tabular-nums` không làm được gì. Đo thật ở cỡ 40px:
`1111111111` rộng 154px còn `0000000000` rộng 270px. Nghĩa là mọi cột tiền
của bản cũ **lệch hàng thật sự**, không phải chuyện thẩm mỹ. Plex Mono đều
bề ngang theo bản chất (đo lại: cả hai chuỗi đúng 232,02px), và bộ
Vietnamese của nó có đủ U+1EA0–1EF9 lẫn ký hiệu ₫ (U+20AB) nên `2,24 tỷ ₫`
không bị rơi font giữa chừng. Đã soi bằng mắt ở cỡ 88px: `tỷ ₫ ể ỡ ựu ữ ặ`
dựng dấu đúng, không chồng, không lệch, không mất.

**Luật dùng:** class `.num` bật font số. Nó chỉ được bọc **chữ số và ký
hiệu**, không bọc câu tiếng Việt — font số dành cho chữ số.

`.num` **không** tự lan ra cả `<table>`: primitive `Td` gắn `.num` cho
đúng ô bạn đánh dấu `num`, còn lại là `.txt` (font chữ). Nhãn cột
(`Th`) luôn là font chữ, kể cả cột tiền — nó là một nhãn, không phải một
con số. Quét cả bảng bằng CSS là cách nhanh nhất để mọi diễn giải tiếng
Việt trong bảng biến thành font số.

### Thang chữ

| Tên | Cỡ | Dùng cho |
|---|---|---|
| `text-micro` | 11px | nhãn kỹ thuật (`.label-tech`), nhãn tab |
| `text-xs` | 12px | chú thích, chip, số đầy đủ dưới KPI |
| `text-sm` | 14px | chữ thân, ô bảng, tiêu đề thẻ |
| `text-base` | 16px | chữ ô nhập trên điện thoại |
| `text-lg` | 20px | hiếm dùng |
| `text-xl` | 24px | tiêu đề trang (`h1`) |
| — | 28px → 34px | số KPI (`Figure`, tự nhảy cỡ từ `sm`) |

Tiêu đề: đậm 600, `letter-spacing: -0.015em`, **không viết HOA toàn bộ**.

`.label-tech` là ngoại lệ HOA duy nhất: 11px / 600 / giãn chữ 0,07em,
màu `--muted`. Dùng cho **nhãn cột bảng và nhãn thẻ KPI** — đọc như tiêu
đề cột của một bảng dự toán. Không bao giờ cho một câu dài.

### Lưới

`--spacing: 0.25rem`, tức **mỗi đơn vị trong class Tailwind là 4px**:
`p-4` = 16px, `h-11` = 44px, `gap-4` = 16px.

> ⚠️ **Đây là thay đổi phá vỡ so với bản cũ.** Trước đây `--spacing` là
> `0.5rem`, nghĩa là `h-10` ra **80px** và `p-5` ra **40px** — mọi nút và
> ô nhập đều cao gấp đôi ý định, và tài liệu Tailwind nói dối. Khi bạn
> làm lại một trang cũ, **đọc lại mọi class khoảng cách của nó**: con số
> giờ nhân 4, không phải nhân 8. Mốc dễ nhớ: `h-11` = 44px = vùng chạm
> tối thiểu.

Khoảng cách chuẩn: trong thẻ 16px (`px-4 py-4`), từ `md` lên 20px
(`md:px-5`); giữa các thẻ 12px trên điện thoại (`gap-3`), 16px từ `sm`
(`sm:gap-4`); giữa các mảng của trang 16–20px (`mt-4 sm:mt-5`).

### Bán kính

| Token | Giá trị | Dùng cho |
|---|---|---|
| `--radius-card` | 4px | thẻ, tờ giấy |
| `--radius-field` | 4px | nút, ô nhập, icon button |
| `--radius-chip` | 3px | chip trạng thái |

Chỉ hai thứ được bo tròn hẳn: nút "+" nổi và tay nắm của bottom sheet.
**Không `rounded-2xl` ở đâu cả.**

### Nét kẻ

Nét kẻ làm việc của bóng đổ. Ba mức:

- `border-border` (1px) — phân tách dòng trong bảng, viền thẻ, đường
  dưới tiêu đề thẻ.
- `border-rule` (1px, đậm hơn) — gạch chân hàng tiêu đề cột; viền thẻ
  khi rê chuột.
- `.rule-total` (2px `--rule` ở **mép trên**) — dòng tổng, theo lối kế
  toán. Dòng tổng **không tô nền**.

**Bảng thì kẻ nét, không bọc thẻ.** Bọc mỗi dòng vào một khung thì mắt
phải nhảy qua từng khung và mất khả năng quét dọc cột tiền — mà quét dọc
cột tiền chính là việc người ta mở bảng ra để làm.

---

## 4. Quy ước màu mang nghĩa

Bốn trạng thái, bốn cách thể hiện. **Không có trạng thái thứ năm, và
không màu nào được dùng ngoài bảng này.** Người dùng phải học xong bảng
này trong một phút và không bao giờ đoán sai.

| Trạng thái | Màu | Dấu hiệu KHÔNG phải màu | Class / API |
|---|---|---|---|
| **Đã chốt** | `--ink` | (không gì) | `<Money state="settled">` · `.num-settled` |
| **Chưa trả** · chưa có giá · công nợ | `--warning` | luôn kèm chữ **"Chưa trả"** / **"Chưa có giá"** ở ngay cạnh | `<Money state="unpaid">` · `.num-unpaid` · `<Badge tone="warning">` |
| **Vượt ngân sách** · thất thoát · hợp đồng vỡ | `--danger` | luôn kèm chữ **"Vượt"** hoặc dấu **−** | `<Money state="over">` · `.num-over` · `<Badge tone="danger">` |
| **Tạm tính** | `--muted` | **in nghiêng + gạch chân đứt nét + tiền tố ≈** | `<Money state="estimate">` · `.num-est` · `<Badge tone="estimate">` |

`--accent` nằm ngoài bốn trạng thái trên. Nó chỉ được dùng cho đúng năm
việc: nút chính, mục điều hướng đang mở, chuỗi dữ liệu "đã chi", thanh
tiến độ, viền tiêu điểm. Không bao giờ để trang trí.

Mức cảnh báo cũng phân biệt bằng **hình** trước, màu sau:

| Mức | Icon | Màu |
|---|---|---|
| Nghiêm trọng | `alert` (tam giác) | `--danger` |
| Cần để ý | `warn` (tròn, chấm than) | `--warning` |
| Thông tin | `info` (tròn, chữ i) | `--muted` |

---

## 5. Tiền và cách căn cột

### Định dạng (đã có sẵn trong `lib/format.ts`, đừng viết lại)

| Hàm | Ra | Dùng khi |
|---|---|---|
| `formatVnd` | `2.243.690.810 ₫` | **mặc định** — mọi bảng, mọi dòng sổ |
| `formatShort` | `2,24 tỷ` · `256,3 tr` · `950 k` | thẻ KPI, nhãn biểu đồ, chip |
| `formatPct` | `89,75%` | tỷ lệ |
| `formatDate` | `15/12/2026` | ngày |
| `formatGap` | `Vượt 529 tr` / `Dư 256,3 tr` | chênh lệch, **đã kèm chữ** |

Âm dùng dấu trừ thật `−` (U+2212), không phải gạch nối.

**Số rút gọn không soát sổ được.** Chỉ dùng `formatShort` ở chỗ liếc một
cái là xong; chỗ nào người ta cộng tay lại để đối chiếu thì phải là
`formatVnd`. `<Money short>` tự để số đầy đủ vào `title` và vào phần cho
trình đọc màn hình, nên không mất thông tin.

### Luật căn cột

1. Cột tiền **luôn căn phải**, luôn `.num`. Hàng đơn vị của mọi dòng
   phải thẳng một mép. Lệch là **lỗi**, không phải chuyện thẩm mỹ.
2. Nhãn cột tiền (`<Th num>`) cũng căn phải, khớp với ô.
3. Cột số nhưng không phải tiền (ngày, mã) thì `<Th num alignLeft>` +
   `<Td num alignLeft>` — vẫn font số để thẳng cột, nhưng căn trái.
4. **Đừng trộn `text-left` vào `className` của `Td`.** Thứ tự thắng thua
   của Tailwind là thứ tự trong file CSS sinh ra, không phải thứ tự chữ
   trong thuộc tính `class`. Dùng `alignLeft`.
5. Ở màn hẹp, cột tiền **không bao giờ bị ẩn và không bao giờ đổi mép**.

---

## 6. Ba điểm ngắt

### A. `< 640px` — điện thoại (thiết kế từ đây ra, không phải thu nhỏ desktop)

- Vỏ: thanh trên 52px (`TopBar`) + thanh tab dưới 56px (`TabBar`). Không
  có sidebar.
- Lưới: **1 cột**. Khoảng cách thẻ 12px.
- Thẻ KPI xếp **ngang**: nhãn trái, số phải. Nhiều thẻ xếp dọc thì các
  con số thẳng một mép phải — liếc một cái quét được cả cột.
- Bảng: cột phụ gập xuống dòng `meta` dưới ô chính (`<Td hideBelow="sm">`
  + `meta={...}`). **Không cuộn ngang. Không biến dòng thành thẻ rời.**
- Hộp thoại → **bottom sheet** (`Drawer` tự làm), ôm vừa nội dung, tối
  đa 88vh, có tay nắm.
- Chữ ô nhập **16px** (iOS tự phóng to cả trang nếu nhỏ hơn).
- Vùng chạm **≥ 44×44**. Nút và ô nhập `h-11`. Liên kết đứng một mình
  phải có `min-h-11`; liên kết nằm trong câu thì không cần.
- Tôn trọng safe area: `env(safe-area-inset-top)` ở thanh trên,
  `env(safe-area-inset-bottom)` ở thanh tab.
- **Không được cuộn ngang ở 320px.** Kiểm bằng
  `document.documentElement.scrollWidth === clientWidth`.

### B. `640px – 1279px` — máy bảng, cửa sổ hẹp

- Lưới KPI **2 cột**; thẻ KPI chuyển sang xếp **dọc** (nhãn trên, số dưới).
- Từ `768px` (`md`) vỏ đổi hẳn: **sidebar hiện ra**, thanh trên và thanh
  tab biến mất. Nút và ô nhập rút về 36–40px, chữ về 14px.
- Bảng hiện lại cột phụ (`sm:` trở lên).

### C. `≥ 1280px` (`xl`) — máy tính để bàn

- Lưới KPI **4 cột**; các mảng nội dung chia 2–3 cột.
- Bề ngang tối đa của nội dung 1280px, lề 32px.
- Sidebar thu gọn được xuống 64px, nhớ lựa chọn trong `localStorage`.

> **Bẫy đã dính:** ô lưới mặc định có `min-width: auto`, nên chỉ cần một
> biểu đồ Recharts bên trong là cả cột phình ra và trang cuộn ngang trên
> điện thoại. `Card` đã có sẵn `min-w-0`; nếu bạn đặt thứ gì khác làm con
> trực tiếp của grid/flex, nhớ `min-w-0`.

---

## 7. Primitive có sẵn

Trong `components/ui/`. **Đã đóng băng — dùng, đừng sửa.**

| Primitive | Khi nào dùng |
|---|---|
| `Card` | mọi khối nội dung. Đã có `min-w-0`, không bóng đổ. |
| `CardHeader` | tiêu đề khối + chú thích + một hành động bên phải |
| `CardBody` | ruột khối có đệm chuẩn |
| `CardFoot` | chân khối: "xem tất cả", tổng phụ |
| `SectionTitle` | chia mảng **trong** một trang (nhãn nhỏ + nét kẻ kéo dài) |
| `Button` | `primary` (nút chính, 1 cái mỗi màn) · `secondary` (mặc định) · `ghost` (hành động phụ) · `danger` (viền đỏ, hành động phá huỷ). Cỡ `md` cho điện thoại, `sm` **chỉ** cho thanh công cụ màn rộng, `icon` cho nút biểu tượng. |
| `Badge` | chip trạng thái. Tone theo mục 4, không chọn cho đẹp. |
| `Input` / `Textarea` / `Select` | ô nhập. `<Input numeric>` cho ô tiền (font số, căn phải). |
| `Label` / `Hint` / `FieldError` | nhãn, câu giải thích, báo lỗi (kèm `role="alert"`) |
| `Drawer` | hộp giải thích / hộp thoại phụ. Tự thành bottom sheet dưới `sm`. |
| `BreakdownRow` | một dòng trong hộp giải thích. `strong` cho dòng tổng. |
| `Segmented` | chọn một trong vài chế độ (mức giá, bộ lọc). Mặc định trải hết bề ngang; `inline` để co vừa nội dung từ `sm`. |
| `Empty` | trạng thái rỗng: một câu nói rõ thiếu gì + một việc để làm |
| `Skeleton` | khung xương khi chờ |
| `Money` | **mọi con số tiền.** `state` theo mục 4, `short` cho KPI/biểu đồ. |
| `Figure` | con số lớn của thẻ KPI (rút gọn to + đầy đủ nhỏ bên dưới) |
| `Table` / `THead` / `Th` / `TBody` / `Tr` / `Td` / `TFoot` | **mọi bảng dữ liệu.** `Table` bắt buộc có `caption`. `Tr total` cho dòng tổng. `Td hideBelow` + `meta` cho màn hẹp. |
| `Icon` | **mọi biểu tượng.** Xem danh sách tên trong `components/ui/icon.tsx`. |

### Icon

Tuyệt đối **không dùng emoji hay ký tự trong font** (`◉` `⏻` `☰` `⬡`
`✕` `»`) làm biểu tượng. Chúng lệ thuộc font từng máy, nét mỏng dày lổn
nhổn, và chẳng ký tự nào nói được "công nợ" hay "hợp đồng".

Thiếu icon thì **thêm vào `icon.tsx`**, đừng vẽ tại chỗ: hộp 24×24, chỉ
`stroke`, không `fill`, nét không mảnh hơn 1,6px (dưới nắng sẽ biến mất).

---

## 8. Không làm gì

Danh sách này là tuyệt đối. Vi phạm một dòng là trang của bạn lạc khỏi
phần còn lại của app.

- ❌ Gradient — tím→hồng, xanh→tím, hay **bất kỳ gradient trang trí nào**
- ❌ Kính mờ / `backdrop-blur`, bóng đổ nhiều lớp, viền phát sáng
- ❌ `shadow-lg` / `shadow-xl` (hệ này **không có bóng đổ**, chấm hết)
- ❌ `rounded-2xl` — bán kính chỉ có 3px / 4px
- ❌ Font Inter / Geist, hoặc đổi font mà không soi dấu tiếng Việt bằng
  mắt ở cỡ lớn với `ể ỡ ựu ữ ặ tỷ ₫`
- ❌ Emoji thay cho biểu tượng
- ❌ Mỗi thẻ một icon trong vòng tròn nền nhạt, xếp thành lưới 3 cột
- ❌ Khối "hero" to với khẩu hiệu căn giữa — đây là công cụ nội bộ
- ❌ Hiệu ứng nảy, trượt, **đếm số**, chuyển màu không phục vụ việc gì.
  (Số KPI đã bỏ hiệu ứng đếm lên: nó làm con số hiển thị **sai** trong
  non một giây, mà "đúng số là ưu tiên số 1".)
- ❌ Màu dùng để trang trí
- ❌ Sửa chữ tiếng Việt trong giao diện khi việc của bạn là hình thức
- ❌ Sửa `components/ui/*` hay `app/globals.css`
- ❌ Sửa bất cứ file nào trong `tests/`

### Móc kiểm thử phải giữ nguyên

42 bài e2e bám vào những thứ này. Đổi là gãy:

- Thuộc tính: `data-kpi="..."`, `data-value="..."`, `data-plan-total="..."`
- Tên truy cập được của nút: `Thêm khoản chi`, `Đăng xuất`, `Xem trước`,
  `Bỏ qua`, `Lưu N khoản`
- Tên hộp thoại: `Nhập nhanh khoản chi`
- Class `no-print`, và toàn bộ phần in một trang của `/reports/print`
  (phải ra đúng một tờ A4)
- `.sr-only-table` — mỗi biểu đồ phải kèm một bảng số có `<caption>`

### Đã biết, chưa làm (để lại cho đợt sau)

- **Biểu đồ trên điện thoại chưa ổn.** `components/charts/*` nằm ngoài
  đợt này. Ở 375px, biểu đồ thác nước nhét 5 nhóm vào ~310px nên nhãn
  trục X chồng lên nhau, và `GroupBars` dành 168px cố định cho trục Y.
  Hướng đúng: dưới `sm` thì đổi hẳn dạng (cột nằm ngang xếp dọc trang,
  hoặc thay bằng `Table`) chứ không bóp nhỏ bản desktop.
- **12 trang còn lại chưa chuyển sang hệ này.** Chúng vẫn chạy, nhưng
  đang dùng khoảng cách tính theo lưới 8px cũ và bảng `<table>` thô.
  Trang `/expenses` còn cuộn ngang ở 375px.
- Nhiều dòng sổ chi lẻ trong dữ liệu **không có ngày**, nên cột "Ngày"
  hiện ra một cột toàn dấu `—`. Đó là chuyện của dữ liệu, không phải
  của giao diện — đừng "sửa" bằng cách giấu cột đi.

---

Một thành phần chỉ được có **đúng một** bản trong cây tiếp cận ở mỗi khổ
màn. Thanh bên (`md:flex`) và thanh trên (`md:hidden`) cùng có nút "Đăng
xuất", nhưng không bao giờ cùng hiện — `display:none` loại phần tử khỏi
cây tiếp cận nên Playwright chỉ thấy một. Nếu bạn nhân đôi một thứ có
`data-kpi`, bài kiểm thử sẽ đỏ vì "strict mode violation".
