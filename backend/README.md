# Backend .NET — Quản lý chi phí xây nhà

Backend microservice cho app quản lý chi phí xây nhà, viết bằng .NET 10,
PostgreSQL và RabbitMQ.

Phần xác thực đã **rời Keycloak**: nay là một service của chính app,
`XayNha.Identity.Api`, dựng trên ASP.NET Core Identity. Nó là nơi DUY NHẤT
phát token, cho cả hai đường đăng nhập — email + mật khẩu, và tài khoản
Microsoft (Entra ID). Vì sao chỉ một nơi phát token: xem
[DECISIONS.md](DECISIONS.md), mục "Một nơi phát token, hai đường đăng nhập".

Container Keycloak **vẫn chạy và vẫn còn nguyên**: app web Next.js ở thư mục
gốc đang dùng nó hằng ngày. Việc nối web sang Identity là đợt sau.

Phần web Next.js nằm ở thư mục gốc của kho này; backend đứng độc lập, không
đụng tới nó.

## Có những gì

| Thành phần | Cổng | Việc của nó |
|---|---|---|
| **Gateway** (YARP) | 8000 | Cửa duy nhất ra ngoài. Kiểm token, giới hạn tần suất, định tuyến. |
| **Expenses API** | 8001 | Sổ chi: khoản chi, hạng mục, nhà cung cấp. Giữ sự thật về tiền. |
| **Planning API** | 8002 | Kế hoạch mua và dự báo. Nghe sự kiện từ Expenses. |
| **Identity API** | 8003 | Đăng ký, đăng nhập, phát JWT, JWKS. Nơi duy nhất cấp token. |
| **Keycloak** | 8080 | Danh tính của app web Next.js. Backend .NET **không còn dùng**. |
| **PostgreSQL** | 5433 | Mỗi service một cơ sở dữ liệu riêng. |
| **RabbitMQ** | 5672 / 15672 | Hàng đợi tin nhắn giữa hai service. |

Hai service **không đọc cơ sở dữ liệu của nhau**. Expenses ghi xong một khoản
chi thì phát sự kiện `ExpenseRecorded`; Planning nghe và tự đối chiếu với kế
hoạch mua của nó.

## Chạy lần đầu

Cần: .NET 10 SDK, Docker Desktop đang chạy.

```powershell
cd backend
Copy-Item infra\.env.example infra\.env
```

Mở `infra/.env` và đổi hết mật khẩu. Chính sách mật khẩu đòi ít nhất 12 ký tự,
có hoa, thường, số và ký tự đặc biệt — Identity.Api giữ đúng mức này, bằng
realm Keycloak cũ.

Sinh khoá ký JWT (ghi thẳng vào `infra/.env`, không in ra màn hình):

```powershell
bash infra/sinh-khoa-jwt.sh
```

Thiếu khoá này thì Identity.Api **cố ý không khởi động**. Một service xác thực
chạy lên với khoá rỗng vẫn trả 200, và mọi thứ phía sau vẫn tin.

Rồi dựng hạ tầng:

```powershell
docker compose -f infra\docker-compose.yml up -d
```

Đợi Keycloak khoẻ (khoảng 40 giây), rồi đặt mật khẩu cho tài khoản thử:

```powershell
bash infra/keycloak/setup-dev-secrets.sh
```

Rồi đặt máy chủ gửi email và bật hai luồng đăng ký / quên mật khẩu:

```powershell
bash infra/keycloak/setup-smtp.sh
bash infra/keycloak/setup-login-flows.sh
```

Hai script này cũng là cách đổi cấu hình **sau** khi Keycloak đã chạy: file
realm chỉ được nhập một lần, lúc container sinh ra, nên sửa
`infra/keycloak/realm-xaynha-dev.json` rồi `docker compose up -d` sẽ không có
tác dụng gì với máy đang chạy. Mật khẩu SMTP chỉ đi vào Keycloak qua
`setup-smtp.sh`, không bao giờ nằm trong file realm — lý do ở
[DECISIONS.md](DECISIONS.md) của gốc dự án.

Thư gửi ra Mailpit (hộp thư giả, không thư nào ra Internet): đọc ở
**http://localhost:8025**. Đổi sang SMTP thật là sửa `SMTP_*` trong
`infra/.env` rồi chạy lại `setup-smtp.sh`.

Tạo database của service xác thực. `init-databases.sh` chỉ chạy đúng một lần,
lúc Postgres khởi tạo volume — mà volume trên máy bạn đã khởi tạo từ lâu và
đang giữ dữ liệu thật. Nên dùng script chỉ-thêm này:

```powershell
bash infra/postgres/them-database-identity.sh
```

Chạy bốn service:

```powershell
bash run-dev.sh
```

Dừng lại:

```powershell
bash stop-dev.sh
```

## Tài khoản

Không còn tài khoản dựng sẵn. Tài khoản **đầu tiên** đăng ký vào một hệ thống
trống sẽ tự thành `owner`; mọi tài khoản sau đó không có vai trò nào cho tới
khi chủ nhà gán.

