# Vì sao làm như vậy — backend .NET

Ghi lại những lựa chọn mà người đọc mã sáu tháng sau sẽ thắc mắc, kèm thứ đã
thử và thứ đã bỏ.

## Chia service theo đường nào

Hai service, cắt ở chỗ nghiệp vụ thật sự có ranh giới:

- **Expenses** giữ sự thật về tiền đã chi.
- **Planning** giữ kế hoạch mua và dự báo.

Ranh giới này có thật chứ không phải chia cho đủ số: khi ghi một khoản chi,
Planning cần biết để bỏ món đó khỏi danh sách còn phải mua — đúng một sự kiện,
đúng một chiều. Chia theo tầng (một service cho API, một cho cơ sở dữ liệu)
thì chỉ là một ứng dụng bị cắt đôi, mọi thay đổi vẫn phải sửa cả hai bên.

Mỗi service một cơ sở dữ liệu riêng, và **không service nào đọc bảng của service
kia**. Chung cơ sở dữ liệu thì tách làm gì — đổi một cột là vỡ cả hai.

## Keycloak chứ không tự viết phần đăng nhập

Tự viết thì phải tự làm đúng: băm mật khẩu, xoay vòng refresh token, phát hiện
token bị sao chép, chống dò mật khẩu, thu hồi phiên, chính sách mật khẩu. Mỗi
thứ đều có chỗ sai tinh vi, mà sai thì không ai thấy cho tới lúc mất dữ liệu.

Realm viết thành file (`infra/keycloak/realm-xaynha-dev.json`) và nhập tự động,
không bấm tay trên giao diện: cấu hình bảo mật phải đọc được trong code review
và dựng lại được giống hệt.

**Hai lỗi đã vấp khi viết realm**, ghi lại vì cả hai đều âm thầm:

1. **`${env.X}` trong file realm không được thay.** Keycloak lấy nguyên chuỗi
   `${env.DEV_OWNER_PASSWORD}` làm mật khẩu, và vì chuỗi đó không có chữ số nên
   nó vi phạm chính sách mật khẩu của chính realm — Keycloak chết lúc khởi động
   với thông điệp `invalidPasswordMinDigitsMessage`, chẳng nhắc gì tới biến môi
   trường. Giờ mật khẩu do `setup-dev-secrets.sh` đặt qua `kcadm` sau khi khởi
   động, nên file realm commit lên git không chứa bí mật nào.

2. **Khai `clientScopes` trong realm xoá sạch các scope mặc định.** Keycloak coi
   mảng đó là *toàn bộ* danh sách scope của realm, nên `profile`, `email`,
   `roles`, `basic` biến mất và token mất luôn tên người dùng lẫn vai trò.
   Triệu chứng chỉ là mấy dòng WARN "Referenced client scope doesn't exist" lẫn
   giữa nhật ký khởi động. Giờ audience mapper gắn thẳng vào từng client.

Mật khẩu SMTP đi theo đúng luật của lỗi 1: file realm ghi sẵn cấu hình Mailpit
(không có bí mật nào), còn `setup-smtp.sh` mới là chỗ duy nhất mật khẩu SMTP
vào được Keycloak.

**Lỗi thứ ba, cùng họ:** realm chỉ được nhập **một lần**, lúc container sinh
ra. Sửa file realm rồi `docker compose up -d` thì Keycloak đang chạy không đọc
lại, và không có cảnh báo nào. Nên mỗi thay đổi realm phải làm hai chỗ: ghi vào
file (cho máy dựng mới) *và* vá sống qua Admin API (cho máy đang chạy) — đó là
việc của `setup-login-flows.sh` và `setup-smtp.sh`. Đừng bao giờ ép nhập lại
bằng `docker compose down -v`: mất sạch user đã tạo.

## Audience: lớp bảo vệ dễ quên nhất

Mặc định Keycloak không đặt tên API vào `aud` của token. Nếu API không kiểm
`aud`, thì **bất kỳ token nào do realm cấp cũng mở được nó** — kể cả token của
một ứng dụng khác trong cùng realm, do một người chỉ có quyền ở ứng dụng đó.

Nên mỗi API có một client riêng, mỗi client xin đúng audience nó cần, và
`ValidateAudience = true`. Tài khoản máy `planning-worker` chỉ xin audience của
Expenses: nó không có việc gì ở Planning API, và token của nó gọi sang đó là
401. Đây là quyền tối thiểu, kiểm được bằng một dòng lệnh.

## Dịch vai trò từ Keycloak sang ASP.NET

Keycloak nhét vai trò vào `realm_access.roles` — một chuỗi JSON lồng. ASP.NET
Core tìm vai trò ở claim phẳng. Không có `RealmRolesClaimsTransformation` thì
`RequireRole("owner")` luôn trả 403.

