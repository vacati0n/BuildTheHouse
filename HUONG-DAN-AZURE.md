# Dựng Entra ID cho dự án — việc chủ nhà làm

Phần này không ai làm hộ được: nó cần một tài khoản Microsoft và một thẻ thanh
toán. Mọi thứ còn lại đã sẵn trong mã.

Làm xong, đưa lại **ba giá trị** ở bước 6 là nối được.

---

## Bước 0 — tài khoản Microsoft RIÊNG cho dự án

**Đừng dùng `@kms-technology.com`.** Tenant ấy là của công ty, không phải của
chú. Dựng app vào đó nghĩa là:

- IT công ty nhìn thấy app và quản được nó;
- họ đổi chính sách thì đăng nhập của chú đổi theo;
- ngày chú rời công ty là mất đường vào sổ chi nhà mình — dữ liệu vẫn nằm
  trong Postgres, nhưng cửa vào thì không còn.

Vào <https://signup.live.com>, tạo một tài khoản mới, ví dụ
`socongtrinh@outlook.com`. Mười phút, và nó là của riêng dự án.

Rồi vào <https://azure.microsoft.com/free> đăng ký Azure bằng tài khoản ấy.
Microsoft đòi thẻ để xác minh danh tính; bậc miễn phí của Entra ID không trừ
tiền thẻ.

---

## Bước 1 — mở tenant

Đăng ký Azure xong là đã có sẵn **một tenant Entra ID**, không phải tạo thêm.

Vào <https://entra.microsoft.com> → **Overview**. Ghi lại:

| Cần lấy | Nằm ở đâu |
|---|---|
| **Tenant ID** | Overview → Basic information → *Tenant ID* |

> **Nếu sau này bán cho gia chủ khác** thì phải tạo thêm một tenant loại
> **External** (Entra External ID) — sản phẩm khác, cho khách hàng tự đăng ký.
> Lúc tạo nó, ô **Country/Region KHÔNG ĐỔI ĐƯỢC** sau khi bấm, và chọn vùng
> nào thì dữ liệu người dùng nằm ở đó vĩnh viễn. Xem `DECISIONS-ENTRA.md` mục
> 8 trước khi bấm. Giai đoạn này chưa cần.

---

## Bước 2 — đăng ký ứng dụng

<https://entra.microsoft.com> → **App registrations** → **New registration**.

- **Name**: `socongtrinh-web`
- **Supported account types**: *Accounts in this organizational directory only*
- **Redirect URI**: chọn **Mobile and desktop applications**, điền
  `http://localhost:3000/api/auth/entra-callback`

> Chọn *Mobile and desktop* chứ không phải *Web* là cố ý: nó cho app chạy kiểu
> **public client** — không có bí mật nào để lộ, đúng như Keycloak đang chạy.
> Chọn *Web* thì phải sinh thêm một client secret, tức thêm một bí mật phải
> giữ, mà không được gì.

Xong thì ghi lại **Application (client) ID** ở trang Overview của app.

---

## Bước 3 — hai vai trò

Vẫn trong app vừa tạo → **App roles** → **Create app role**, làm **hai lần**:

| Display name | Allowed member types | **Value** | Description |
|---|---|---|---|
| Chủ nhà | Users/Groups | `owner` | Sửa được dữ liệu |
| Chỉ xem | Users/Groups | `viewer` | Chỉ đọc |

> ⚠️ Ô **Value** phải **đúng chữ thường, không dấu cách** — chính nó là thứ đi
> vào token và app đọc. Ô **Display name** ngay cạnh thì viết gì cũng được.
> Hai ô này nằm sát nhau và đây là chỗ dễ điền nhầm nhất của cả trang.

---

## Bước 4 — gán vai trò cho chính mình

**Enterprise applications** → chọn `socongtrinh-web` → **Users and groups** →
**Add user/group** → chọn tài khoản của chú → chọn vai trò **Chủ nhà**.

Không làm bước này thì đăng nhập vẫn được, nhưng vào app sẽ không thấy gì —
app đọc vai trò từ token, và token sẽ không có vai trò nào.

---

## Bước 5 — thêm đường quay về cho bộ kiểm thử

Quay lại **App registrations** → `socongtrinh-web` → **Authentication** → thêm
hai Redirect URI nữa:

```
http://localhost:3102/api/auth/entra-callback
http://localhost:3200/api/auth/entra-callback
```

Cổng 3102 là máy chủ của bộ kiểm thử đầu-cuối, 3200 là cổng chạy thử riêng.
Thiếu chúng thì Entra từ chối với *"redirect_uri mismatch"* — một câu chẳng
nói gì về nguyên nhân thật.

---

## Bước 6 — ba giá trị cần đưa lại

```
ENTRA_TENANT_ID   = <Tenant ID ở bước 1>
ENTRA_CLIENT_ID   = <Application (client) ID ở bước 2>
ENTRA_TENANT_NAME = (để trống)
```

> `ENTRA_TENANT_NAME` chỉ dùng cho **Entra External ID**, nơi mỗi tenant có
> một tên miền riêng `<tên>.ciamlogin.com`. Entra ID thường thì mọi tenant
> chung `login.microsoftonline.com` và phân biệt bằng Tenant ID — nên để
> trống, và app tự biết đi đường nào.

Ba giá trị này **không phải bí mật**: client ID và tenant ID nằm công khai
trong mọi địa chỉ đăng nhập. Nhưng chúng vẫn vào `.env` chứ không vào git, vì
đó là cấu hình riêng của từng máy.

Đưa lại cho tôi là nối được. Kiểm trước khi mở trình duyệt:

```
npx tsx scripts/entra-smoke.ts
```