Đó là cách mở khoá lúc cài đặt. Cho ai đăng ký cũng thành chủ nhà thì người
nào biết địa chỉ cũng xem được sổ chi; còn bắt sửa tay trong `psql` thì người
ta sẽ sửa tay cả những lần sau nữa.

```powershell
# Đăng ký — tài khoản đầu tiên thành chủ nhà
curl -X POST http://localhost:8000/api/identity/dang-ky -H "Content-Type: application/json" -d "{\"email\":\"chunha@xaynha.local\",\"matKhau\":\"MAT_KHAU_CUA_BAN\"}"

# Đăng nhập — trả về accessToken và refreshToken
curl -X POST http://localhost:8000/api/identity/dang-nhap -H "Content-Type: application/json" -d "{\"email\":\"chunha@xaynha.local\",\"matKhau\":\"MAT_KHAU_CUA_BAN\"}"
```

Gán vai trò cho người khác (chỉ chủ nhà gọi được):

```powershell
curl -X PUT http://localhost:8000/api/identity/nguoi-dung/ID_NGUOI_DUNG/vai-tro -H "Authorization: Bearer TOKEN_CHU_NHA" -H "Content-Type: application/json" -d "{\"vaiTro\":[\"viewer\"]}"
```

Rồi gọi API qua gateway:

```powershell
curl -H "Authorization: Bearer TOKEN" http://localhost:8000/api/expenses/summary
```

### Đăng nhập bằng tài khoản Microsoft

**Mặc định đang TẮT**, vì chưa có tenant Azure. Service vẫn chạy đầy đủ bằng
email + mật khẩu; đường Microsoft trả 404 kèm lời giải thích là thiếu biến môi
trường nào.

Bật lên: khai đủ `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET`
trong `infra/.env` rồi khởi động lại. Khai **nửa vời** — ví dụ có ClientId mà
thiếu ClientSecret — thì service cố ý không khởi động: nửa vời là trạng thái
nguy hiểm nhất, vì người ta tưởng đường Microsoft đã bật trong khi nó im lặng
không hoạt động.

Người vào lần đầu bằng Microsoft được tạo một tài khoản Identity tương ứng và
liên kết qua bảng `user_logins`. Nếu email đó đã có tài khoản mật khẩu thì
**liên kết vào tài khoản đó**, không tạo tài khoản thứ hai.

## Bảo mật: từng lớp làm gì

Mỗi mục dưới đây đều có bài kiểm tra tương ứng trong `scripts-smoke.sh`, và
mỗi bài kiểm tra chứng minh lớp đó **thật sự chặn**, chứ không chỉ có mặt
trong mã nguồn.

**Xác thực.** Token JWT do Identity.Api ký bằng RSA, kiểm bằng khoá công khai
lấy từ `/.well-known/jwks.json`. Kiểm đủ: người cấp, người nhận, chữ ký, hạn
dùng, và thuật toán phải là RS256. Dung sai đồng hồ siết còn 30 giây — mặc
định của .NET là 5 phút, dài hơn cả đời access token ở đây, tức token hết hạn
vẫn xài thêm được 5 phút.

Chọn RSA chứ không phải HMAC là có lý do: với HMAC thì khoá kiểm cũng chính là
khoá ký, nên mỗi service muốn kiểm token đều phải giữ khoá **phát được** token.
Ba bản sao của quyền phát token là ba chỗ để mất nó.

**Người nhận (audience).** Mỗi API chỉ nhận token có tên mình trong `aud`.
Thiếu bước này thì bất kỳ token nào Identity.Api cấp — kể cả cấp cho một ứng
dụng khác chẳng liên quan — cũng mở được API.

⚠️ Hiện một token mang **cả ba** audience, nên token dùng được ở Expenses cũng
dùng được ở Planning. Đây là nhượng bộ có ý thức, giữ nguyên hành vi của token
người dùng thời Keycloak: ở một app một-gia-chủ thì hai service đó vốn cùng
một vòng tin cậy. Ngày nào tách quyền thật sự thì phải phát token riêng cho
từng audience.

**Vai trò.** Nằm trong database của app (bảng `roles`, `user_roles`), ra token
ở claim `roles` dạng **mảng phẳng**. Khác Keycloak gói trong
`realm_access.roles`, nên lớp dịch claim ngày trước đã bị **xoá hẳn**. Vai trò
không nằm trong Entra ID — lý do ở `DECISIONS-ENTRA.md` mục 4.

**Refresh token.** Xoay vòng: mỗi token dùng được đúng một lần. Dùng lại một
token đã đổi thì **huỷ cả chuỗi** — người thật phải đăng nhập lại, kẻ trộm mất
sạch. Bảng chỉ giữ băm SHA-256, không giữ token, nên một bản sao lưu bị bỏ
quên không phải là một xâu chìa khoá dùng ngay được.

**Phân quyền.** Chính sách mặc định của cả ba service là *phải đăng nhập*; muốn
mở một endpoint ra thì phải khai rõ. Ghi tiền chỉ dành cho `owner`.

**Kiểm hai lần.** Gateway kiểm token, rồi mỗi service kiểm lại. Gateway là lớp
chặn đầu tiên, không phải lớp duy nhất — bất cứ thứ gì trong cùng mạng nội bộ
vẫn gọi thẳng vào service được.

