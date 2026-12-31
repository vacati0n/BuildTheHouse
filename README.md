# Quản lý chi phí xây nhà

[![Kiểm thử](https://github.com/vacati0n/BuildTheHouse/actions/workflows/kiem-thu.yml/badge.svg)](https://github.com/vacati0n/BuildTheHouse/actions/workflows/kiem-thu.yml)

Ứng dụng web thay cho file Excel 4 tab, dùng để theo dõi chi phí xây nhà 3 tầng
(ngân sách 2,5 tỷ). Nhập liệu trên điện thoại, xem tổng quan trên máy tính.

## Yêu cầu

- Node.js 22 trở lên (script chuyển dữ liệu dùng `node:sqlite`)
- npm 10 trở lên
- **Docker** — đang chạy

### Docker là bắt buộc, kể từ đợt chuyển sang Postgres

Đây là thay đổi lớn nhất với người mới vào dự án, nên nói thẳng ở đây.

Trước đây database là SQLite: một file `prisma/dev.db`. File thì luôn có đó —
clone về, `npm install`, `npm run dev`, xong. Không có gì phải bật.

Bây giờ database là Postgres, chạy trong container `xaynha-postgres`
(`backend/infra/docker-compose.yml`, cổng 5433). Docker tắt thì **không chạy
được gì cả**: không `npm run dev`, không `npm test`, không `npm run e2e`. Lỗi
hiện ra là `Can't reach database server at 127.0.0.1:5433`.

Bật lại:

```bash
cd backend/infra && docker compose up -d
```

Container đó cũng là nơi các database của backend .NET sống. **Đừng bao giờ
chạy `docker compose down -v` ở đó** — cờ `-v` xoá volume, và volume đó giữ
toàn bộ tài khoản đăng nhập (database `xaynha_identity`). `docker compose down`
(không `-v`) thì không sao.

Lệnh trên bật ba container: Postgres, RabbitMQ, Mailpit. **Keycloak không nằm
trong đó nữa** — nó đã rời đường đăng nhập, và trong `docker-compose.yml` nó
mang `profiles: ["keycloak"]` nên `up -d` bỏ qua. Database `keycloak` vẫn còn
nguyên trong Postgres. Muốn bật lại:

```bash
cd backend/infra && docker compose --profile keycloak up -d keycloak
```

Trước khi bật lại thì đổi mật khẩu tài khoản `chunha` bên trong nó: Keycloak
vẫn giữ mật khẩu cũ đã lộ (xem `DECISIONS.md`).

## Chạy lần đầu

```bash
cd backend/infra && docker compose up -d     # bật Postgres
cd ../..
npm install
cp .env.example .env     # rồi điền DATABASE_URL, OWNER_PASSWORD, AUTH_SECRET
npm run db:push          # tạo bảng (tự tạo luôn database nếu chưa có)
npm run db:seed          # nạp dữ liệu thật từ seed-data.json
npm run dev
```

Tài khoản và mật khẩu Postgres nằm trong `backend/infra/.env`
(`POSTGRES_USER`, `POSTGRES_PASSWORD`) — sinh ngẫu nhiên mỗi máy, không commit.
Chép vào `DATABASE_URL` theo mẫu trong `.env.example`.

Mở http://localhost:3000 và đăng nhập bằng mật khẩu đặt ở `OWNER_PASSWORD`.

### Đang có `prisma/dev.db` của đợt SQLite?

```bash
npm run db:push          # dựng bảng bên Postgres
npm run db:chuyen        # chuyển dữ liệu từ prisma/dev.db sang
```

Script đếm từng bảng trước và sau, so từng dòng, đối chiếu tổng tiền, rồi tự
chạy `npm run db:check-refs`. Lệch một dòng là nó dừng và không để lại gì dở
dang. Chạy lại lần nữa thì nó từ chối (để khỏi nhập đôi) trừ khi thêm
`-- --lam-lai`. Xem `scripts/sqlite-sang-postgres.ts`.

## Biến môi trường

| Biến | Ý nghĩa |
| --- | --- |
| `DATABASE_URL` | Chuỗi kết nối Postgres, vd. `postgresql://…@127.0.0.1:5433/xaynha_web?schema=public` |
| `TEST_DATABASE_URL` | Database riêng cho kiểm thử. Để trống thì tự suy ra `<tên database>_test` |
| `OWNER_PASSWORD` | Mật khẩu cứu hộ của chủ nhà (quyền sửa). Giữ cả khi đã cắm Identity — xem [Đăng nhập](#đăng-nhập) |
| `AUTH_SECRET` | Chuỗi ngẫu nhiên để ký cookie phiên đăng nhập |
| `APP_URL` | Địa chỉ app, để dựng redirect_uri. Mặc định `http://localhost:3000` |
| `IDENTITY_URL` | XayNha.Identity.Api, vd. `http://localhost:8003`. **Điền vào là trang đăng nhập mọc thêm ô email**; để trống thì chỉ còn `OWNER_PASSWORD` |
| `BACKEND_URL` | Gateway của backend .NET. Để trống thì menu không có mục "Backend .NET" |

`.env` **không** được commit. Sinh `AUTH_SECRET` mới bằng:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## Các lệnh

| Lệnh | Việc |
| --- | --- |
| `npm run dev` | Chạy máy chủ phát triển |
| `npm run build` / `npm start` | Build và chạy bản production |
| `npm run typecheck` | Kiểm tra TypeScript |
| `npm test` | Chạy unit test (Vitest) |
| `npm run e2e` | Chạy kiểm thử đầu-cuối (Playwright): 7 kịch bản mục 9, tiếp cận AA, trạng thái rỗng, luồng Identity, cửa sau khi Identity chết |
| `npm run perf` | Đo tốc độ với 5.000 khoản chi (ngưỡng 1 giây) |
| `npm run db:push` | Đồng bộ schema Prisma vào Postgres |
| `npm run db:chuyen` | Chuyển dữ liệu từ file SQLite cũ sang Postgres |
| `npm run db:check-refs` | Soát ranh giới dự án: ràng buộc có đủ, có dòng nào trỏ sai |
| `npm run db:seed` | Nạp dữ liệu từ `seed-data.json` |
| `npm run db:reset` | Xoá sạch rồi nạp lại dữ liệu |
| `npm run backup` | Xuất toàn bộ dữ liệu ra file JSON trong `backups/` (giữ 30 bản gần nhất) |

## Cấu trúc

```
app/                 Giao diện (Next.js App Router)
  (main)/            Các trang cần đăng nhập
  login/  share/     Đăng nhập và link chia sẻ chỉ xem
components/          Component giao diện
lib/
  finance/           Toàn bộ công thức tính tiền (TypeScript thuần, không dính UI)
  parse/             Bộ đọc "Nhập nhanh" và các định dạng tiền tiếng Việt
  actions/           Server Action: mọi thao tác ghi dữ liệu
lib/chat/            Trợ lý ghi chi: parser trước, Claude sau
lib/receipt/         Đọc ảnh biên lai chuyển khoản (không dính UI)
lib/excel/           Xuất và đọc file Excel 4 tab
prisma/              Schema và script nạp dữ liệu
public/              Manifest PWA, icon, service worker, trang offline
scripts/             Script dòng lệnh (sao lưu, soát ranh giới, chuyển dữ liệu)
tests/pg-schema.ts   Mỗi bộ test một schema Postgres riêng
tests/unit/          Unit test cho lib/finance và lib/parse
```

Nguyên tắc: **mọi con số hiển thị đều đi ra từ `lib/finance/`**. Màn hình không
tự cộng trừ. Muốn đổi cách tính thì sửa ở `lib/finance/` và sửa test tương ứng.

## Kiểm thử

```
npm test        # 381 unit test — quy tắc tính tiền, PKCE, làm mới token
npm run e2e     # 53 kiểm thử đầu-cuối trên trình duyệt thật
npm run perf    # đo tốc độ với 5.000 khoản chi
```

`npm test` và `npm run e2e` **không bao giờ** chạy trong database của
`npm run dev`. Chúng dùng `TEST_DATABASE_URL` (mặc định `xaynha_web_test`), và
nếu ai đó trỏ nó về đúng database thật thì bộ test dừng ngay chứ không chạy —
`prisma db push --force-reset` xoá sạch cái nó trỏ tới.

Trong database kiểm thử, **mỗi bộ test một schema riêng**:

| Schema | Của ai |
|---|---|
| `test_ctx`, `test_iso`, `test_switch`, `test_seed`, `test_refs` | năm file unit test tự dựng database |
| `e2e`, `e2e_empty`, `e2e_kc` | ba máy chủ E2E |
| `perf` | `npm run perf` |

Thời SQLite, "một database mới" là một file mới. Postgres không có khái niệm
đó, mà Vitest lại chạy các file test song song — hai file cùng trỏ một chỗ là
chúng `--force-reset` lên nhau giữa chừng. Tách schema giữ nguyên được chạy
song song. Chi tiết trong `tests/pg-schema.ts`.

`npm run e2e` tự `next build` rồi chạy **bốn** máy chủ, mỗi máy một schema
riêng và một cấu hình xác thực khác nhau:

| Cổng | Dữ liệu | Xác thực | Kiểm cái gì |
|---|---|---|---|
| 3100 | seed đầy đủ | Identity tắt | 7 kịch bản mục 9 + tiếp cận AA sáng/tối + bàn phím |
| 3101 | dự án trống | Identity tắt | trạng thái rỗng |
| 3102 | seed đầy đủ | Identity bật, **sống** | luồng đăng nhập thật, và cửa sau phải ĐÓNG |
| 3103 | seed đầy đủ | Identity bật, **chết** | cửa sau `OWNER_PASSWORD` phải MỞ |

Lần đầu cần tải trình duyệt: `npx playwright install chromium`.

Bản build của kiểm thử nằm ở `.next-e2e`, tách khỏi `.next` của `npm run dev`,
nên **chạy e2e không cần tắt dev server**.

### Riêng bộ Identity (cổng 3102)

```
npx playwright test --project=identity
```

Bộ này cần hạ tầng thật, và tự bỏ qua kèm lý do nếu thiếu — không báo đỏ:

- XayNha.Identity.Api chạy ở `localhost:8003` — `bash backend/run-dev.sh`
- `backend/infra/.env` có `DEV_OWNER_PASSWORD` và `DEV_VIEWER_PASSWORD`
  (mật khẩu sinh ngẫu nhiên mỗi máy, không commit, nên bộ test đọc từ đó chứ
  không bao giờ đoán)
- Hai kịch bản làm mới token cần thêm gateway .NET ở `localhost:8000`; không
  có thì riêng hai bài đó được bỏ qua.

Lần chạy đầu tự đăng ký hai tài khoản thử `chunha@xaynha.local` và
`khach@xaynha.local` rồi gán vai trò, y hệt bước 0 của
`backend/scripts-smoke.sh` — cùng email, cùng mật khẩu, cố ý. Tài khoản **đầu
tiên** của Identity tự thành chủ nhà, nên trên một database đã có người dùng
khác từ trước, bộ này bỏ qua kèm đúng lý do đó.

### Riêng bộ cửa sau (cổng 3103)

```
npx playwright test --project=identity-hong
```

Bộ này **không bỏ qua bao giờ**: nó trỏ `IDENTITY_URL` vào một cổng không có
ai nghe, nên không cần Docker, không cần .NET. Nó kiểm đúng một điều — khi
Identity chết thì `OWNER_PASSWORD` mở được cửa, và phiên đó không để lại dòng
`AuthSession` nào.

## Trợ lý ghi chi (/chat)

Nhắn cho bot bạn vừa chi gì, nó đọc ra thẻ xác nhận, bạn sửa rồi bấm **Lưu** thì
mới vào sổ. Bot **không bao giờ tự ghi**.

Bot hiểu câu qua hai lượt:

1. **Bộ phân tích sẵn có** — miễn phí, chạy offline, kết quả luôn giống nhau.
   Hiểu được `"đèn ốp trần 2.500.000"`, `"450k"`, `"1tr1"`, `"5 triệu"`,
   `"chưa trả"`, `"tạm tính"`, `"cọc"`, `"chưa có giá"`, và đoán hạng mục từ
   307 từ khoá học được từ sổ chi thật.
2. **Claude** — chỉ gọi khi lượt 1 không hiểu, ví dụ `"hôm qua trả anh Tuấn
   tiền sơn 5 triệu, còn nợ 2 triệu nữa"`.

Lượt 2 cần khoá API, đặt trong `.env`:

```
ANTHROPIC_API_KEY="sk-ant-..."
```

Lấy khoá ở [console.anthropic.com](https://console.anthropic.com). **Để trống
vẫn dùng được** — bot chạy bằng lượt 1, chỉ là không đối đáp được; màn hình nói
rõ điều đó.

Dù đi đường nào, số tiền Claude đọc ra cũng bị kiểm lại trước khi lên thẻ: số
không phải số nguyên dương hợp lý thì bỏ trống, mã hạng mục lạ thì để bạn chọn,
tên nhà cung cấp chưa có trong sổ thì không tự tạo mới.

## Ảnh biên lai chuyển khoản

Bấm nút **+** nổi → **Tải ảnh biên lai chuyển khoản**. App đọc **số tiền** và
**nội dung chuyển khoản** trên ảnh, đoán hạng mục từ nội dung đó, rồi hiện popup
cho bạn soát. **Không có gì vào sổ trước khi bạn bấm Lưu.**

- Nội dung rõ (`"CK tien son nha anh Tuan"`) → popup hiện sẵn hạng mục.
- Nội dung chung chung (`"CHUYEN TIEN"`, `"IBFT"`, mã giao dịch) → popup bắt
  bạn tự chọn hạng mục. **Số tiền thì luôn tự điền**, vì số trên biên lai là
  thứ đọc chắc chắn nhất. Đọc không ra thì để trống và nói thẳng — không đoán.

**Ảnh của bạn đi đâu.** Ảnh được **gửi tới Claude (Anthropic)** để đọc. Ảnh
chuyển khoản thường có số tài khoản, tên thật và số dư, nên màn hình nói rõ
điều này **trước khi gửi** và chờ bạn bấm nút, chứ không gửi ngay lúc chọn ảnh.

**App không lưu ảnh**: đọc xong là bỏ, không ghi xuống đĩa, không vào database,
không ghi vào log. Chỉ gửi đúng tấm ảnh bạn chọn. App cũng không hỏi model về
số tài khoản, tên người hay số dư — chỉ hỏi số tiền, nội dung và ngày. Nội dung
chuyển khoản nguyên văn được lưu vào ô ghi chú của khoản chi để sau này còn lần
ra giao dịch trong app ngân hàng.

Nhận JPG, PNG, WEBP, GIF, tối đa **5 MB**. Kiểu tệp đọc từ byte thật chứ không
tin đuôi tệp; đuôi khai một đằng nội dung một nẻo thì không gửi đi.

Cần `ANTHROPIC_API_KEY` trong `.env` (cùng khoá với trợ lý `/chat`). **Để trống
thì tính năng này không chạy** — hộp thoại nói rõ thiếu khoá, phần còn lại của
sổ vẫn bình thường, nhập tay bằng **Nhập nhanh**.

## Sao lưu

`npm run backup` ghi một file JSON vào `backups/` và tự dọn, chỉ giữ 30 bản gần
nhất. Đặt lịch chạy hằng ngày bằng Task Scheduler (Windows) hoặc cron:

```
0 22 * * *  cd /duong/dan/du-an && npm run backup
```

Trong ứng dụng, **Cài đặt → Sao lưu & khôi phục** cho tải bản sao lưu và khôi
phục lại. Khôi phục **xoá sạch** dữ liệu hiện có rồi ghi lại từ file.

## Đăng nhập

Cửa vào tuỳ `IDENTITY_URL` trong `.env`:

**Để trống — một mật khẩu.** `OWNER_PASSWORD`, cookie ký HMAC. Không cần
Docker, không cần gì thêm. Đây là chế độ mặc định và là chế độ mà phần lớn bộ
kiểm thử đầu-cuối chạy trên đó.

**Điền vào — XayNha.Identity.Api.** Trang đăng nhập mọc thêm ô email, và form
nằm **ngay tại chỗ**: Identity không phải OIDC provider đầy đủ — không có
`/authorize`, không có authorization code, không có PKCE — nên không có trang
nào để chuyển hướng sang. Đăng nhập là một lời gọi `POST /identity/dang-nhap`
từ máy chủ Next.js sang cổng 8003.

Vai trò đọc từ claim `roles` của access token, **phẳng ở gốc payload**:

| Vai trò trong token | Trong app |
| --- | --- |
| `owner` | Chủ nhà, sửa được |
| `viewer` | Chỉ xem |
| không có cả hai | Không vào được |

Vai trò nào không nằm trong bảng thì bị từ chối, kể cả khi token hoàn toàn
hợp lệ. Ai cũng tự đăng ký được ở Identity, nên "có tài khoản" không đồng
nghĩa với "được xem sổ chi của nhà này".

Token **không nằm trong cookie** mà nằm ở bảng `AuthSession` trong database;
cookie chỉ giữ một id trỏ tới đó. Vai trò cũng đọc lại từ đó ở mỗi request,
không đọc từ cookie — thu hồi quyền phải có tác dụng ngay. Lý do đầy đủ ở
[DECISIONS.md](DECISIONS.md).

Dựng Identity và backend: xem [backend/README.md](backend/README.md).

### Cửa sau `OWNER_PASSWORD` — giữ, đừng tắt

`OWNER_PASSWORD` **vẫn sống** khi đã cắm `IDENTITY_URL`, và đó là cố ý: nếu
Identity không gọi tới được (service chết, mạng hỏng), trang đăng nhập nhận
mật khẩu này thay vì bỏ mặc chủ nhà đứng ngoài sổ chi của chính mình.

Nó chỉ mở ở đúng trường hợp ấy. Identity còn trả lời được — kể cả khi câu trả
lời là "sai mật khẩu" — thì cửa này **đóng**. Mở cả ở nhánh kia nghĩa là mỗi
lần ai đó gõ một email bất kỳ kèm đúng mật khẩu chủ nhà là vào thẳng, và cả
tầng xác thực thành vô nghĩa.

Hai nửa ấy đều có bài kiểm riêng: `tests/e2e/identity.spec.ts` (bài 2, cửa
đóng khi Identity sống) và `tests/e2e/identity-hong.spec.ts` (cửa mở khi
Identity chết), dùng **chung một mật khẩu** để không bài nào xanh nhờ gõ nhầm.

### Tự đăng ký — ai cũng tạo được, nhưng phải chờ duyệt

Ở chế độ Identity, trang đăng nhập có thêm link **Đăng ký tài khoản**
(`/login/dang-ky`). Form nằm trong app, nhưng chính sách mật khẩu vẫn ở phía
Identity — trang chỉ hiện lại nguyên văn câu từ chối của nó, không đặt bộ luật
thứ hai.

1. Điền email + mật khẩu → bấm **Tạo tài khoản**. Tài khoản được tạo ngay.
2. Tài khoản **đầu tiên** của hệ thống tự thành chủ nhà. Người thứ hai trở đi
   chưa có vai trò nào, nên **vẫn chưa vào được**: màn hình nói rõ là đã đăng
   ký xong, đang chờ cấp quyền, và hiện **mã tài khoản** để chép gửi chủ nhà.
3. Phiên của họ bị dọn ngay — không để lại refresh token nào trong database.

Chủ nhà cấp quyền bằng một lời gọi, kèm token của chính mình:

```bash
curl -X PUT http://localhost:8003/identity/nguoi-dung/<mã>/vai-tro \
  -H "Authorization: Bearer <access token của chủ nhà>" \
  -H "Content-Type: application/json" \
  -d '{"vaiTro":["viewer"]}'
```

Mã tài khoản phải lấy từ màn hình của người xin: Identity **không có** endpoint
liệt kê người dùng, nên chủ nhà không tự tra ra được.

**Quên mật khẩu** chưa có đường nào — Identity chưa mở endpoint đặt lại mật
khẩu. Hiện phải sửa trong database `xaynha_identity`, hoặc tạo tài khoản mới.

### Email

Identity **không gửi email**: nó không bắt xác minh email, và chưa có luồng
quên mật khẩu. Mailpit và các script SMTP trong `backend/infra/keycloak/` là
của Keycloak, vốn không còn nằm trên đường đăng nhập — xem
[backend/README.md](backend/README.md) nếu cần tới chúng.

## Chia sẻ chỉ xem

**Cài đặt → Link chia sẻ** tạo một đường dẫn `/share/<token>`. Ai mở link sẽ xem
được mọi số liệu nhưng không có nút sửa nào, và mọi thao tác ghi đều bị chặn ở
phía máy chủ. Thu hồi link thì người đang mở mất quyền ngay ở lần tải trang kế tiếp.

## Tiến độ theo lộ trình (mục 10 của REQUIREMENTS.md)

- [x] Bước 1 — Khởi tạo, design token, layout, dark mode
- [x] Bước 2 — Schema Prisma, seed, `lib/finance` + unit test
- [x] Bước 3 — Sổ chi + Nhập nhanh
- [x] Bước 4 — Dashboard
- [x] Bước 5 — Hạng mục, Hợp đồng, Công nợ
- [x] Bước 6 — Kế hoạch mua + chống tính trùng
- [x] Bước 7 — Import/Export, PDF, PWA, link chia sẻ, backup
- [x] Bước 8 — E2E, accessibility, trạng thái rỗng, hiệu năng

Ngoài lộ trình:

- [x] Trợ lý ghi chi `/chat` — trò chuyện để ghi khoản chi

## Kiểm thử tự động

Mỗi lần đẩy lên `master` hoặc mở pull request, GitHub Actions chạy hai việc
song song:

| Việc | Gồm gì | Khoảng |
|---|---|---|
| Kiểu dữ liệu + bài đơn vị | `tsc --noEmit`, 427 bài Vitest | 1 phút |
| Kịch bản đầu-cuối | dựng bản thật + XayNha.Identity.Api, 73 bài Playwright | 5 phút |

Việc thứ hai dựng cả `XayNha.Identity.Api` thật — cài .NET, tạo database
`xaynha_identity`, sinh khoá ký bằng đúng `backend/infra/sinh-khoa-jwt.sh` mà
máy lập trình chạy — nên nếu script ấy hỏng, CI đỏ ngay.

`E2E_IDENTITY_BAT_BUOC=1` chỉ đặt trong CI: có nó thì nhóm Identity **không
được phép tự bỏ qua**. Thiếu chốt này, một bước dựng hỏng sẽ làm cả luồng
đăng nhập lặng lẽ không chạy mà CI vẫn xanh.

Hai bài làm mới token **có** bị bỏ qua trong CI, kèm lý do in ra màn hình:
chúng cần gateway .NET, mà gateway kéo theo hai service nữa và RabbitMQ. Đây
là một khoảng hở đã biết, không phải một chỗ quên.

Hỏng thì tải lên báo cáo Playwright và 60 dòng cuối nhật ký Identity, giữ 7
ngày. Xem ở tab Actions, phần Artifacts của lần chạy.

Mọi mật khẩu trong `.github/workflows/kiem-thu.yml` đều mang chữ
`Khong-Bi-Mat` và chết theo máy ảo. Chúng phải qua chính sách mật khẩu của
Identity (dài 12, có hoa, thường, số, ký tự đặc biệt) — chính sách ấy là thật
và không được nới ra cho CI dễ chạy.
