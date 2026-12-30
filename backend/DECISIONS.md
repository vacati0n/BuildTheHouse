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

## Một nơi phát token, hai đường đăng nhập

> Mục này thay cho quyết định "Keycloak chứ không tự viết phần đăng nhập" bên
> dưới. Mục cũ giữ lại nguyên văn vì hai lý do: container Keycloak **vẫn đang
> chạy** cho app web Next.js, và ba cái bẫy chép trong đó vẫn đúng với ai phải
> sửa realm.

Chủ dự án bỏ Keycloak khỏi backend .NET và thay bằng hai đường đăng nhập song
song: tài khoản Microsoft (Entra ID) và email + mật khẩu (ASP.NET Core
Identity). Thiết kế đã chốt:

```
"Đăng nhập bằng Microsoft" ─► Entra ID ─┐
                                        ▼
email + mật khẩu ─────────► XayNha.Identity.Api (8003) ─► JWT của app
                                                              │
                                        Expenses / Planning kiểm token này
```

**Identity.Api là nơi DUY NHẤT phát token.** Entra không cấp token cho
Expenses hay Planning; nó chỉ trả lời một câu — *người đang gõ cửa là ai* — rồi
Identity.Api đổi câu trả lời đó thành token của app.

Ba lý do, theo thứ tự quan trọng:

1. **Hai issuer là hai nhánh kiểm tra, và một nhánh sót là một lỗ.** Để Entra
   và Identity cùng phát token thì mỗi service phải chấp nhận hai người cấp,
   hai bộ khoá, hai cách gói vai trò. Mã kiểm token là chỗ mà sai thì không ai
   nhìn thấy: một token lọt qua trông y hệt một token hợp lệ.

2. **Vai trò phải nằm trong database của app.** App role của Entra gán cho cặp
   (người dùng, ứng dụng) nên không có chỗ nhét "của nhà nào", và mỗi app
   registration chỉ chứa được **700 định nghĩa quyền** — khoảng 350 gia chủ là
   hết chỗ. Chi tiết và nguồn: `DECISIONS-ENTRA.md` mục 4. Quan trọng hơn:
   quyền để ở nhà cung cấp danh tính thì muốn biết ai xem được sổ nào phải đi
   hỏi Microsoft, không đọc được bằng một câu SQL, và rời đi thì mang theo
   không được.

3. **Hai đường vào phải ra cùng một thứ.** Người đăng nhập bằng Microsoft và
   người đăng nhập bằng mật khẩu nhận token giống hệt nhau, nên không có đoạn
   mã nào phía sau cần biết — hay có cơ hội xử lý khác đi — họ vào bằng đường
   nào.

**Đường Entra mặc định TẮT.** Ba biến môi trường để trống thì service vẫn chạy
đầy đủ bằng email + mật khẩu; đó là trạng thái hiện nay vì chưa có tenant
Azure. Nhưng khai **nửa vời** thì service cố ý không khởi động: một cấu hình có
ClientId mà thiếu ClientSecret nghĩa là ai đó tưởng đường Microsoft đã bật,
trong khi nó im lặng không hoạt động. Đó là lớp options duy nhất trong dự án
không đánh `[Required]` lên từng trường, và đây là lý do.

## Refresh token: xoay vòng, và huỷ cả chuỗi khi bị tái dụng

Mỗi refresh token dùng được **đúng một lần**. Dùng xong nó chết, một token mới
cùng chuỗi ra đời.

Nếu một token đã chết lại được trình ra, nghĩa là có hai bên cùng cầm nó —
người thật và kẻ trộm — mà không có cách nào biết bên nào đang gõ cửa. Nên huỷ
**cả chuỗi**: người thật phải đăng nhập lại (phiền một lần), kẻ trộm mất sạch.

Không có bước này thì một refresh token bị đánh cắp sống tới tận ngày hết hạn,
và không ai — kể cả chủ tài khoản — nhìn thấy gì bất thường.

Hai chi tiết dễ bỏ sót, cả hai đều đã có bài kiểm thử:

- **Bảng chỉ giữ băm SHA-256, không giữ token.** Refresh token là 32 byte ngẫu
  nhiên nên không có gì để đoán — SHA-256 là đủ, không cần hàm băm chậm như
  với mật khẩu người tự nghĩ ra. Điều quan trọng là bảng lộ ra thì kẻ đọc được
  cũng không đăng nhập thay ai được.
- **Bước đánh dấu "đã dùng" chạy bằng một câu `UPDATE` có điều kiện**, không
  phải đọc-rồi-ghi. Hai request mang cùng một token đến cùng lúc thì chỉ một
  câu lệnh đổi được dòng; câu thua cuộc nhận 0 dòng và được xử lý như tái dụng.
  Làm theo kiểu đọc-rồi-ghi thì cả hai cùng thấy chưa ai dùng, và chuỗi bị
  tách làm đôi — đúng cái lỗ mà việc phát hiện tái dụng định bịt.