**Chống ghi trùng.** Gửi header `Idempotency-Key`, gửi lại y hệt thì không tạo
thêm bản ghi. Ràng buộc duy nhất nằm ở tầng cơ sở dữ liệu, không phải chỉ ở
tầng mã — kiểm bằng `SELECT` rồi mới `INSERT` là chống hụt khi hai request vào
cùng lúc.

**Dấu vết kiểm toán.** `CreatedBy` lấy từ token đã kiểm chữ ký. Gửi `createdBy`
trong thân request là vô ích: DTO không có trường đó.

**Chống dò mật khẩu.** Identity khoá tài khoản 15 phút sau 5 lần sai. Cửa
đăng nhập và đăng ký còn bị giới hạn 10 lần/phút theo địa chỉ IP, ngay tại
service chứ không chỉ ở gateway — cổng 8003 nằm trong cùng mạng nội bộ nên
gateway đi vòng được.

**Giới hạn tần suất.** Đếm theo danh tính người dùng chứ không theo địa chỉ IP —
sau gateway thì mọi request đều đến từ cùng một IP. Endpoint ghi có trần thấp
hơn hẳn endpoint đọc.

**Không rò thông tin.** Lỗi trả ra chỉ có mã và `traceId`; chi tiết vào nhật ký
máy chủ. Header `Server` bị tắt.

## Chạy kiểm thử

Dừng các service trước — trên Windows, tiến trình đang chạy giữ file DLL và
build sẽ báo "file is locked":

```powershell
bash stop-dev.sh
```

Kiểm thử đơn vị và tích hợp (84 bài):

```powershell
dotnet test
```

Kiểm thử đầu-cuối trên hạ tầng thật (cần cả bốn service đang chạy):

```powershell
bash scripts-smoke.sh
```

## Đưa lên chạy thật

Cấu hình trong `infra/` là **cho máy lập trình**. Phải đổi những thứ sau:

1. **Khoá ký JWT** lấy từ kho bí mật (Azure Key Vault), không phải từ
   `infra/.env`. Nên xoay định kỳ: ngày xoay chỉ cần khởi động lại
   Identity.Api, vì Expenses và Planning lấy khoá công khai qua JWKS chứ
   không giữ bản sao nào.
2. **`RequireHttpsMetadata`** đặt lại thành `true` ở cả bốn service, và
   `Issuer` đổi sang địa chỉ `https://` thật.
3. **Postgres và RabbitMQ** không phơi cổng ra ngoài.
4. **Mật khẩu** lấy từ kho bí mật, không phải từ file `.env`.
5. **Migration** chạy thành một bước riêng trong quy trình triển khai. Hiện
   service tự chạy migration lúc khởi động, và điều đó chỉ đúng trên máy lập
   trình: hai bản chạy song song sẽ đánh nhau trên cùng một lược đồ.
6. **Gieo vai trò** đã chạy ở mọi môi trường, nhưng nó cần bảng `roles` tồn
   tại trước — tức migration (mục 5) phải chạy xong trước khi service khởi
   động, nếu không tiến trình chết ngay. Chết ngay là đúng: thiếu ba dòng
   trong bảng `roles` thì tài khoản đầu tiên không nhận được vai trò chủ nhà,
   và chuyện đó hỏng **im lặng** — đăng ký vẫn trả 200, chỉ là không mở được gì.
7. **SMTP thật** thay cho Mailpit. Mailpit là hộp thư giả: nó **nhận hết và
   không gửi đi đâu cả**, nên để nguyên trên môi trường thật thì thư xác minh
   email và thư đặt lại mật khẩu không bao giờ tới tay ai — mà không có lỗi
   nào báo. Bỏ service `mailpit` khỏi compose, sửa `SMTP_*` sang máy chủ thật
   (`SMTP_STARTTLS=true` cổng 587, hoặc `SMTP_SSL=true` cổng 465) rồi chạy lại
   `bash infra/keycloak/setup-smtp.sh`. `SMTP_PASSWORD` lấy từ kho bí mật như
   mục 4 — nó không bao giờ nằm trong file realm. Đổi cả `SMTP_FROM` sang một
   địa chỉ có thật trên tên miền của mình, không thì nhà cung cấp chặn vì SPF.

## Cây thư mục

```
backend/
  src/
    XayNha.Gateway/        Cửa vào, YARP, giới hạn tần suất
    XayNha.Expenses.Api/   Sổ chi + outbox
    XayNha.Planning.Api/   Kế hoạch mua + consumer
    XayNha.Identity.Api/   Đăng nhập, phát JWT, JWKS, refresh token
    XayNha.Shared/         Xác thực, phân quyền, lỗi, tiền tệ
    XayNha.Contracts/      Hợp đồng tin nhắn giữa hai service
  tests/                   Kiểm thử đơn vị và tích hợp
  infra/                   Docker Compose, realm Keycloak (của app web)
    sinh-khoa-jwt.sh       Sinh khoá ký RSA vào infra/.env
  scripts-smoke.sh         Kiểm thử đầu-cuối
```
