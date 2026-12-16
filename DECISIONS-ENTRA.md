# Bỏ Keycloak, chuyển sang danh tính của Microsoft?

Tài liệu nghiên cứu, không phải tài liệu chuyển đổi. Đợt này **không đổi gì
trong đường đăng nhập đang chạy**: Keycloak còn nguyên, 53 bài kiểm thử
đầu-cuối còn nguyên, `lib/oidc.ts` không bị chạm vào một dòng.

Mọi con số tiền trong đây đều tra ngày **16/12/2026**, có đường dẫn nguồn.
Giá của Microsoft đổi liên tục; đọc lại tài liệu này sau sáu tháng thì phải
tra lại, đừng tin số cũ.

Tỷ giá dùng xuyên suốt: **26.036 VNĐ/USD** (`open.er-api.com/v6/latest/USD`
và `exchangerate-api.com`, cùng cho một con số ngày 16/12/2026). Đây là tỷ giá
liên ngân hàng; tỷ giá thẻ khi Azure trừ tiền thường cao hơn 1–3%.

---

## 1. Khuyến nghị, một câu

**Ở lại Keycloak cho tới khi có gia chủ thứ hai thật sự trả tiền; lúc đó hãy
chuyển sang Entra External ID** — không phải vì Keycloak tốt hơn, mà vì việc
đổi nhà cung cấp danh tính là phần rẻ nhất của việc bán SaaS (ước lượng
**3–6 ngày công**) trong khi phần tách dữ liệu theo từng gia chủ là phần đắt
nhất (**36–58 ngày công**, mục 5), và làm cái rẻ trước thì chỉ tạo ra một
luồng đăng nhập không ai dùng cộng với một hồ sơ chuyển dữ liệu ra nước ngoài
phải nộp cho Bộ Công an.

Nói thẳng cái bất ngờ: **về tiền thì Entra thắng tuyệt đối ở cả ba mốc, vì nó
miễn phí tới 50.000 người dùng/tháng.** Nếu quyết định chỉ dựa vào hoá đơn thì
câu trả lời là chuyển, và chuyển ngay. Lý do khuyên ở lại nằm ở chỗ khác: thứ
tự công việc, và một ràng buộc pháp lý Việt Nam chưa ai gỡ được (mục 8).

---

## 2. Tiền

### 2.1 Giá Entra External ID — số thật, lấy từ đâu

Trang `azure.microsoft.com/pricing/...` và
`microsoft.com/security/pricing/microsoft-entra-external-id` **hiển thị giá
bằng JavaScript**; tải về chỉ ra `$-`. Đã thử, không đọc được số. Nên số dưới
đây lấy thẳng từ **Azure Retail Prices API** — API công khai chính thức của
Microsoft, cùng nguồn dữ liệu nuôi trang giá. Lệnh tái lập được:

```
curl "https://prices.azure.com/api/retail/prices?\$filter=contains(productName,'External ID')"
```

Tài liệu API: <https://learn.microsoft.com/en-us/rest/api/cost-management/retail-prices/azure-retail-prices>

| Meter | Bậc | Giá | Đơn vị | Có hiệu lực từ |
|---|---|---|---|---|
| **Basic Monthly Active Users** | 0 – 50.000 | **0,00 USD** | /MAU/tháng | 2025-07-01 |
| **Basic Monthly Active Users** | từ 50.000 trở lên | **0,03 USD** | /MAU/tháng | 2025-07-01 |
| Core Monthly Active Users | 0 – 50.000 | 0,00 USD | /MAU/tháng | 2025-05-01 |
| Core Monthly Active Users | từ 50.000 trở lên | 0,01625 USD | /MAU/tháng | 2025-05-01 |
| Go-Local Add-on | — | 0,02 USD | /MAU/tháng | 2025-09-01 |
| M2M Authentication Token | — | 0,001 USD | /token | 2025-11-01 |
| Phone Authentication (SMS) — Low / Mid-Low / Mid-High / High Cost | — | 0,03 / 0,07 / 0,15 / 0,35 USD | /lần gửi | 2024-11-01 |

⚠️ **Chỗ tôi không chắc:** API trả về **hai** meter MAU, `Basic` (0,03) và
`Core` (0,01625), với ngày hiệu lực lệch nhau hai tháng. Tài liệu Microsoft
chỉ nói về **"basic MAU billing model"** và gọi tên bậc là **Basic**
(<https://learn.microsoft.com/en-us/entra/external-id/external-identities-pricing>,
cập nhật 19/06/2026). Suy đoán hợp lý nhất: `Core` là tên cũ đang được thay
bằng `Basic`. **Tôi không xác minh được.** Điều đó không ảnh hưởng tới quyết
định vì cả hai bậc đều **miễn phí dưới 50.000 MAU**, nhưng nếu có ngày vượt
mốc đó thì phải hỏi lại — chênh lệch là gần gấp đôi.

**MAU là gì, theo đúng chữ của Microsoft:** *"the count of unique external
users who authenticate to your tenants within a calendar month"* — số người
dùng ngoài **khác nhau** có xác thực trong một tháng dương lịch. Một người
đăng nhập 50 lần trong tháng vẫn là 1 MAU. Người đăng ký rồi không vào nữa
thì **không** tính. Nguồn: trang trên.

### 2.2 Ba mốc, quy ra tiền Việt

Giả định: mỗi gia chủ là một người, có đăng nhập ít nhất một lần trong tháng.
Chưa bật MFA qua SMS, chưa dùng Go-Local, chưa có M2M.

| Số gia chủ hoạt động/tháng | MAU | Entra External ID | Quy ra VNĐ |
|---|---|---|---|
| **100** | 100 | **0,00 USD** | **0 đ** |
| **1.000** | 1.000 | **0,00 USD** | **0 đ** |
| **10.000** | 10.000 | **0,00 USD** | **0 đ** |
| *(để tham chiếu)* 50.000 | 50.000 | 0,00 USD | 0 đ |
| *(để tham chiếu)* 100.000 | 100.000 | 1.500,00 USD | ≈ 39,05 triệu đ |

Không phải tôi lười: **cả ba mốc bạn hỏi đều nằm gọn trong bậc miễn phí.**
Mốc 10.000 còn cách trần tới năm lần. Nếu app này đạt 50.000 gia chủ hoạt
động mỗi tháng thì tiền danh tính không còn là vấn đề đáng bàn trong cuộc họp
nào nữa.

Đồng nghĩa: **ở mọi quy mô thực tế của dự án này, chi phí giấy phép danh tính
của Microsoft bằng không.** Chi phí thật nằm ở chỗ khác — công làm, ràng buộc
pháp lý, và cái giá của việc rời đi. Ba thứ đó là nội dung còn lại của tài
liệu.

### 2.3 Đăng nhập bằng Google / Facebook có tính thêm tiền không — **Không**

Tài liệu billing của Microsoft nêu đúng kịch bản này làm ví dụ số 1:

> *"A consumer-facing app registered in an external tenant has 10,000 users
> who sign in using email and password **or social identity providers**. No
> premium add-ons are enabled. … Result: **No cost if MAU usage is within free
> limits**."*

Nguồn: <https://learn.microsoft.com/en-us/entra/external-id/external-identities-pricing>
(tra 16/12/2026).

Tenant ngoài hỗ trợ **Google, Facebook, Apple** federation cho cả đăng nhập và
đăng ký, không phải add-on.
Nguồn: <https://learn.microsoft.com/en-us/entra/external-id/customers/concept-supported-features-customers>
(cập nhật 18/11/2026).

Đây là một điểm hơn Keycloak đáng kể về công: Keycloak cũng nối được Google,
nhưng bạn phải tự cấu hình, tự trông, và tự chịu khi Google đổi cái gì đó.

### 2.4 MFA, khôi phục mật khẩu, chống bot — nằm ở bậc nào

| Thứ | Có trong bậc miễn phí? | Ghi chú |
|---|---|---|
| **Email one-time passcode** (đăng ký, đăng nhập, đặt lại mật khẩu, MFA) | **Có**, không tính thêm | Đây là đường mặc định của External ID |
| **Đặt lại mật khẩu tự phục vụ (SSPR)** | **Có** | Qua email OTP hoặc SMS |
| **TOTP** (Google Authenticator, Authy) | **Có**, không tính thêm | Chỉ làm yếu tố thứ hai |
| **Passkey / FIDO2** | **Có** | |
| **MFA qua SMS** | **Tính tiền riêng** | 0,03–0,35 USD **mỗi lần gửi**, theo nhóm quốc gia |
| **Conditional Access** (để bật MFA) | Có, nhưng **rất hạn chế** ở tenant ngoài | Chỉ: chặn truy cập, bắt MFA, bắt đặt lại mật khẩu. Gán thì chỉ "tất cả người dùng" trừ một số |
| **Microsoft Entra ID Protection** (phát hiện rủi ro, đăng nhập bất thường) | **KHÔNG hỗ trợ ở tenant ngoài** | Nguyên văn tài liệu: *"Not supported."* |
| **CAPTCHA / chống bot lúc đăng ký** | **Không có sẵn** | Phải nối bên thứ ba (Arkose Labs, HUMAN Security) hoặc WAF (Cloudflare, Akamai) |

Nguồn mục này: <https://learn.microsoft.com/en-us/entra/external-id/customers/concept-supported-features-customers>
(cập nhật 18/11/2026, tra 16/12/2026).

**Hai chỗ đáng lo, nói thẳng:**

1. **Không có ID Protection ở tenant ngoài.** Nghĩa là không có phát hiện
   "đăng nhập từ IP lạ", "tài khoản có dấu hiệu bị chiếm". Đây là thứ nhiều
   người tưởng mua Microsoft là có. Không có.
2. **Không có CAPTCHA sẵn.** Trang đăng ký mở cho cả Internet mà không có
   chống bot là một lời mời. Keycloak có reCAPTCHA cắm sẵn trong luồng đăng
   ký. Nếu đổi sang Entra thì chống bot thành một việc phải tự lo, và nhiều
   khả năng là một hoá đơn nữa (Cloudflare hoặc Arkose).
   ⚠️ Microsoft có đang thêm CAPTCHA chống bot cho MFA qua SMS/voice
   (thông báo MC1518029 / MC1551151), nhưng các nguồn lệch nhau về ngày triển
   khai và **không nguồn nào xác nhận nó áp cho đăng ký ở tenant ngoài**.

### 2.5 So với tự nuôi Keycloak

Không có cách so sánh nào vừa trung thực vừa gọn, vì phần lớn chi phí của tự
nuôi là **công người**, mà công người thì không có hoá đơn.