Chỗ nguy hiểm là nếu ai đó "sửa" bằng cách bỏ luôn yêu cầu vai trò, hệ thống sẽ
chạy mượt mà và trông như đang phân quyền, trong khi nó chưa từng phân quyền.

## Dung sai đồng hồ 30 giây, không phải 5 phút

`ClockSkew` mặc định của .NET là 5 phút. Access token của realm này sống đúng
5 phút. Nghĩa là mặc định cho phép dùng token đã hết hạn thêm đúng một vòng đời
nữa — gấp đôi khoảng thời gian một token bị lộ còn dùng được.

## Kiểm token hai lần

Gateway kiểm, rồi service kiểm lại. Thừa về mặt thực thi, nhưng không thừa về
mặt bảo mật: gateway chỉ chặn đường đi qua nó. Một container khác trong cùng
mạng — hoặc một dòng cấu hình sai sau này — vẫn gọi thẳng `expenses-api:8001`
được. Service không được phép tin rằng "đã có người kiểm hộ".

## Tiền là `long` đồng, không bao giờ là số thực

`0.1 + 0.2 != 0.3` trong dấu phẩy động. Ngân sách 2,5 tỷ cộng dồn qua vài nghìn
khoản chi sẽ lệch dần, và không ai biết lệch từ lúc nào.

Không dùng `decimal` vì đồng Việt Nam không có đơn vị nhỏ hơn 1 đồng: số nguyên
vừa đúng vừa nhanh, và `long` chứa tới hơn 9 tỷ tỷ đồng.

`Money.SumChecked` cộng trong khối `checked`. Tràn số im lặng ở phép cộng tiền
sẽ đổi một tổng khổng lồ thành số âm, và bản báo cáo trông vẫn bình thường.

## `null` khác `0`

Số tiền `null` nghĩa là **chưa có giá**, không phải bằng không. Khoản chưa có
giá không được cộng vào bất kỳ tổng nào, và bắt buộc ở trạng thái chưa trả —
không thể đã trả một số tiền còn chưa biết là bao nhiêu. Luật này được ràng ở
cả ba chỗ: validator, mã khởi tạo entity, và ràng buộc `CHECK` trong cơ sở dữ
liệu.

## Chống ghi trùng đặt ở tầng cơ sở dữ liệu

`Idempotency-Key` có chỉ mục duy nhất trên bảng. Kiểm bằng `SELECT` rồi mới
`INSERT` nghe thì hợp lý, nhưng hai request vào cùng lúc sẽ cùng thấy "chưa có"
và cùng ghi. Với tiền thì đó là một khoản chi bị đếm hai lượt.

Mã vẫn `SELECT` trước — để trả về bản ghi cũ thay vì ném lỗi — nhưng thứ thật
sự bảo đảm là chỉ mục.

## Outbox: hoặc cả hai cùng vào, hoặc không cái nào

Ghi khoản chi rồi mới gửi tin nhắn thì có một khoảng hở: RabbitMQ sập đúng lúc
đó là tin bốc hơi, và Planning không bao giờ biết. Gửi tin trước rồi mới ghi
thì ngược lại — Planning trừ một món khỏi kế hoạch cho một khoản chi chưa từng
tồn tại.

Outbox của MassTransit ghi tin nhắn vào **chính cơ sở dữ liệu của service**,
trong cùng giao dịch với khoản chi. Một tiến trình nền đẩy sang RabbitMQ sau.
Bên nhận có inbox nên cùng một tin gửi lại không được xử lý hai lần — RabbitMQ
bảo đảm "ít nhất một lần", không phải "đúng một lần".

## MassTransit ghim ở dòng 8

8.5.13 là bản cuối theo giấy phép Apache-2.0. Từ 9.0 dự án chuyển sang giấy
phép thương mại: thiếu khoá thì bus không khởi động, báo `License must be
specified`. Phát hiện ra lúc service chết lúc khởi động, sau khi đã viết xong
phần outbox.

Dòng 8 có đủ mọi thứ ở đây cần. Chỉ nâng lên 9 khi đã thật sự mua giấy phép.

## Đối chiếu kế hoạch: chỉ đề nghị, không tự quyết

Consumer tìm được dòng kế hoạch khớp thì ghi `MatchedExpenseId` và **lý do**,
nhưng không đặt `IsPurchased`. Việc xác nhận vẫn của người dùng, và dự báo vẫn
tính dòng đó vào phần còn phải chi cho tới khi người dùng bấm.

Luật đối chiếu cố tình khắt khe. Bản dễ dãi trước đây (trùng một từ là khớp)
sai 6 trên 9 dòng thử: *"sơn chống thấm"* khớp *"Máy nước nóng NLMT 180L (Sơn
Hà)"*, *"đèn ốp trần phòng khách"* khớp *"Rèm cửa 2 lớp (4 PN + phòng khách)"*.
Giá của một lần khớp sai là một món vẫn phải mua biến mất khỏi dự báo — sai về
phía thiếu tiền, loại sai tệ nhất với người đang xây nhà.