## Ký bằng RSA chứ không phải HMAC

Với HMAC, khoá kiểm cũng chính là khoá ký. Nghĩa là mỗi service muốn **kiểm**
token đều phải giữ khoá **phát được** token — ba bản sao của quyền phát token
là ba chỗ để mất nó.

Với RSA, Identity.Api giữ khoá riêng, còn Expenses và Planning chỉ lấy khoá
công khai qua `/.well-known/jwks.json`. Kéo theo một lợi ích thực tế: xoay
khoá chỉ cần khởi động lại một service chứ không phải ba.

Mã khoá (`kid`) **tính ra** theo RFC 7638 chứ không đặt tay. Đặt tay thì ngày
xoay khoá mà quên đổi `kid`, các service vẫn lấy được khoá cũ theo `kid` và từ
chối mọi token mới — triệu chứng là "tự nhiên cả nhà không ai đăng nhập được",
mà nhật ký chỉ nói `signature validation failed`.

Thiếu khoá riêng thì service **không khởi động**. Cám dỗ ở đây là tự sinh một
khoá khi thiếu cấu hình: service chạy lên, mọi thứ xanh, và mỗi lần khởi động
lại là toàn bộ token đang sống chết sạch — mà không ai hiểu vì sao.

## Tài khoản đầu tiên thành chủ nhà

Tài khoản **đầu tiên** đăng ký vào hệ thống trống tự nhận vai trò `owner`; mọi
tài khoản sau đó không có vai trò nào cho tới khi chủ nhà gán.

Hai cách còn lại đều tệ hơn: cho mọi người tự đăng ký thành chủ nhà thì ai
biết địa chỉ cũng xem được sổ chi; bắt sửa tay trong `psql` thì người ta sẽ
sửa tay cả những lần sau nữa.

Chỗ chưa chặt, nói thẳng: việc đếm "đã có bao nhiêu người" và việc gán vai trò
không nằm trong cùng một giao dịch. Hai người đăng ký đúng cùng một khoảnh
khắc trên một hệ thống trống thì về lý thuyết cả hai cùng thành chủ nhà. Cửa
sổ đó dài vài mili giây và chỉ tồn tại đúng một lần trong đời hệ thống, lúc
cài đặt, nên chưa đáng đổi lấy một giao dịch bao quanh đường đăng ký — nhưng
nó có thật và ghi ở đây để không ai tưởng là đã xử lý.

## Keycloak chứ không tự viết phần đăng nhập

> **Hết hiệu lực với backend .NET** kể từ khi có `XayNha.Identity.Api`. Giữ
> nguyên vì app web Next.js vẫn đang dùng Keycloak, và ba cái bẫy chép dưới
> đây vẫn đúng với ai phải sửa realm.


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

> Phần dưới đây viết cho thời Keycloak. Nguyên tắc không đổi và
> `ValidateAudience = true` vẫn còn nguyên, nhưng **một chi tiết đã khác**:
> Identity.Api phát một token mang cả ba audience, nên token dùng ở Expenses
> cũng dùng được ở Planning, và tài khoản máy `planning-worker` không còn tồn
> tại. Xem mục "Chỗ còn hở" cuối tài liệu này.


Mặc định Keycloak không đặt tên API vào `aud` của token. Nếu API không kiểm
`aud`, thì **bất kỳ token nào do realm cấp cũng mở được nó** — kể cả token của
một ứng dụng khác trong cùng realm, do một người chỉ có quyền ở ứng dụng đó.

Nên mỗi API có một client riêng, mỗi client xin đúng audience nó cần, và
`ValidateAudience = true`. Tài khoản máy `planning-worker` chỉ xin audience của
Expenses: nó không có việc gì ở Planning API, và token của nó gọi sang đó là
401. Đây là quyền tối thiểu, kiểm được bằng một dòng lệnh.

## Vai trò ra claim phẳng, và vì sao lớp dịch bị xoá hẳn

Keycloak nhét vai trò vào `realm_access.roles` — một chuỗi JSON lồng. ASP.NET
Core tìm vai trò ở claim phẳng. Vì vậy từng có một
`RealmRolesClaimsTransformation` dịch giữa đường.

Token của Identity.Api ghi vai trò thẳng vào claim `roles` dạng **mảng phẳng**,
nên lớp dịch đó không còn việc gì và đã bị **xoá hẳn**, không để lại dưới dạng
mã chết. Một `IClaimsTransformation` không bao giờ tìm thấy claim nào là một
thứ trông như đang bảo vệ cái gì đó — và lần sau có người đọc mã sẽ tin là nó
đang bảo vệ thật.

