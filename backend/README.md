# Backend .NET — Quản lý chi phí xây nhà

Backend microservice cho app quản lý chi phí xây nhà, viết bằng .NET 10,
PostgreSQL, Keycloak và RabbitMQ.

Phần web Next.js nằm ở thư mục gốc của kho này; backend đứng độc lập, không
đụng tới nó.

## Có những gì

| Thành phần | Cổng | Việc của nó |
|---|---|---|
| **Gateway** (YARP) | 8000 | Cửa duy nhất ra ngoài. Kiểm token, giới hạn tần suất, định tuyến. |
| **Expenses API** | 8001 | Sổ chi: khoản chi, hạng mục, nhà cung cấp. Giữ sự thật về tiền. |
| **Planning API** | 8002 | Kế hoạch mua và dự báo. Nghe sự kiện từ Expenses. |
| **Keycloak** | 8080 | Máy chủ danh tính OpenID Connect. |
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

Mở `infra/.env` và đổi hết mật khẩu. Chính sách mật khẩu của realm đòi ít nhất
12 ký tự, có hoa, thường, số và ký tự đặc biệt.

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

Chạy ba service:

```powershell
bash run-dev.sh
```

Dừng lại:

```powershell
bash stop-dev.sh
```

## Tài khoản thử

| Tài khoản | Vai trò | Làm được gì |
|---|---|---|
| `chunha` | `owner` | Đọc và ghi mọi thứ |
| `khach` | `viewer` | Chỉ đọc; ghi là bị 403 |
| `planning-worker` | `service-planning` | Tài khoản máy, chỉ đọc Expenses |

Mật khẩu nằm trong `infra/.env` — file này đã được gitignore và **không bao giờ
được commit**.

Lấy token để thử tay:

```powershell
curl -X POST "http://localhost:8080/realms/xaynha/protocol/openid-connect/token" -d "client_id=xaynha-dev-cli" -d "grant_type=password" -d "username=chunha" -d "password=MAT_KHAU_CUA_BAN"
```

Rồi gọi API qua gateway:

```powershell
curl -H "Authorization: Bearer TOKEN" http://localhost:8000/api/expenses/summary
```

## Bảo mật: từng lớp làm gì

Mỗi mục dưới đây đều có bài kiểm tra tương ứng trong `scripts-smoke.sh`, và
mỗi bài kiểm tra chứng minh lớp đó **thật sự chặn**, chứ không chỉ có mặt
trong mã nguồn.

**Xác thực.** Token JWT do Keycloak cấp, kiểm bằng khoá công khai lấy từ JWKS.
Kiểm đủ: người cấp, người nhận, chữ ký, hạn dùng, và thuật toán phải là RS256.
Dung sai đồng hồ siết còn 30 giây — mặc định của .NET là 5 phút, dài bằng cả
đời access token của realm này, tức token hết hạn vẫn xài thêm được 5 phút.

**Người nhận (audience).** Mỗi API chỉ nhận token có tên mình trong `aud`.
Thiếu bước này thì bất kỳ token nào do realm cấp — kể cả của một ứng dụng khác
chẳng liên quan — cũng mở được API. Tài khoản máy `planning-worker` chỉ xin
được audience của Expenses, nên nó gọi Planning API là 401.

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

**Chống dò mật khẩu.** Keycloak khoá tài khoản tạm thời sau 5 lần sai.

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

Kiểm thử đơn vị (33 bài):

```powershell
dotnet test
```

Kiểm thử đầu-cuối trên hạ tầng thật (27 bài, cần các service đang chạy):

```powershell
bash scripts-smoke.sh
```

## Đưa lên chạy thật

Cấu hình trong `infra/` là **cho máy lập trình**. Phải đổi những thứ sau:

1. **Keycloak** đổi từ `start-dev` sang `start`, đặt sau HTTPS. Xoá client
   `xaynha-dev-cli` — nó bật password grant, chỉ để thử tay cho tiện.
2. **`RequireHttpsMetadata`** đặt lại thành `true` ở cả ba service.
3. **Postgres và RabbitMQ** không phơi cổng ra ngoài.
4. **Mật khẩu** lấy từ kho bí mật, không phải từ file `.env`.
5. **Migration** chạy thành một bước riêng trong quy trình triển khai. Hiện
   service tự chạy migration lúc khởi động, và điều đó chỉ đúng trên máy lập
   trình: hai bản chạy song song sẽ đánh nhau trên cùng một lược đồ.
6. **Tài khoản thử** `chunha` và `khach` không được mang lên.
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
    XayNha.Shared/         Xác thực, phân quyền, lỗi, tiền tệ
    XayNha.Contracts/      Hợp đồng tin nhắn giữa hai service
  tests/                   Kiểm thử đơn vị
  infra/                   Docker Compose, realm Keycloak
  scripts-smoke.sh         Kiểm thử đầu-cuối
```