**Phần có hoá đơn.** Một máy ảo đủ chạy Keycloak + Postgres: Azure
`Standard_B2s` (2 vCPU, 4 GB) ở vùng Southeast Asia = **0,0528 USD/giờ**
(Azure Retail Prices API, tra 16/12/2026) → 730 giờ = **38,54 USD/tháng ≈
1,00 triệu đ/tháng**. VPS trong nước thường rẻ hơn; tôi **không tra được biểu
giá công khai đáng dẫn của nhà cung cấp VN nào**, nên không bịa số.

Nhưng con số đó **không phải chi phí tăng thêm của Keycloak**, vì app đằng nào
cũng cần một máy. Chi phí tăng thêm thật của Keycloak là: thêm RAM cho JVM,
thêm một Postgres, thêm một thứ nữa phải sao lưu.

**Phần không có hoá đơn, và là phần lớn.** Ước lượng của tôi, ghi rõ là ước
lượng:

| Việc | Giờ/tháng |
|---|---|
| Theo dõi và vá phiên bản Keycloak (ra bản mới gần như hằng tháng, có CVE) | 2–4 |
| Sao lưu, thử khôi phục, kiểm tra còn chạy | 1–2 |
| Xử lý sự cố khi hỏng (biên độ rộng, có tháng bằng 0) | 1–4 |

→ **4–10 giờ/tháng**. Ở mức 300.000 đ/giờ thì là **1,2–3,0 triệu đ/tháng**.

**Bảng tổng, ba mốc:**

| | 100 gia chủ | 1.000 | 10.000 |
|---|---|---|---|
| **Entra External ID** — giấy phép | 0 đ | 0 đ | 0 đ |
| **Entra** — công trông | gần 0 | gần 0 | gần 0 |
| **Keycloak** — hạ tầng tăng thêm | ~0,5 triệu | ~1,0 triệu | ~2–4 triệu (cần dư thừa, không được chết) |
| **Keycloak** — công người | 1,2–3,0 triệu | 1,2–3,0 triệu | 2–5 triệu (phải có người trực) |
| **Chênh lệch/tháng** | **~1,7–3,5 tr nghiêng về Entra** | **~2,2–4,0 tr** | **~4–9 tr** |

Nhìn bảng này thì Entra thắng rõ, và thắng rộng hơn khi quy mô lớn lên. **Ở
mốc 10.000 gia chủ, tự nuôi Keycloak là một quyết định tốn khoảng 50–110 triệu
đồng mỗi năm để đổi lấy quyền tự quyết.** Có thể đáng. Nhưng phải biết là mình
đang mua cái gì bằng tiền gì.

⚠️ **Chỗ bảng này nói dối một chút:** nó giả định Keycloak ở quy mô 10.000
người cần dư thừa và người trực. Thực tế một Keycloak được cấu hình tử tế chạy
10.000 MAU trên một máy nhỏ không hề vất vả — MAU không phải request/giây. Nếu
bạn chấp nhận rằng mất đăng nhập vài tiếng là chuyện sống được, con số
Keycloak co lại đáng kể. Tôi để mức cao vì **bán cho người lạ thì không được
chấp nhận điều đó**, còn xây nhà mình thì được.

---

## 3. Kết luận "Entra External ID chứ không phải Entra ID" — đúng, và có dẫn chứng

Chủ dự án chốt đúng. Dẫn chứng từ chính tài liệu Microsoft
(<https://learn.microsoft.com/en-us/entra/external-id/customers/concept-supported-features-customers>,
cập nhật 18/11/2026):

- Tenant **workforce** là *"for your employees, internal business apps, and
  other organizational resources"*.
- Tenant **external** là *"exclusively for External ID scenarios where you
  want to publish apps to consumers or business customers"*.
- Và riêng với tenant ngoài, tài liệu nói thẳng về việc mời người: *"You can
  invite external users **for administrative purposes only**. You can't use
  this feature to invite customers to sign in to your apps."* — tức là khách
  hàng **phải** vào bằng đường tự đăng ký, đúng mô hình gia chủ tự tải app về
  dùng.

Tôi **không tìm thấy** lựa chọn Microsoft nào phù hợp hơn cho bài toán này.
Azure AD B2C là tên cũ của chính sản phẩm này và không còn nhận tenant mới.
Entra ID (workforce) sai đối tượng: nó tính tiền theo giấy phép người dùng
nội bộ, và mô hình mời–chấp nhận không hợp với người dân tải app về.

---

## 4. Ánh xạ `owner` / `viewer` — chỗ đáng xem kỹ nhất

### 4.1 Hai bên khác nhau ở đâu

| | Keycloak (hiện tại) | Entra External ID |
|---|---|---|
| Tên khái niệm | realm role | **app role** |
| Nằm trong token nào | **access token** | **ID token** |
| Đường tới claim | `realm_access.roles[]` | `roles[]` — mảng phẳng |
| Nơi tạo | Realm → Realm roles | App registration → App roles |
| Nơi gán cho người | Users → Role mapping | **Enterprise applications** → Users and groups |
| Gán cho nhóm | Có, trong giao diện | **Có, nhưng CHỈ qua Microsoft Graph** |
| Phân biệt hoa thường | có | có |

Nguồn: <https://learn.microsoft.com/en-us/entra/external-id/customers/how-to-use-app-roles-customers>
(cập nhật 17/04/2026) và
<https://learn.microsoft.com/en-us/entra/external-id/customers/reference-group-app-roles-support>
(cập nhật 06/02/2026).

### 4.2 Phải đổi gì trong `lib/auth.ts` — **không gì cả**

Đây là kết quả dễ chịu nhất của cả nghiên cứu, và nó là tiền lãi của một quyết
định cũ.

`mapRealmRoles()` trong `lib/auth.ts` nhận `string[]` và trả `Role | null`. Nó
**không biết và không cần biết** mảng đó đến từ realm role hay app role. Entra
cũng cho ra một mảng chuỗi. Nên ở giai đoạn một-nhà, hàm đó **dùng lại nguyên
xi**, kể cả quy tắc "không có vai trò thì không vào được".

Thứ phải đổi nằm ở chỗ **móc mảng ra khỏi token**, và chỗ đó là
`lib/oidc.ts#readClaims`, không phải `lib/auth.ts`:

```ts
// Keycloak — lib/oidc.ts
payload.realm_access?.roles ?? []        // đọc từ ACCESS token

// Entra — lib/entra.ts
payload.roles ?? []                      // đọc từ ID token
```

Một dòng. Nhưng là một dòng mà **nếu chép nhầm thì không ai vào được app, còn
trên portal thì nhìn vẫn đúng** — nên bản mẫu có hẳn một bài kiểm thử tên là
*"KHÔNG đọc nhầm `realm_access.roles` kiểu Keycloak"* để nó đỏ ngay tại máy
thay vì đỏ trên mặt người dùng.

**Ba cái bẫy khác, đều đã dựng bài kiểm thử:**

1. **Access token của Entra không phải chỗ để đọc vai trò.** Xin scope
   `openid profile email` thì access token nhận về là token dành cho Microsoft
   Graph, không phải cho app này. Đọc vai trò trong đó là đọc nhầm chỗ.
2. **Phải xin `offline_access` mới có refresh token.** Keycloak phát mặc định,
   Entra thì không. Quên là phiên chết sau ~60–90 phút, triệu chứng là "tự
   nhiên bị đá ra sau một tiếng".
3. **`Owner` không phải `owner`.** Giao diện tạo app role có ô *Display name*
   (cho viết hoa, cho dấu cách) ngay cạnh ô *Value* (thứ thật sự vào token).
   Đặt nhầm thì mọi người bị chặn với thông báo "không có vai trò".

### 4.3 Và vì sao cách này **sai** ngay khi có gia chủ thứ hai

Đây là phần quan trọng hơn phần trên.

App role của Entra gán cho cặp **(người dùng, ứng dụng)**. Nó không có chỗ nào
để nhét "của dự án nào". Khi bán cho nhiều nhà, câu hỏi đổi từ *"người này là
chủ hay khách"* thành *"người này là chủ **của nhà nào**"* — và app role không
trả lời được câu đó.

Muốn ép thì phải sinh một app role cho mỗi dự án (`owner:proj_abc`,
`viewer:proj_abc`). Đó là ngõ cụt, và chứng minh được bằng con số:

- **Giới hạn cứng 700 định nghĩa quyền** cho mỗi application/service principal
  (appRoles dùng chung hạn mức với delegated scope). **350 gia chủ là hết
  chỗ.** Nguồn:
  <https://learn.microsoft.com/en-us/entra/identity-platform/howto-add-app-roles-in-apps>,
  mục *App role limits*, cập nhật 05/12/2026.
- Mỗi lần gia chủ bấm "Tạo dự án" thành một lần ghi vào app registration qua
  Graph — một thao tác quản trị nằm trong đường người dùng bấm nút.
- Token phình theo số dự án.
- Và tệ nhất: **quyền của app nằm ở nhà cung cấp danh tính.** Muốn biết ai xem
  được sổ nào phải đi hỏi Microsoft, không đọc được bằng một câu SQL. Rời đi
  thì mang theo không được.

Thêm một dòng trong bảng hỗ trợ của tenant ngoài, đáng để ý:

> | Scale up to 50,000 users and 50,000 groups | **Not currently available** |
> | Add 50,000 users to at least two groups | **Not currently available** |

Nguồn: trang `reference-group-app-roles-support` ở trên. Tức là ngay cả mô
hình nhóm cũng chưa được bảo đảm ở quy mô mà bậc miễn phí cho phép.

**Kết luận: ở giai đoạn nhiều gia chủ, vai trò phải nằm trong database của
app.** Entra chỉ còn trả lời một câu duy nhất: *"người đang gõ cửa là ai"*
(`sub` của ID token). Còn *"được làm gì với nhà nào"* là việc của một bảng
`Membership` mà app tự giữ.

**Và kết luận đó không phụ thuộc vào việc chọn Microsoft.** Keycloak y hệt:
realm role cũng phẳng, cũng không có chỗ cho "của dự án nào". Nghĩa là công
chuyển vai trò vào DB **phải làm dù ở lại hay ra đi** — nó thuộc về phần tách
dữ liệu (mục 5), không thuộc phần đổi đăng nhập. Hai việc này rất hay bị gộp
khi ước lượng, và đó là lý do con số ước lượng thường hụt.

Hình dạng đề xuất nằm trong `lib/entra-roles.ts`, phần chú thích "CHẶNG 2",
kèm hai model Prisma `Account` và `Membership` viết sẵn (chưa thêm vào schema).

---

## 5. Tách dữ liệu theo từng gia chủ — ước lượng công

**Đây là phần đắt nhất của cả việc bán SaaS, và nó không dính gì tới việc chọn
nhà cung cấp danh tính.** Tách riêng ra đây vì hai việc khác nhau một bậc về
quy mô.

### 5.1 Hiện trạng, đo bằng con số

Đếm trên cây mã, ngày 16/12/2026:

| Đo cái gì | Số |
|---|---|
| Model trong `prisma/schema.prisma` | **15** |
| Model cần thêm `projectId` | **13** (tất cả trừ `AuthSession` và `Project`) |
| Lời gọi `prisma.<model>.<op>` trong `app/` + `lib/` | **117** |
| … trong đó không phải `authSession` (tức là phải lọc theo chủ) | **101** |
| Lời gọi trong `scripts/` + `prisma/` (seed, backup, perf) | **35** |
| File đụng database | **21** |
| Server Action | **33** |
| Ràng buộc `@unique` toàn cục sẽ vỡ | **4** |
| Dòng mã trong các file đụng DB | 2.673 |
| Tổng dòng `app/` + `lib/` + `components/` | 14.634 |
| Bài kiểm thử phải chỉnh lại hoặc thêm | 216 unit + 53 e2e |

Bốn ràng buộc `@unique` vỡ, dẫn thẳng từ `prisma/schema.prisma`:

```
CategoryGroup.code  @unique   → @@unique([projectId, code])
Item.code           @unique   → @@unique([projectId, code])
Vendor.name         @unique   → @@unique([projectId, name])
KeywordRule.keyword @unique   → @@unique([projectId, keyword])
```

(`ShareLink.token @unique` giữ nguyên — token ngẫu nhiên, duy nhất toàn cục là
đúng.)

Cái này đáng dừng lại một giây: hiện giờ **hai gia chủ không thể cùng có một
nhà cung cấp tên "Anh Tuấn"**, và cũng không thể cùng có hạng mục mã `MONG`.
Không phải lỗi — schema được viết cho đúng một ngôi nhà, và nó làm đúng việc
đó. Nhưng nó có nghĩa là đây không phải chuyện "thêm một cột": đây là chuyện
**mọi khái niệm trong mô hình dữ liệu đều phải mọc thêm một chiều**.

### 5.2 Chia việc và ước lượng

Đơn vị: **ngày công của một người đã quen cây mã này**. Khoảng rộng vì phần
lớn rủi ro nằm ở chỗ chưa nhìn thấy.

| # | Việc | Ngày | Vì sao chừng đó |
|---|---|---|---|
| A | **Schema**: thêm `projectId` vào 13 model, đổi 4 `@unique` thành `@@unique` ghép, thêm `Account` + `Membership`, thêm index | 3–5 | Bản thân việc sửa schema nhanh; phần lâu là nghĩ cho đúng về `onDelete` và về việc một `Expense` giờ phải nhất quán với `Item` cùng dự án |
| B | **Rời SQLite sang Postgres** | 4–7 | SQLite một file là một dự án; nhiều gia chủ thì ghi đồng thời và sao lưu từng phần đều thành vấn đề. Có thể hoãn, nhưng hoãn thì làm lại B sau khi đã làm C–F — đắt hơn |
| C | **Tầng truy vấn**: 101 lời gọi phải lọc theo `projectId` | 8–15 | Không phải sửa máy móc 101 lần. Phần lớn công là **dựng một chốt chặn** để không thể quên — Prisma extension hoặc một `db(projectId)` bọc ngoài. Làm bằng tay thì nhanh hơn, và sẽ quên, và chỗ quên là chỗ gia chủ A đọc được sổ gia chủ B |
| D | **33 Server Action**: `requireOwner()` → `requireOwner(projectId)` | 5–8 | Mỗi action phải lấy dự án đang mở từ phiên, rồi kiểm quyền trên đúng dự án đó. Và phải kiểm cả `projectId` người dùng gửi lên — đây là chỗ IDOR cổ điển |
| E | **Giao diện**: chọn dự án, tạo dự án, mời người, màn hình "chưa có dự án nào" | 8–12 | Phần nhìn thấy được, cũng là phần dễ bị bàn đi bàn lại |
| F | **Những thứ phụ nhưng không bỏ được**: link chia sẻ theo dự án, sao lưu/khôi phục theo dự án, xuất Excel theo dự án, `AuditLog` theo dự án, `/chat` biết đang ghi cho nhà nào | 4–6 | `npm run backup` hiện xuất **toàn bộ database**. Ở chế độ nhiều nhà, đó là một vụ rò rỉ dữ liệu đóng gói sẵn |
| G | **Kiểm thử**: sửa 216 unit + 53 e2e, và **thêm một bộ mới chuyên kiểm cô lập** | 8–12 | Bộ "gia chủ A không thấy được gì của gia chủ B" là bộ quan trọng nhất và chưa tồn tại. Phải có ít nhất một bài cho mỗi bảng |
| | **Tổng** | **40–65 ngày** | ≈ **8–13 tuần** cho một người |

Không tính trong bảng trên, vì là việc khác: thanh toán và thuê bao, hoá đơn,
điều khoản sử dụng, trang quản trị cho chính bạn.

### 5.3 So với việc đổi đăng nhập

| Việc | Ngày công |
|---|---|
| **Đổi Keycloak → Entra External ID** (một nhà, giữ nguyên mọi thứ khác) | **3–6** |
| **Tách dữ liệu theo gia chủ** | **40–65** |

Tỷ lệ khoảng **1 : 10**.

Con số 3–6 ngày không phải đoán: **bản mẫu trong worktree này đã chiếm phần
lớn trong đó** — `lib/entra.ts`, `lib/entra-session.ts`, `lib/entra-roles.ts`,
ba route, 25 bài kiểm thử. Phần còn lại là dựng tenant, thử thật, và sửa những
chỗ chỉ lộ ra khi chạm vào Microsoft thật.

**Điều cần rút ra:** nếu mục tiêu là bán app cho nhiều gia chủ thì đổi nhà
cung cấp danh tính **không phải việc chặn đường**. Nó là một việc nhỏ có thể
làm bất cứ lúc nào, kể cả sau khi đã tách dữ liệu xong. Làm nó trước chỉ tạo
ra một luồng đăng nhập chưa ai dùng, cộng thêm nghĩa vụ pháp lý ở mục 8.

---

## 6. Đăng nhập trên điện thoại

Một agent khác đang dựng bản iOS + Android. Phần này là để hai bên không đâm
vào nhau.

### 6.1 Khác web ở đâu

| | Web (hiện tại) | App điện thoại |
|---|---|---|
| Nơi chạy luồng OIDC | Máy chủ Next.js | **Trình duyệt hệ thống** (ASWebAuthenticationSession trên iOS, Custom Tabs trên Android). **Không được dùng WebView** — Google và Apple đều chặn, và nó cho phép app đọc trộm mật khẩu |
| Quay về đâu | `https://.../api/auth/entra-callback` | **Custom scheme** (`msauth.vn.socongtrinh://auth`) hoặc **universal link / app link** |
| Token nằm đâu | Bảng `AuthSession`, trình duyệt chỉ giữ cookie `httpOnly` | **Keychain (iOS) / EncryptedSharedPreferences — Keystore (Android)** |
| Làm mới token | Máy chủ, có khoá chống đua | **Trên máy, bởi MSAL** |
| Bí mật client | Có thể có | **Tuyệt đối không.** App gửi tới tay người dùng là mã mở được |

### 6.2 Hai kiến trúc, phải chọn một

**(a) App điện thoại là một client OIDC riêng.** Đăng ký thêm một app
registration loại "Mobile and desktop", dùng MSAL (`MSAL.iOS` /
`MSAL.Android`), token nằm trên máy, app gọi thẳng API kèm `Authorization:
Bearer`.
→ Chuẩn mực, nhưng **bắt buộc có API kiểm chữ ký token**. Hiện `lib/oidc.ts`
cố tình *không* kiểm chữ ký, với lý do viết rõ trong chú thích: token đến
thẳng từ kênh máy-chủ-tới-máy-chủ. **Lý do đó tan biến ngay khi token đến từ
một cái điện thoại.** Phải kiểm `iss`, `aud`, `exp`, và chữ ký bằng JWKS của
Entra. Đây là việc mới, không có trong bản web.

**(b) App điện thoại mở luồng web rồi nhận lại cookie phiên.** Giữ nguyên mô
hình hiện tại, app chỉ là vỏ.
→ Ít việc hơn nhiều, nhưng ràng người dùng vào việc phải có mạng tới máy chủ
của bạn mới đăng nhập được, và "đăng xuất khỏi điện thoại" trở nên khó giải
thích.

**Khuyến nghị: (a).** Nhưng phải biết nó kéo theo một việc chưa ai tính —
**tầng kiểm chữ ký token ở phía API**, ước lượng thêm **3–5 ngày**, và nó phải
làm dù chọn Keycloak hay Entra.

### 6.3 Điểm cộng thật của Entra cho bản mobile

External ID có **Embedded native authentication** — cho phép app tự dựng màn
hình đăng ký/đăng nhập bằng giao diện riêng, không phải bật trình duyệt ra.
Keycloak không có thứ tương đương (ROPC không phải câu trả lời và đang bị khai
tử khắp nơi).

Nhưng đọc cho kỹ trước khi mừng:

- Đang ở **preview** (Native Authentication API V2). Microsoft gắn kèm
  *Supplemental Terms of Use for Microsoft Azure Previews*.
- **Không hỗ trợ đăng nhập bằng Google/Facebook** qua đường này — tài liệu ghi
  *"Social or federated identity providers: Not supported"* cho cả Embedded
  native authentication lẫn BYO UX. Muốn có Google thì vẫn phải bật trình
  duyệt.
- Không hỗ trợ TOTP, không hỗ trợ passkey.
- **ROPC: *"Not supported"*** ở tenant ngoài.

Nguồn: <https://learn.microsoft.com/en-us/entra/external-id/customers/concept-supported-features-customers>
(cập nhật 18/11/2026).

→ Thực tế: bản mobile vẫn nên đi đường trình duyệt hệ thống + MSAL. Native
auth là thứ để xem lại sau một năm, không phải thứ để xây dựng kế hoạch lên.

---

## 7. Bán hàng trong app — Apple và Google ăn bao nhiêu

Nghiên cứu chi tiết ở phần phụ lục cuối tài liệu. Phần cần cho quyết định:

**Ở Việt Nam không có lối thoát nào khỏi IAP ở bên trong app.** Mọi chương
trình mở cửa của Apple và Google (link ra ngoài, alternative billing, user
choice billing) đều **chỉ áp dụng cho Mỹ, EU/EEA, UK, Úc, Nhật, Hàn, Ấn,
Brazil, Indonesia, Nam Phi**. Việt Nam không có tên trong bất kỳ danh sách
nào. Phán quyết Epic v. Apple cũng chỉ áp cho storefront Mỹ — chính App Review
Guidelines của Apple viết *"except for the United States storefront"*.

**Mức phải trả ở VN: 15%**, với điều kiện đăng ký Apple Small Business Program
(Google tự áp 15% cho thuê bao, không cần đăng ký gì).