Luật hiện tại: bỏ từ quá chung, đòi trùng ít nhất 2 từ có nghĩa **và** phủ ít
nhất 40% tên dòng kế hoạch; cùng mã hạng mục thì 1 từ là đủ. Mười một test
trong `PlanMatcherTests` kiểm chính những cặp từng sai.

## Coi cảnh báo là lỗi

`TreatWarningsAsErrors` bật cho toàn solution. Backend này giữ tiền của người
ta, nên một cảnh báo bỏ qua hôm nay là một lỗi âm thầm ngày mai.

Ba luật bị tắt, mỗi luật có lý do viết ngay tại chỗ tắt:

- **CA1716** (tên namespace trùng từ khoá của ngôn ngữ .NET khác) — luật dành
  cho thư viện phát hành ra ngoài; đây là backend nội bộ.
- **Toàn bộ bộ phân tích trong `Data/Migrations/`** — mã do EF sinh ra, sửa tay
  là mất ở lần sinh sau.
- **CA1707** trong `tests/` — tên test có gạch dưới là quy ước chuẩn, và khi
  test đỏ thì cái tên đó chính là lời báo lỗi.

`NuGetAudit` bật ở mức `low`. Nó chặn restore ngay lần đầu vì
`System.Text.Json` và `Microsoft.Bcl.Cryptography` bị kéo theo gián tiếp ở bản
dính hai lỗ hổng từ chối dịch vụ mức cao (CVE-2026-128145 và CVE-2026-136570).
Đã ghim cả hai lên 10.0.16. Một API công khai phân tích JSON từ người lạ thì lỗ
hổng trong bộ đọc JSON không phải chuyện nhỏ.

## Những chỗ vấp khác, để khỏi vấp lại

**Postgres 18 đổi chỗ gắn volume.** Phải gắn ở `/var/lib/postgresql`, không
phải `/var/lib/postgresql/data`. Ảnh 18+ cất dữ liệu trong thư mục con theo số
phiên bản để `pg_upgrade --link` chạy được; gắn thẳng vào `/data` thì container
từ chối khởi động.

**Mật khẩu có ký tự `#` làm hỏng URI của RabbitMQ.** `#` mở đầu phần fragment,
nên `amqp://user:pa#ss@host:5672` bị cắt mất cả cổng. Lỗi báo ra là
`Invalid URI: Invalid port specified` — chẳng nhắc gì tới mật khẩu. Giờ
`run-dev.sh` mã hoá URL phần thông tin đăng nhập.

**Git Bash đổi đường dẫn kiểu Unix thành đường dẫn Windows** trước khi `docker
exec` nhận được, nên `/opt/keycloak/bin/kcadm.sh` thành `C:/Program
Files/Git/opt/...`. Đặt `MSYS_NO_PATHCONV=1` cho các lệnh đó.

**Ba `dotnet run` song song tranh nhau build.** Chúng cùng build `XayNha.Shared`
và `XayNha.Contracts` rồi tranh ghi vào cùng thư mục `obj`; lệnh thua chết với
`Cannot open ... .pdb for writing` và service đó lặng lẽ không lên.
`run-dev.sh` giờ build một lần trước rồi chạy với `--no-build`.

**Trên Windows, service đang chạy giữ file DLL**, nên `dotnet test` hay
`dotnet build` sẽ báo "file is locked". Chạy `stop-dev.sh` trước. Và `dotnet
run` đẻ tiến trình con, nên giết tiến trình cha là chưa đủ — `stop-dev.sh` tìm
theo cổng đang nghe.

## Kiểm thử: 33 đơn vị + 27 đầu-cuối

Kiểm thử đơn vị nhắm vào chỗ dễ sai mà khó thấy: luật đối chiếu kế hoạch, luật
tiền tệ, luật kiểm tra đầu vào.

`scripts-smoke.sh` chạy trên hạ tầng **thật** — Keycloak thật, Postgres thật,
RabbitMQ thật — và mỗi bài kiểm chứng minh một lớp bảo mật thật sự chặn: không
token thì 401, sai audience thì 401, người xem mà ghi thì 403, gửi lại cùng
khoá thì không tạo thêm bản ghi, `createdBy` gửi trong JSON thì bị bỏ qua.

Đã cân nhắc dùng Testcontainers để viết kiểm thử tích hợp bằng C#, nhưng bỏ:
nó dựng lại đúng những container đang chạy sẵn, chạy chậm hơn nhiều, mà vẫn
kiểm ít hơn script hiện tại. Khi nào cần chạy trên máy dựng tự động thì quay
lại chuyện này.