Cái bẫy chuyển sang chỗ khác, nên ghi lại: phần phát token **phải luôn ghi ra
mảng**, kể cả khi chỉ có một vai trò. Nhiều thư viện tự "gọn hoá" mảng một
phần tử thành chuỗi; lúc đó bên kiểm đọc được một vai trò tên là `["owner"]`,
và chủ nhà bị 403 trên chính sổ chi của mình. Có một bài kiểm thử riêng cho
đúng trường hợp một-vai-trò.

Chỗ nguy hiểm cũ vẫn còn nguyên: nếu ai đó "sửa" một lỗi 403 bằng cách bỏ luôn
yêu cầu vai trò, hệ thống sẽ chạy mượt mà và trông như đang phân quyền, trong
khi nó chưa từng phân quyền.

## Dung sai đồng hồ 30 giây, không phải 5 phút

`ClockSkew` mặc định của .NET là 5 phút — dài hơn cả đời access token ở đây.
Nghĩa là mặc định cho phép dùng token đã hết hạn thêm một quãng dài bằng chính
vòng đời của nó.

Con số 30 giây được ghim bằng một bài kiểm thử có hai trường hợp: 20 giây sau
khi hết hạn thì còn qua, 90 giây thì hết cửa. Đã thử trả nó về mặc định 5 phút
và bài kiểm thử đỏ ngay — nếu không thì nó chỉ là một con số trông có vẻ cẩn
thận.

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


## Chỗ còn hở — ghi để không ai tưởng là đã xong

Phần này nói về `XayNha.Identity.Api`. Chia làm hai nhóm, vì hai nhóm đó đáng
lo khác nhau.

### Khai thác được thật

**Không còn đường nào lấy token cho vai trò `service-planning`.** Thời Keycloak
có client `planning-worker` dùng client credentials. Identity.Api chưa có cơ
chế tương đương, nên vai trò đó hiện là một dòng trong bảng `roles` mà không ai
nhận được. Hôm nay chưa hỏng gì — Planning nói chuyện với Expenses qua RabbitMQ
chứ không qua HTTP — nhưng ngày cần một lệnh gọi máy-sang-máy thì người viết sẽ
tìm một lối tắt, và lối tắt ở chỗ này nghĩa là một endpoint không kiểm gì cả.

**Một token mở được cả ba service.** Token mang cả ba `aud`, nên quyền tối
thiểu theo từng service đã mất so với thời Keycloak. Ở app một-gia-chủ thì ba
service cùng một vòng tin cậy nên chưa phải lỗ thật, nhưng nó sẽ là lỗ thật
ngay khi có service thứ tư ít được tin hơn.

### Làm chưa chặt

**Đăng ký và khoá tài khoản đều để lộ email nào đã có tài khoản.** Đăng ký
trùng email trả "Email này đã có tài khoản"; đăng nhập sai năm lần trả 423 chứ
không phải 401. Giấu cả hai đi thì người dùng thật không hiểu chuyện gì đang
xảy ra. Đổi lại, dò hàng loạt vẫn đắt: mỗi email tốn năm request và bị giới hạn
10 lần/phút theo IP.

**Chưa có xác minh email.** `RequireConfirmedAccount = false` vì service này
chưa nối SMTP. Bật lên mà không có đường gửi thư là khoá cửa rồi vứt chìa.
Nghĩa là hiện ai cũng đăng ký được bằng một email không phải của mình.

**Chưa có đường đổi mật khẩu và quên mật khẩu.** Keycloak có sẵn hai luồng đó;
Identity.Api thì chưa. Cùng gốc với mục trên: cả hai cần gửi được email.

**Đường Entra chưa chạy thử lần nào với Microsoft thật**, vì chưa có tenant
Azure. Phần kiểm thử chỉ chứng minh được rằng khi ba biến môi trường để trống
thì service chạy bình thường và đường đó tắt hẳn. Luồng tạo tài khoản, liên kết
`user_logins` và đổi lấy token của app là mã **chưa từng chạy**.

**Endpoint kết thúc đăng nhập Microsoft trả token trong thân JSON của một lần
điều hướng trình duyệt.** Nó không đặt token lên URL (chỗ token nằm lại trong
lịch sử trình duyệt và nhật ký proxy), nhưng cũng chưa phải hình dạng dùng được
cho web thật. Việc nối web là đợt sau, và lúc đó phần này phải thiết kế lại —
nhiều khả năng là refresh token đặt vào cookie `HttpOnly`.