**Với 1.000 gia chủ × 99.000 đ/tháng:**

| Kênh | Phí/năm | Nguồn phí |
|---|---|---|
| Apple IAP, có SBP (15%) | **162,0 triệu đ** | developer.apple.com/app-store/small-business-program |
| Apple IAP, **không** SBP, năm đầu (30%) | **324,0 triệu đ** | developer.apple.com/app-store/subscriptions |
| Google Play, thuê bao (15%) | **162,0 triệu đ** | support.google.com/paymentscenter/answer/112622 |
| Bán qua web + VNPAY QR nội địa (0,5%) | **5,9 triệu đ** | biểu phí VNPAY do Nam A Bank công bố, hiệu lực 15/06/2026 |
| Bán qua web + SePay gói năm | **0,84 triệu đ** | sepay.vn/bang-gia.html |

**Chênh lệch khoảng 156 triệu đồng/năm** giữa IAP 15% và bán qua web.

**Kiến trúc kéo theo, và nó chạm vào phần đăng nhập:** bán 100% trên web, app
mobile **chỉ có màn hình đăng nhập**. Quy tắc chống dẫn dắt (anti-steering)
vẫn còn nguyên ở VN cuối 2026, nghĩa là trong app **không được** hiện giá,
không được có nút "Đăng ký trên website", không được viết "vào socongtrinh.vn
để gia hạn". Màn hình hết hạn chỉ được nói "Tài khoản của bạn đã hết hạn" và
dừng ở đó.

Apple **cho phép** gửi email/Zalo/SMS **ngoài app** về giá và link đăng ký —
đó là nguyên văn trong 3.1.3.

⚠️ **Rủi ro thật, không phải lý thuyết:** điều 3.1.3(f) của Apple cho phép app
miễn phí làm "companion" cho công cụ web trả phí, nhưng **chỉ liệt kê VoIP,
Cloud Storage, Email Services, Web Hosting**. Một app SaaS quản lý chi phí xây
nhà **không nằm trong danh sách đó**. Diễn đàn Apple Developer có ít nhất 4
chủ đề hỏi đúng câu này, và Apple **chưa bao giờ làm rõ bằng văn bản**. Thực
tế Notion, Figma, Spotify, Netflix vẫn sống tốt với mô hình chỉ-đăng-nhập —
nhưng đó là rủi ro bị reviewer từ chối, không phải sự bảo đảm.

**Rủi ro lớn hơn, ít người nói:** nếu bán qua web bằng chuyển khoản thủ công
(SePay/payOS rẻ nhất nhưng là push payment, không tự động trừ tiền), thì
**tỷ lệ khách quên gia hạn gần như chắc chắn lớn hơn 15% tiết kiệm được**.
Muốn tự động trừ tiền phải dùng tokenization của ZaloPay/MoMo/VNPAY (0,8–2,5%)
— vẫn rẻ hơn IAP nhiều, nhưng không còn là 0,07%.

---

## 8. Pháp lý Việt Nam — phần có thể lật ngược quyết định

**Tôi không phải luật sư. Mục này để bạn biết đường đi hỏi người có chuyên
môn, không phải để kết luận.**

**Cảnh báo đầu tiên và quan trọng nhất: Nghị định 13/2023/NĐ-CP mà đề bài nhắc
tới đã HẾT HIỆU LỰC từ 01/01/2026.** Khung hiện hành:

| Văn bản | Hiệu lực | Thay cho |
|---|---|---|
| **Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15** (thông qua 26/6/2025) | 01/01/2026 | — |
| **Nghị định 356/2025/NĐ-CP** (31/12/2025) | 01/01/2026 | **bãi bỏ NĐ 13/2023** |
| **Nghị định 330/2026/NĐ-CP** — xử phạt | 19/8/2026 | — |
| **Luật An ninh mạng 116/2025/QH15** | 01/7/2026 | Luật ANM 2018 + Luật ATTTM 2015 |
| **Nghị định 333/2026/NĐ-CP** | ~19/8/2026 | **thay NĐ 53/2022** |

Nguồn: <https://english.luatvietnam.vn/dan-su/law-on-personal-data-protection-law-no-91-2025-qh15-405135-d1.html>,
<https://thuvienphapluat.vn/van-ban/EN/Cong-nghe-thong-tin/Decree-356-2025-ND-CP-elaborating-on-certain-articles-of-Law-on-personal-data-protection/689146/tieng-anh.aspx>,
<https://xaydungchinhsach.chinhphu.vn/nghi-dinh-330-2026-nd-cp-ve-xu-phat-vi-pham-hanh-chinh-trong-linh-vuc-an-ninh-mang-119260824172446407.htm>
(tra 16/12/2026).

### 8.1 Dùng Entra là chuyển dữ liệu ra nước ngoài, không có đường nào khác

**Điều 20.1 Luật 91/2025** định nghĩa chuyển dữ liệu xuyên biên giới gồm ba
trường hợp, trong đó trường hợp (3) nêu đích danh *"sử dụng nền tảng ở nước
ngoài để xử lý dữ liệu cá nhân thu thập tại Việt Nam"* — có liệt kê **cloud**.

Dùng Entra External ID rơi thẳng vào đó. Kể cả khi chỉ để email + tên.

**Cơ chế là NỘP HỒ SƠ, không phải XIN PHÉP TRƯỚC:**
- Tự lập **Hồ sơ đánh giá tác động chuyển DLCN xuyên biên giới** (Mẫu số 09,
  Phụ lục NĐ 356/2025), nộp **trong 60 ngày kể từ lần chuyển đầu tiên**.
- Nộp cho cơ quan chuyên trách — trên thực tế là **A05, Bộ Công an**.
- Phải kèm **hợp đồng/DPA ràng buộc với Microsoft**.
- Bộ Công an **có quyền yêu cầu ngừng chuyển** nếu cho rằng dữ liệu bị sử dụng
  theo cách gây tổn hại quốc phòng, an ninh.

**Có miễn trừ, nhưng không dùng được:** Điều 20.6(b) miễn cho việc *"lưu trữ
dữ liệu nhân viên của chính mình trên dịch vụ cloud"*. Đó là **dữ liệu nhân
viên nội bộ**, không phải dữ liệu **khách hàng**. Entra External ID đúng là
CIAM cho khách hàng → **không được miễn**.

Nguồn mục này: <https://flaw.vn/en/vietnam-cross-border-personal-data-transfer-rules/>
và <https://thuvienphapluat.vn/phap-luat/ho-so-danh-gia-tac-dong-chuyen-du-lieu-ca-nhan-xuyen-bien-gioi-theo-nghi-dinh-3562025ndcp-chi-tiet-260885.html>
(tra 16/12/2026).

**Keycloak tự dựng trên hạ tầng Việt Nam thì không phát sinh nghĩa vụ này.**
Đó là một lợi thế thật của phương án hiện tại, và nó không có trong bảng tiền
ở mục 2.

### 8.2 Azure không có vùng ở Việt Nam, và Entra còn hẹp hơn Azure

- **Azure chưa có region tại Việt Nam.** Danh sách region chính thức không có
  Việt Nam, kể cả mục "coming soon". Gần nhất là `Southeast Asia` =
  **Singapore**. Microsoft chỉ có một điểm hiện diện CDN (Front Door POP) tại
  TP.HCM — không phải nơi chạy workload.
  Nguồn: <https://learn.microsoft.com/en-us/azure/reliability/regions-list>
  (cập nhật 08/12/2026).
- **Entra External ID còn hẹp hơn.** Khi tạo external tenant bạn chọn
  "Country/Region", nhưng lựa chọn đó map vào **geo-location**, không phải
  quốc gia: *Australia, Asia/Pacific, EMEA, Japan, North America, Worldwide*.
  Và add-on **Go-Local** (ghim dữ liệu vào đúng một nước) *"currently have the
  local data residence option: **Australia, Japan**"* — **không có nước nào ở
  Đông Nam Á**.
- Nguyên văn: ***"Tenant location can't be changed after it's set."*** Chọn
  sai là phải tạo tenant mới và di chuyển toàn bộ người dùng.
- **MFA là ngoại lệ mở rộng phạm vi:** tài liệu ghi nơi lưu dữ liệu của Entra
  MFA là *"North America and/or in geo location"* → **bật MFA thì số điện
  thoại có thể bị xử lý ở Bắc Mỹ**, và điều đó phải khai trong Mẫu 09.

Nguồn: <https://learn.microsoft.com/en-us/entra/fundamentals/data-residency>
(cập nhật 08/12/2026).

### 8.3 Điểm chưa rõ, và là điểm phải hỏi luật sư trước tiên

**Điều 19 Nghị định 333/2026** liệt kê dữ liệu doanh nghiệp phải lưu tại Việt
Nam, trong đó có: *thông tin cá nhân, tên tài khoản, **địa chỉ email**, **IP
đăng nhập/đăng xuất gần nhất**, số điện thoại đăng ký*. **Đó chính xác là bộ
dữ liệu mà một nhà cung cấp danh tính nắm giữ.**

Và Điều 19.2 (theo nguồn thứ cấp) diễn đạt vô điều kiện: *"Doanh nghiệp trong
nước lưu trữ dữ liệu quy định tại khoản 1 Điều này tại Việt Nam."*

Nhưng Điều 20.1 tính thời hạn lưu trữ *"từ khi doanh nghiệp **nhận yêu cầu lưu
trữ**"* — hàm ý nghĩa vụ chỉ khởi động khi có yêu cầu của cơ quan chức năng.

**Hai cách đọc trái ngược nhau, và các nguồn thứ cấp nói khác nhau. Một nguồn
nói thẳng rằng NĐ 333 "không quy định rõ hơn" về điểm này.** Tôi không kết
luận được.

Nguồn: <https://luatvietnam.vn/linh-vuc-khac/doanh-nghiep-trong-nuoc-phai-luu-tru-nhung-du-lieu-nao-tai-viet-nam-theo-quy-dinh-ve-an-ninh-mang-883-114885-article.html>
(tra 16/12/2026).

**Nếu cách đọc nghiêm ngặt là đúng**, thì Entra External ID (geo Asia/Pacific,
ngoài VN) **không tự nó thoả mãn**, và bạn phải giữ thêm một bản mirror user
store tại Việt Nam — tức là không khoán trắng được cho Microsoft, và một phần
lợi ích của việc chuyển biến mất.

### 8.4 Mức phạt

- Trần theo **Điều 8 Luật 91/2025**: chuyển DLCN xuyên biên giới trái quy định
  — **tới 5% doanh thu năm trước**; vi phạm hành chính khác — tới **3 tỷ đồng**.
- Theo **Điều 56 NĐ 330/2026**: **không lập hoặc không nộp hồ sơ trong 60 ngày
  → phạt 30–50 triệu đồng.**
- Làm lộ/mất dữ liệu, tính theo quy mô chủ thể: **1–5% doanh thu**.

**Đọc con số này cho dự án:** rủi ro "trượt hồ sơ" là 30–50 triệu — khó chịu
nhưng chịu được. **Rủi ro thật nằm ở lệnh buộc ngừng chuyển** — tức là app
ngừng đăng nhập được, và bạn không có cách nào tự gỡ khi nhà cung cấp danh
tính nằm ngoài tầm kiểm soát.

### 8.5 Thiết kế giảm rủi ro, nếu vẫn chọn Entra

- Giữ **toàn bộ dữ liệu chi tiêu trong database tại Việt Nam**. Entra chỉ giữ
  định danh tối thiểu: email + `sub` + tên.
- **Không map bất kỳ dữ liệu nhạy cảm nào vào claim/attribute của Entra.** Mỗi
  thuộc tính thêm vào là một dòng nữa phải khai trong Mẫu 09.
- Duy trì bảng `Account` tại VN có `sub`, email — vừa là mirror cho Điều 19,
  vừa là thứ cần cho đường lui ở mục 9.
- Cân nhắc kỹ trước khi bật MFA qua SMS (kéo dữ liệu sang Bắc Mỹ).

---

## 9. Đường lui — rời Microsoft tốn bao nhiêu

Câu hỏi đúng không phải "có rời được không" mà là "rời thì mất gì".

| Mang theo được | Mang theo **không** được |
|---|---|
| Email, tên, `sub` của từng người (nếu app tự lưu — xem 8.5) | **Mật khẩu.** Entra không xuất mật khẩu, kể cả dạng băm |
| Vai trò (nếu đã chuyển vào `Membership` — mục 4.3) | Nối kết Google/Facebook: `sub` của nhà cung cấp mới sẽ khác |
| Toàn bộ dữ liệu nghiệp vụ (nằm ở DB của bạn) | Trạng thái MFA đã đăng ký, passkey |

**Hệ quả thật: rời Microsoft nghĩa là bắt MỌI gia chủ đặt lại mật khẩu.**
Ở 1.000 người, đó là 1.000 email đặt lại, một đợt hỗ trợ, và một tỷ lệ người
không bao giờ quay lại. Đó mới là cái giá, không phải ngày công.

Có cơ chế giảm đau: Entra External ID hỗ trợ **just-in-time password
migration** qua `OnPasswordSubmit` — nhưng đó là để **vào** Entra, không phải
để **ra**. Chiều ra không có thứ tương đương.
Nguồn: <https://learn.microsoft.com/en-us/entra/external-id/customers/how-to-migrate-passwords-just-in-time>.

**So với Keycloak hiện tại:** Keycloak giữ mật khẩu băm trong Postgres của
chính bạn. Rời Keycloak sang bất kỳ đâu thì mang theo được bảng đó, và người
dùng không biết là có chuyện gì xảy ra. **Đó là lợi thế lớn nhất của tự nuôi,
và nó không xuất hiện trong bất kỳ bảng tiền nào.**

**Ước lượng công rời đi:** 5–10 ngày kỹ thuật, cộng một đợt vận hành đau đớn
không ước lượng được bằng ngày công.

**Cách phòng, làm được ngay cả khi chuyển:** luôn giữ bảng `Account` của riêng
mình với `sub` + email, và **không bao giờ để Entra là nơi duy nhất biết ai là
người dùng của bạn**. Chi phí gần bằng không, và nó biến "di cư" từ một dự án
thành một việc.

---

## 10. Azure Key Vault — có đáng không, ở giai đoạn nào

Mục này thêm sau theo đề nghị của chủ dự án. Bối cảnh: `OWNER_PASSWORD` và
`AUTH_SECRET` từng bị commit giá trị thật vào `.env.example`; đã làm sạch, đã
đổi cả hai, đã xoá bảng `AuthSession`, repo chưa có remote.

### 10.1 Câu trả lời ngắn: nghi ngờ của bạn **đúng**

> *"Tôi nghi Key Vault chỉ thật sự có giá trị khi đã deploy lên Azure, còn
> chạy local thì nó đổi một secret lấy một secret khác."*

Đúng, và đúng vì một lý do cụ thể: **Managed Identity không xoá bỏ secret gốc,
nó chuyển trách nhiệm giữ secret gốc sang hạ tầng Azure.** Điều kiện để hưởng
cái đó là **app phải chạy TRÊN Azure**.

Chừng nào app còn chạy ở máy nhà, lựa chọn duy nhất để đọc Key Vault là
**service principal + client secret nằm trên đĩa máy đó**. Bạn thay 2 secret
trong `.env` bằng 1 secret trong `.env`, và thêm một lượt gọi mạng vào đường
khởi động. Có giảm bề mặt tấn công (1 thay vì 2, và thu hồi tập trung được),
nhưng **không giải được bài toán gốc**.

Tài liệu Workload Identity Federation của chính Microsoft nói thẳng về
client secret: *"These credentials pose a security risk and have to be stored
securely and rotated regularly. You also run the risk of service downtime if
the credentials expire."*
(<https://learn.microsoft.com/en-us/entra/workload-id/workload-identity-federation>,
cập nhật 07/12/2026)

**Chỗ bạn hơi sai, nói cho đủ:** Key Vault vẫn mang lại hai thứ mà `.env` không
bao giờ có, kể cả khi chạy local — **nhật ký truy cập** (ai đọc secret nào,
lúc nào) và **versioning**. Nếu sự cố vừa rồi lặp lại, hai thứ đó là khác biệt
giữa "biết chắc đã lộ tới đâu" và "đoán". Nhưng chúng không đáng để đổi lấy
một điểm hỏng trong đường khởi động, ở giai đoạn một người dùng một máy.

### 10.2 Tiền — gần như không phải chuyện tiền

Giá lấy từ Azure Retail Prices API, vùng `southeastasia`, tra 16/12/2026
(trang pricing cũng render bằng JS, không đọc được số):

| Meter | Giá |
|---|---|
| Operations (secret/key/certificate), Standard **và** Premium | **0,03 USD / 10.000 giao dịch** |
| Phí cố định hằng tháng cho vault | **0 USD** |
| Automated Key Rotation | 1,00 USD / lần |
| Secret Renewal | 1,00 USD / lần |
| Managed HSM (Standard B1) | **3,20 USD/giờ/pool** = 2.336 USD/tháng ≈ **60,8 triệu đ/tháng** |

| Kịch bản | Thao tác/tháng | USD/tháng | VNĐ/tháng |
|---|---|---|---|
| **Đọc 5 secret lúc khởi động, 30 lần khởi động lại** | 150 | 0,00045 | **≈ 12 đ** |
| **Đọc 5 secret mỗi request, 1.000 người × 100 req/ngày** | 15.000.000 | **45,00** | **≈ 1,17 triệu đ** |

Kịch bản 1: **12 đồng một tháng.** Phải chạy khoảng 5.500 năm mới tiêu hết 1
USD. Đừng cân nhắc chi phí; hãy cân nhắc độ phức tạp.

Kịch bản 2: 45 USD/tháng là tiền thật, nhưng vấn đề lớn hơn là **nó phản ánh
một lỗi thiết kế**. Secret gần như không bao giờ đổi; đọc lại 15 triệu lần
cùng một chuỗi là lãng phí thuần tuý, và mỗi lần là một round-trip HTTPS tới
Singapore trước khi app trả lời bất cứ thứ gì. Độ trễ đau hơn tiền.

**Cách đúng: đọc một lần lúc khởi động, giữ trong biến module-scope.** Chính
Microsoft làm thế — App Service cache Key Vault reference và chỉ lấy lại
**mỗi 24 giờ**
(<https://learn.microsoft.com/en-us/azure/app-service/app-service-key-vault-references>,
cập nhật 25/11/2026).

**Managed HSM: loại khỏi bàn ngay.** 60,8 triệu/tháng, và nó **thậm chí không
lưu được secret** — chỉ lưu key.

### 10.3 Vòng luẩn quẩn xác thực, theo từng môi trường

| Môi trường | Cách đọc Key Vault | Còn secret gốc không? |
|---|---|---|
| App Service / Container Apps / VM / AKS trên Azure | **Managed Identity** (token lấy qua IMDS `169.254.169.254`) | **Không.** Nguyên văn MS: *"Credentials aren't even accessible to you."* Và *"can be used at no extra cost"* |
| GitHub Actions, Azure Pipelines | **Workload identity federation** (OIDC) | **Không** |
| Kubernetes (kể cả on-prem) | Workload identity federation qua ServiceAccount token | **Không** |
| **Máy nhà chạy production (← tình huống hiện tại)** | **Service principal + client secret trên đĩa** | **CÓ. Không có đường vòng.** |
| Máy lập trình viên | `az login` → `AzureCliCredential` | **CÓ** — refresh token trên đĩa |
| Bootstrap lần đầu bất kỳ hệ thống nào | Người thật đăng nhập tương tác | **CÓ** |

Nguồn: <https://learn.microsoft.com/en-us/entra/identity/managed-identities-azure-resources/overview>
(cập nhật 15/06/2026).

**`az login` — hai chi tiết nên biết:**

1. **Token cache trên Linux/macOS KHÔNG được mã hoá.** Nguyên văn tài liệu
   Azure CLI: *"The MSAL token cache and service principal entries are saved
   as **encrypted files on Windows, and plaintext files on Linux and
   macOS**."* Nghĩa là trên Linux/macOS, bất kỳ tiến trình nào chạy dưới user
   đó — kể cả một gói npm độc hại trong `node_modules` — đều đọc được và mạo
   danh bạn trên toàn bộ Azure.
   (<https://learn.microsoft.com/en-us/cli/azure/msal-based-azure-cli>)
2. **Từ 9/2025 Microsoft bắt buộc MFA cho Azure CLI.** Áp cho user identity,
   không áp cho service principal và managed identity. Tức là `az login`
   **không còn dùng được cho automation không người trực**.

**Và chi tiết chí mạng cho cụm Docker hiện tại:** dù Key Vault có giữ mật khẩu
Postgres, container Keycloak vẫn cần nhận mật khẩu đó **lúc khởi động** —
nghĩa là phải có một thứ (entrypoint script, init container) tự xác thực được
với Key Vault trước, và thứ đó lại cần một credential. **Vòng luẩn quẩn chỉ
dịch chỗ, không biến mất.**

**Node.js:** `npm install @azure/identity @azure/keyvault-secrets`. Hai lưu ý
riêng cho Next.js 15: `@azure/identity` **cần Node runtime, không chạy trên
Edge** (route/middleware nào đọc Key Vault phải `export const runtime =
'nodejs'`); và phải lazy-init, không thì `next build` sẽ cố gọi Key Vault lúc
prerender.

### 10.4 `AUTH_SECRET` có nên xoay vòng không

**Nói thẳng chỗ không chắc trước: tôi KHÔNG tìm được con số chu kỳ cụ thể nào
do OWASP hay NIST công bố cho khoá ký session.** OWASP Cryptographic Storage
Cheat Sheet nêu *lý do* nên xoay (nghi bị lộ, hết cryptoperiod, sắp chạm giới
hạn thuật toán) nhưng trỏ sang NIST SP 800-57 Part 1 Rev. 5 mục 5.3 thay vì
tự đưa số. Mọi con số "90 ngày" lưu hành trên blog đều không có nguồn chuẩn.
**Đừng để một con số cụ thể vào tài liệu như thể nó là khuyến nghị chính thức.**

**Khuyến nghị của tôi, ghi rõ là ý kiến:** với app này, tần suất xoay định kỳ
gần như không quan trọng — rủi ro thật là **lộ khoá**, không phải khoá "cũ
đi". Thứ đáng đầu tư là **xây sẵn khả năng xoay** để khi cần xoay khẩn cấp thì
làm được trong vài phút mà không văng ai ra. Có cơ chế rồi thì 6–12 tháng một
lần, cộng xoay ngay khi nghi ngờ.

**Xoay thì người đang đăng nhập có bị văng ra không — tuỳ cách làm.**

Hiện tại: **có, văng hết.** `lib/auth.ts#secret()` đọc đúng một chuỗi; đổi
chuỗi là mọi chữ ký cũ không xác minh được, mọi cookie thành rác.

Mẫu thiết kế để không văng ai, nhất quán ở cả bốn thư viện tra được
(`iron-session`, Auth.js, Django `SECRET_KEY_FALLBACKS`, Rails
`MessageVerifier#rotate`):

1. Giữ một **danh sách có thứ tự** các khoá.
2. **Ký bằng đúng một khoá** (mới nhất).
3. **Xác minh bằng cách thử lần lượt cả danh sách.**
4. Sau khi mọi phiên ký bằng khoá cũ đã hết hạn tự nhiên (≥ `MAX_AGE`, hiện là
   30 ngày), **gỡ khoá cũ**.

- `iron-session`: `password: { 2: "mới", 1: "cũ" }` — *"will use the **highest
  numbered key** for new cookies"* (<https://github.com/vvo/iron-session>).
- Auth.js: `secret: ["mới", "cũ"]` — ngược chiều, **phần tử đầu mảng là mới**
  (<https://authjs.dev/reference/nextjs>).
- Django: *"set a new `SECRET_KEY` and move the previous value to the beginning
  of `SECRET_KEY_FALLBACKS`"*, kèm cảnh báo hiệu năng: *"Having multiple old
  key values in `SECRET_KEY_FALLBACKS` adds additional overhead to all checks
  that don't match an earlier key."* (<https://docs.djangoproject.com/en/5.2/ref/settings/>)

**Hai điều quan trọng ít người nói:**

- **Grace period chỉ dành cho xoay vòng ĐỊNH KỲ.** Nếu lý do xoay là *khoá đã
  bị lộ* thì phải gỡ khoá cũ **ngay**, và chấp nhận đá hết người dùng ra. Giữ
  khoá cũ trong danh sách nghĩa là khoá đã lộ **vẫn ký được cookie giả**. Với
  sự cố vừa xảy ra, đây chính là tình huống — và việc xoá sạch `AuthSession`
  là phản ứng đúng.
- **Đề xuất cụ thể, rẻ hơn mọi phương án khác:** nhúng **id khoá vào chính
  cookie** (`v2.<payload>.<hmac>`) để khi xác minh chỉ phải tính HMAC **một
  lần** thay vì thử tuần tự — tránh đúng cái chi phí Django cảnh báo. Dạng
  biến môi trường: `AUTH_SECRETS="2:<khoá mới>,1:<khoá cũ>"`.

**Key Vault versioning giúp được gì:** mỗi secret có nhiều version, đọc được
version cũ bằng `listPropertiesOfSecretVersions()` + `getSecret(name, {version})`.
**Đó chính là một key ring có sẵn** — lấy 2 version gần nhất, ký bằng mới
nhất, chấp nhận cả cũ. Không cần tự xây.

Nhưng nói cho rõ: **Key Vault KHÔNG tự xoay vòng secret.** Rotation policy chỉ
có cho **key**, không có cho **secret**. Với secret, "autorotation" trong tài
liệu Microsoft là tên gọi của một **pattern kiến trúc** (Event Grid → Azure
Function → bạn tự viết logic sinh giá trị mới), không phải tính năng bật-là-chạy.
(<https://learn.microsoft.com/en-us/azure/key-vault/general/autorotation>,
cập nhật 12/06/2026)

### 10.5 So với các cách khác — đừng mặc định Key Vault là đáp án

| Phương án | Mã hoá at-rest | Nhật ký | Version | Thu hồi từ xa | Cập nhật nóng | Tiền | Hợp giai đoạn nào |
|---|---|---|---|---|---|---|---|
| `.env` + `chmod 600` | ✗ | ✗ | ✗ | ✗ | ✗ | 0 | **Bây giờ** |
| `dotnet user-secrets` | ✗ | ✗ | ✗ | ✗ | ✗ | 0 | **Chỉ dev**, backend .NET |
| Docker Compose `secrets` | ✗ (file host) | ✗ | ✗ | ✗ | ✗ (restart) | 0 | **Nâng cấp rẻ nhất cho cụm hiện tại** |
| Vercel env vars | ✓ | một phần | ✗ | ✓ | ✗ (redeploy) | 0 | Nếu deploy Next.js lên Vercel |
| App Service settings | ✓ | một phần | ✗ | ✓ | restart | 0 | Nếu lên Azure |
| **App Service + Key Vault reference** | ✓ | ✓ | ✓ | ✓ | ✓ (≤24h) | ~0 | **Tối ưu nếu lên Azure** |
| Key Vault qua SDK | ✓ | ✓ | ✓ | ✓ | ✓ (tự code) | ~0 | Khi cần đọc version cụ thể |
| HashiCorp Vault | ✓ | ✓ | ✓ | ✓ | ✓ | công vận hành | Nhiều cloud / on-prem |

**`dotnet user-secrets` — tài liệu Microsoft nói thẳng, đáng trích:**

> *"**Secret Manager doesn't encrypt the stored secrets and shouldn't be
> treated as a trusted store. It's for development purposes only.**"*

Lưu ở `%APPDATA%\Microsoft\UserSecrets\<id>\secrets.json` (Windows) hoặc
`~/.microsoft/usersecrets/<id>/secrets.json` (Linux/macOS), **không mã hoá**.
Và provider chỉ được đăng ký tự động khi `EnvironmentName` là `Development` —
cố dùng ở production thì nó **im lặng không nạp gì**, app nhận `null`.
(<https://learn.microsoft.com/en-us/aspnet/core/security/app-secrets>, cập nhật
04/12/2026)

Lợi ích thật so với `.env`: nó nằm **ngoài cây thư mục dự án theo thiết kế**,
nên **không thể vô tình `git add`**. Chính xác là loại tai nạn vừa xảy ra.

**App Service + Key Vault reference** — nếu có ngày lên Azure thì đây là đường
tốn ít công nhất, *"No code changes are required"*:

```
@Microsoft.KeyVault(SecretUri=https://myvault.vault.azure.net/secrets/mysecret)
@Microsoft.KeyVault(VaultName=myvault;SecretName=mysecret)
```

⚠️ **Một cái bẫy phải biết trước:** *"If a reference isn't resolved properly,
the reference string is used instead."* Cấu hình sai thì app nhận được chuỗi
literal `@Microsoft.KeyVault(...)` làm giá trị, **không có lỗi nào**. Nếu đó là
`AUTH_SECRET` thì app vẫn chạy, vẫn ký cookie — bằng một "khoá" ai cũng đoán
được. **Phải kiểm định dạng khoá lúc khởi động**, ví dụ bắt nó dài ≥ 32 byte
và không chứa chuỗi `KeyVault`.

### 10.6 Backend .NET — chuyển cả cụm hay chỉ app web

**Không chuyển gì cả ở giai đoạn này.** Nâng cấp đáng làm và rẻ nhất:
**chuyển `backend/infra` từ `env_file` sang Docker Compose `secrets`.**

Lý do, theo tài liệu Docker: biến môi trường *"are often available to all
processes, and it can be difficult to track access"* và dễ rò rỉ vào log. Với
`secrets`, giá trị vào container dưới dạng **file tại `/run/secrets/<tên>`**,
giới hạn theo từng service. Image Postgres hỗ trợ sẵn `POSTGRES_PASSWORD_FILE`;
Keycloak có `KC_DB_PASSWORD_FILE`.
(<https://docs.docker.com/compose/how-tos/use-secrets/>)

Không tốn tiền, không thêm dependency mạng, và loại bỏ được việc mật khẩu
Postgres hiện ra trong `docker inspect`.

⚠️ Nói cho đủ: Compose secrets (ngoài Swarm) **vẫn đọc từ một file plaintext
trên host**. Nó cải thiện *cách secret được truyền vào container*, không giải
quyết việc *secret vẫn nằm trần trên đĩa*.

**Và một quan sát đáng tiền:** nếu có ngày chuyển sang Entra External ID thì
cụm bí mật của backend **tự co lại đáng kể** — không còn Keycloak thì không
còn `KEYCLOAK_ADMIN_PASSWORD`, không còn Postgres của Keycloak, và có thể
không còn `SMTP_*` (Entra tự gửi thư OTP). Đó là một lợi ích của việc chuyển
mà bảng tiền ở mục 2 không bắt được.

### 10.7 Thứ tự đề nghị

1. **Bây giờ, 0 đ, nửa ngày:** `backend/infra` chuyển sang Docker Compose
   `secrets`. Thêm kiểm tra định dạng `AUTH_SECRET` lúc khởi động (hiện đã có
   kiểm độ dài ≥ 16 — nâng lên 32 và từ chối các giá trị mẫu).
2. **Khi thấy cần, 1–2 ngày:** đổi `AUTH_SECRET` thành key ring
   `AUTH_SECRETS="2:…,1:…"` với id khoá nhúng trong cookie. **Làm trước khi
   bàn tới Key Vault** — đây là thay đổi tốn ít công nhất mà mang lại nhiều
   nhất, và nó không phụ thuộc vào đám mây nào.
3. **Chỉ khi app thật sự chạy trên Azure compute:** Key Vault + Managed
   Identity, ưu tiên App Service Key Vault reference, đọc một lần lúc khởi
   động.
4. **Không bao giờ:** Managed HSM.

**Quyết định "app chạy ở đâu" phải đi trước quyết định "cất secret ở đâu", vì
nó quyết định luôn giá trị của Key Vault.**

---

## 11. Bản mẫu chạy tới đâu — nói thẳng

### 11.1 Đã làm gì

Toàn bộ nằm trong worktree này, **đều là file mới**, không sửa một dòng nào
của `lib/oidc.ts`, `lib/oidc-session.ts`, `lib/auth.ts` (kiểm được bằng
`git status`: tất cả là `??` trừ `.env.example`).

| File | Việc |
|---|---|
| `lib/entra.ts` | Cấu hình, PKCE, endpoint `ciamlogin.com`, đổi mã, làm mới, đọc claim từ ID token |
| `lib/entra-session.ts` | Giữ phiên server-side, khoá chống đua khi làm mới |
| `lib/entra-roles.ts` | Ánh xạ app role → `owner`/`viewer`, và hình dạng cho giai đoạn nhiều gia chủ |
| `app/login/entra/route.ts` | Mở luồng, đặt cookie `qlxn_entra_*` |
| `app/api/auth/entra-callback/route.ts` | Nhận mã, kiểm state, mở phiên, chặn người không có vai trò |
| `app/login/entra/thoat/route.ts` | Đăng xuất cả hai phía |
| `scripts/entra-smoke.ts` | Đối chiếu endpoint tự dựng với metadata thật của Microsoft |
| `tests/unit/entra.test.ts` | 25 bài kiểm thử |
| `.env.example` | Bốn biến `ENTRA_*`, **giá trị rỗng** |

### 11.2 Cái gì chạy thật, cái gì chưa

| | Trạng thái |
|---|---|
| **25 unit test** — ánh xạ vai trò, đọc claim, dựng địa chỉ, PKCE, phân biệt hoa thường, vai trò theo dự án | ✅ **Chạy xanh** (`npx vitest run tests/unit/entra.test.ts`) |
| **`npx tsc --noEmit`** | ✅ **Sạch** |
| **`npx next build`** — ba route của bản mẫu biên dịch và đăng ký đúng | ✅ **Xanh** (`/login/entra`, `/api/auth/entra-callback`, `/login/entra/thoat` đều có trong bảng route) |
| **216 unit test cũ** | ✅ Không hỏng cái nào. *(1 file — `tests/unit/seed-db.test.ts` — đỏ, nhưng do `prisma db push` không chạy được trong môi trường này; lỗi có TRƯỚC khi tôi đụng vào, và mọi file tôi tạo đều là file mới chưa theo dõi)* |
| **Đăng ký tài khoản mới bằng email, có xác thực email** | ❌ **CHƯA THỬ** |
| **Đăng nhập, lấy token, đọc thông tin người dùng** | ❌ **CHƯA THỬ** |
| **Vai trò `owner`/`viewer` về thật trong claim `roles`** | ❌ **CHƯA THỬ** |
| **Đăng xuất** | ❌ **CHƯA THỬ** |

### 11.3 Vì sao chưa thử được — lý do thật

**Không phải vì không có tài khoản Azure. Có.** Máy này đang đăng nhập sẵn
`az` với một subscription và một tài khoản thuộc miền của công ty (tên cụ thể
không ghi ở đây: tài liệu này sẽ đi theo repo, và repo có ngày lên GitHub).

**Tôi đã dừng lại, cố ý.** Đó là **tài khoản công ty**, không phải tài khoản
cá nhân bạn lập cho dự án nhà mình. Tạo một Entra External ID tenant ở đó
nghĩa là:

- tạo một directory mới trong hạ tầng Azure của một công ty;
- đăng ký resource provider `Microsoft.AzureActiveDirectory` (đang
  `NotRegistered`) trên subscription của công ty;
- phát sinh hoá đơn trên subscription đó, dù là 0 đồng;
- và **chọn một vùng lưu dữ liệu KHÔNG ĐỔI ĐƯỢC** (mục 8.2) — nếu có ngày
  dùng tenant đó thật thì lựa chọn sai hôm nay phải trả bằng một đợt di cư
  toàn bộ người dùng.

Việc đó cần bạn đồng ý rõ ràng, không phải suy ra từ câu "cần tài khoản
Azure". Tôi là agent chạy nền, không hỏi bạn giữa chừng được — nên tôi làm hết
phần không cần hỏi, và để lại phần cần hỏi kèm hướng dẫn.

**Chưa thử được nghĩa là chưa biết chắc ba điều**, và cả ba đều có thể làm
hỏng một ngày:

1. **Public client không bí mật có đổi được mã từ máy chủ không.** Entra có ba
   loại nền tảng và chúng cư xử khác nhau ở bước đổi mã. "Web" trông đợi có
   secret; "SPA" đòi header `Origin` nên không gọi được từ máy chủ Next.js;
   "Mobile and desktop" thì không đòi gì. Tôi tin loại thứ ba là đúng — nhưng
   **tôi tin, chưa kiểm**. Mã hỗ trợ cả hai đường; nếu nhánh không-secret
   hỏng, điền `ENTRA_CLIENT_SECRET` là chạy, và khi đó **mất một tính chất mà
   Keycloak đang có**: không có bí mật nào để làm lộ.
2. **Claim `roles` có thật sự về trong ID token không**, hay phải cấu hình
   thêm trong Token configuration.
3. **Đường `/oauth2/v2.0/logout` với `id_token_hint`** có thoát thẳng không,
   hay vẫn hiện trang chọn tài khoản. `scripts/entra-smoke.ts` đối chiếu
   endpoint với metadata thật nên sẽ bắt được nếu sai đường.

### 11.4 Hướng dẫn dựng từng bước

Chạy ở **cổng 3200** để không đụng dev server cổng 3000 của cây mã chính, và
không đụng 3100–3102 của bộ e2e.

**Bước 1 — tạo tenant.** `portal.azure.com` → tìm *Microsoft Entra External ID*
→ **Create tenant** → chọn **External**.
→ ⚠️ **Chọn Country/Region cho kỹ. Không đổi được sau khi tạo.** Với dữ liệu
người dùng Việt Nam, đọc mục 8 trước khi bấm.

**Bước 2 — đăng ký app.** `entra.microsoft.com` → chuyển sang tenant vừa tạo →
**App registrations** → **New registration**.
- Tên: `socongtrinh-web`
- Loại tài khoản: *Accounts in this organizational directory only*
- **Redirect URI**: chọn **Mobile and desktop applications** (public client),
  điền `http://localhost:3200/api/auth/entra-callback`
- Ghi lại **Application (client) ID** và **Directory (tenant) ID**.

**Bước 3 — tạo hai app role.** Trong app registration → **App roles** →
**Create app role**, làm hai lần:

| Display name | Allowed member types | **Value** | Description |
|---|---|---|---|
| Chủ nhà | Users/Groups | `owner` | Sửa được dữ liệu |
| Chỉ xem | Users/Groups | `viewer` | Chỉ đọc |

→ ⚠️ Ô **Value** phải **đúng chữ thường, không dấu cách**. Đây là thứ vào
token. Ô Display name muốn viết gì cũng được.

**Bước 4 — bật tự đăng ký.** **External Identities** → **User flows** → **New
user flow** → loại *Sign up and sign in* → bật **Email with password** (và
**Email one-time passcode** nếu muốn không mật khẩu) → ở tab **Applications**,
gắn app ở bước 2 vào flow.
→ Xác thực email là mặc định của luồng này; không phải cấu hình SMTP như
Keycloak.

**Bước 5 — gán vai trò cho tài khoản thử.** **Enterprise applications** → chọn
app → **Users and groups** → **Add user/group** → chọn người, chọn vai trò.
→ ⚠️ Khác Keycloak: **không gán được app role cho NHÓM qua giao diện**, chỉ
qua Microsoft Graph.

**Bước 6 — điền `.env` rồi kiểm.**

```
ENTRA_TENANT_NAME="socongtrinh"     # phần trước .ciamlogin.com
ENTRA_TENANT_ID="<Directory (tenant) ID>"
ENTRA_CLIENT_ID="<Application (client) ID>"
ENTRA_CLIENT_SECRET=""              # để trống nếu đăng ký public client
APP_URL="http://localhost:3200"
```

```bash
npx tsx scripts/entra-smoke.ts      # đối chiếu endpoint với metadata thật
```

**Bước 7 — thử thật.**

```bash
APP_URL=http://localhost:3200 npx next dev -p 3200
```

Mở `http://localhost:3200/login/entra` → đăng ký một tài khoản mới → nhận thư
mã xác thực → quay về.

**Lần đầu chắc chắn bị chặn với `?entra=vaitro`** — đó là ĐÚNG, không phải
lỗi: tài khoản mới chưa được gán vai trò. Quay lại bước 5 gán rồi đăng nhập
lại. Hành vi này giống hệt luồng Keycloak hiện tại ("đã đăng ký xong và đang
chờ chủ nhà cấp quyền"), và nó được giữ nguyên có chủ ý.

Đăng xuất: `http://localhost:3200/login/entra/thoat`.

**Kiểm Keycloak vẫn sống sau khi nghịch xong:**

```bash
npx playwright test --project=keycloak     # phải vẫn 11 bài xanh
```

---

## 12. Lộ trình, nếu quyết chuyển

**Điểm không quay lại được được đánh dấu 🔒.**

| # | Việc | Ngày | Ghi chú |
|---|---|---|---|
| 0 | Hỏi luật sư 4 câu ở mục 8.3 | — | **Làm trước mọi thứ.** Câu trả lời có thể giết cả phương án |
| 1 | Dựng tenant thử, chạy bản mẫu, trả lời 3 câu ở 11.3 | 2–3 | Dùng tenant **thử**, chọn vùng tuỳ ý, sẽ vứt |
| 2 | **Tách dữ liệu theo gia chủ** (mục 5) — vẫn trên Keycloak | **40–65** | Phần đắt nhất. **Làm trước việc đổi danh tính** |
| 3 | Chuyển vai trò từ IdP vào bảng `Membership` | *(trong mục 5)* | Phải làm dù ở lại hay đi |
| 4 | 🔒 **Tạo tenant production, chọn vùng** | 0,5 | **KHÔNG ĐỔI ĐƯỢC.** Trước bước này phải có câu trả lời của luật sư |
| 5 | Ký DPA với Microsoft, chuẩn bị Mẫu số 09 | — | Việc giấy tờ, chạy song song |
| 6 | Bật Entra song song Keycloak, dùng nội bộ | 3–6 | Hai cửa cùng mở. Chưa có gì mất mát |
| 7 | 🔒 **Mời gia chủ thật đăng ký trên Entra** | — | **Lần chuyển dữ liệu đầu tiên. Đồng hồ 60 ngày nộp hồ sơ bắt đầu chạy.** Từ đây mới thật sự ràng buộc |
| 8 | Nộp hồ sơ đánh giá tác động cho A05 | — | Trong 60 ngày kể từ bước 7 |
| 9 | 🔒 **Tắt cửa Keycloak** | 1–2 | Sau bước này, quay lại = bắt mọi người đặt lại mật khẩu (mục 9) |
| 10 | Dọn `lib/oidc*.ts`, gộp 11 bài e2e Keycloak sang Entra | 3–5 | **Đừng làm sớm.** Chừng nào chưa chắc thì 11 bài đó là lưới an toàn |

**Ba điểm không quay lại được, theo thứ tự nghiêm trọng:**

1. **Bước 7** là điểm nghiêm trọng nhất, và nó **không phải điểm kỹ thuật**.
   Gia chủ thật đăng ký trên Entra là lúc dữ liệu cá nhân người Việt rời khỏi
   Việt Nam lần đầu, và nghĩa vụ pháp lý bắt đầu. Trước đó mọi thứ đều lùi
   được miễn phí.
2. **Bước 4** — vùng tenant không đổi được. Chọn sai thì phải tạo tenant mới
   và di cư toàn bộ.
3. **Bước 9** — tắt Keycloak. Sau đó quay lại tốn một đợt đặt lại mật khẩu
   toàn bộ.

**Điểm đáng nói nhất của lộ trình này: bước 2 chiếm 40–65 trong tổng số
50–80 ngày, và nó KHÔNG DÍNH GÌ tới Microsoft.** Nếu lịch bị ép, cắt bước
1/6/7/8/9/10 thì vẫn bán được app cho nhiều gia chủ — chỉ là đăng nhập bằng
Keycloak. Cắt bước 2 thì không có gì để bán.

---

## 13. Chỗ tôi tự thấy còn hở

Sắp theo mức độ có thể làm hỏng quyết định.

1. **Điều 19 NĐ 333/2026 — lưu trữ trong nước.** Hai cách đọc trái ngược
   (mục 8.3), các nguồn thứ cấp nói khác nhau, và tôi **không đọc được toàn
   văn** — `thuvienphapluat.vn` trả 403 cho truy cập tự động. Nếu cách đọc
   nghiêm ngặt đúng, cả phương án Entra phải thiết kế lại. **Đây là chỗ hở lớn
   nhất của toàn bộ tài liệu.**

2. **Toàn bộ mục 8 dựa vào nguồn thứ cấp.** Tôi đọc phân tích của các công ty
   luật và báo chuyên ngành, không đọc được văn bản gốc. Số điều của NĐ 356
   các nguồn ghi khác nhau (18 / 19 / 20). Trước khi đưa vào hồ sơ thật phải
   đối chiếu Công báo.

3. **Bản mẫu chưa chạm vào Microsoft thật.** Ba câu hỏi ở mục 11.3 chưa có
   câu trả lời. Nếu nhánh public-client-không-secret hỏng thì mất một tính
   chất mà Keycloak đang có.

4. **Hai meter MAU (`Basic` 0,03 vs `Core` 0,01625) chưa giải thích được.**
   Không ảnh hưởng dưới 50.000 MAU, nhưng là chênh lệch gần gấp đôi nếu vượt.

5. **Ước lượng 40–65 ngày ở mục 5 là ước lượng của người đọc mã, không phải
   của người đã làm.** Tôi tin khoảng dưới hơn khoảng trên — thường thì phần
   "tầng truy vấn" (C) phình ra, vì mỗi lần tìm thấy một chỗ quên lọc là một
   lần phải đi tìm xem còn chỗ nào nữa. Nếu phải cược, tôi cược vào **55–70**.

6. **Chưa đo gì về hiệu năng.** Mỗi lần đăng nhập là một lượt sang Singapore.
   Từ mạng Việt Nam, độ trễ tới `*.ciamlogin.com` tôi **chưa đo**. Keycloak
   chạy cùng máy thì gần như tức thì. Với màn hình đăng nhập thì vài trăm
   mili-giây không chết ai — nhưng nên đo trước khi khen.

7. **Không có kế hoạch cho việc Microsoft đổi ý.** Bậc miễn phí 50.000 MAU là
   một quyết định thương mại, không phải cam kết hợp đồng. Chính trang giá có
   chú thích rằng Microsoft *"reserves the right to enforce the 50K MAU free
   limit"* cho B2B collaboration, với 12 tháng báo trước. Nếu một ngày bậc
   miễn phí co lại, toàn bộ bảng ở mục 2 đổ. Mục 9 (đường lui) là phần phòng
   cho đúng chuyện này, và nó nên được làm **trước** khi cần, không phải lúc
   cần.

8. **`/chat` chưa được tính tới.** Trợ lý ghi chi gọi Claude kèm dữ liệu chi
   tiêu. Khi bán cho nhiều gia chủ, **đó là chuyển dữ liệu cá nhân ra nước
   ngoài lần thứ hai**, sang một nhà cung cấp khác, cần một dòng nữa trong hồ
   sơ. Không ai nhắc, và tôi suýt cũng quên.

9. **Chưa ai kiểm việc kiểm chữ ký token ở phía API** (mục 6.2). `lib/oidc.ts`
   cố tình không kiểm, có lý do chính đáng — và lý do đó mất hiệu lực ngay khi
   bản mobile ra đời. Việc này thêm 3–5 ngày, phải làm dù chọn nhà cung cấp
   nào, và hiện **không có trong kế hoạch của ai cả**.

---

## Phụ lục — danh mục nguồn

Tất cả tra ngày **16/12/2026**.

**Giá và tính năng Microsoft**
- Azure Retail Prices API — <https://prices.azure.com/api/retail/prices> (nguồn của mọi con số giá Entra và Key Vault)
- Tài liệu API — <https://learn.microsoft.com/en-us/rest/api/cost-management/retail-prices/azure-retail-prices>
- Mô hình tính tiền External ID — <https://learn.microsoft.com/en-us/entra/external-id/external-identities-pricing> (cập nhật 19/06/2026)
- Tính năng hỗ trợ ở tenant ngoài — <https://learn.microsoft.com/en-us/entra/external-id/customers/concept-supported-features-customers> (cập nhật 18/11/2026)
- App role ở tenant ngoài — <https://learn.microsoft.com/en-us/entra/external-id/customers/how-to-use-app-roles-customers> (cập nhật 17/04/2026)
- Giới hạn nhóm và app role — <https://learn.microsoft.com/en-us/entra/external-id/customers/reference-group-app-roles-support> (cập nhật 06/02/2026)
- Giới hạn 700 định nghĩa quyền — <https://learn.microsoft.com/en-us/entra/identity-platform/howto-add-app-roles-in-apps> (cập nhật 05/12/2026)
- Data residency — <https://learn.microsoft.com/en-us/entra/fundamentals/data-residency> (cập nhật 08/12/2026)
- Danh sách region Azure — <https://learn.microsoft.com/en-us/azure/reliability/regions-list> (cập nhật 08/12/2026)

**Key Vault và bí mật**
- Managed Identity — <https://learn.microsoft.com/en-us/entra/identity/managed-identities-azure-resources/overview>
- Workload identity federation — <https://learn.microsoft.com/en-us/entra/workload-id/workload-identity-federation>
- Chuỗi credential của Azure SDK cho JavaScript — <https://learn.microsoft.com/en-us/azure/developer/javascript/sdk/authentication/credential-chains>
- MSAL-based Azure CLI (mã hoá token cache) — <https://learn.microsoft.com/en-us/cli/azure/msal-based-azure-cli>
- Autorotation — <https://learn.microsoft.com/en-us/azure/key-vault/general/autorotation>
- App Service Key Vault reference — <https://learn.microsoft.com/en-us/azure/app-service/app-service-key-vault-references>
- `dotnet user-secrets` — <https://learn.microsoft.com/en-us/aspnet/core/security/app-secrets>
- Docker Compose secrets — <https://docs.docker.com/compose/how-tos/use-secrets/>
- `iron-session` — <https://github.com/vvo/iron-session>
- Auth.js — <https://authjs.dev/reference/nextjs>
- Django `SECRET_KEY_FALLBACKS` — <https://docs.djangoproject.com/en/5.2/ref/settings/>
- OWASP Cryptographic Storage — <https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html>

**Pháp lý Việt Nam**
- Luật BVDLCN 91/2025/QH15 — <https://english.luatvietnam.vn/dan-su/law-on-personal-data-protection-law-no-91-2025-qh15-405135-d1.html>
- NĐ 356/2025/NĐ-CP — <https://thuvienphapluat.vn/van-ban/EN/Cong-nghe-thong-tin/Decree-356-2025-ND-CP-elaborating-on-certain-articles-of-Law-on-personal-data-protection/689146/tieng-anh.aspx>
- NĐ 330/2026/NĐ-CP (xử phạt) — <https://xaydungchinhsach.chinhphu.vn/nghi-dinh-330-2026-nd-cp-ve-xu-phat-vi-pham-hanh-chinh-trong-linh-vuc-an-ninh-mang-119260824172446407.htm>
- Chuyển dữ liệu xuyên biên giới — <https://flaw.vn/en/vietnam-cross-border-personal-data-transfer-rules/>
- Hồ sơ Mẫu 09 — <https://thuvienphapluat.vn/phap-luat/ho-so-danh-gia-tac-dong-chuyen-du-lieu-ca-nhan-xuyen-bien-gioi-theo-nghi-dinh-3562025ndcp-chi-tiet-260885.html>
- NĐ 333/2026 và lưu trữ trong nước — <https://luatvietnam.vn/linh-vuc-khac/doanh-nghiep-trong-nuoc-phai-luu-tru-nhung-du-lieu-nao-tai-viet-nam-theo-quy-dinh-ve-an-ninh-mang-883-114885-article.html>

**Apple / Google**
- Apple Small Business Program — <https://developer.apple.com/app-store/small-business-program/>
- Apple subscriptions — <https://developer.apple.com/app-store/subscriptions/>
- App Review Guidelines — <https://developer.apple.com/app-store/review/guidelines/>
- Apple reader apps — <https://developer.apple.com/support/reader-apps/>
- Thay đổi thuế VN của Apple (21/8/2025) — <https://developer.apple.com/news/?id=yo2104n5>
- Phí dịch vụ Google Play — <https://support.google.com/paymentscenter/answer/112622>
- Alternative billing của Google — <https://support.google.com/googleplay/android-developer/answer/13821247>
- Khung phí mới của Google (VN từ 30/9/2027) — <https://support.google.com/googleplay/android-developer/answer/16954621>
- Biểu phí VNPAY (Nam A Bank công bố, hiệu lực 15/06/2026) — <https://www.namabank.com.vn/Data/Sites/1/media/bieu-phi/doanh-nghiep/2026/>
- SePay — <https://sepay.vn/bang-gia.html>
