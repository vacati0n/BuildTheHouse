# Đường đi tới sản phẩm thật

Mục tiêu: một sản phẩm chạy được trên **iOS, Android và web thật** — có người lạ
tải về, tự đăng ký, tự dùng, và trả tiền.

Tài liệu này nói **còn thiếu gì** và **theo thứ tự nào**. Nó không mô tả thứ đã
có; phần đó nằm ở `README.md` và `DECISIONS.md`.

---

## Đang có gì

| Phần | Trạng thái |
|---|---|
| Web app Next.js 15, 13 trang | Chạy trên máy, 53 bài e2e + 271 bài đơn vị xanh |
| Backend .NET, 3 service | Chạy trong Docker: Gateway, Expenses, Planning |
| Keycloak, Postgres, RabbitMQ, Mailpit | Chạy trong Docker |
| Đăng nhập, đăng ký, quên mật khẩu | Chạy thật, đã kiểm trên trình duyệt |
| Hệ thiết kế "Sổ công trình" | Xong trang Tổng quan; 12 trang còn lại chưa làm lại |
| Trợ lý đọc sổ, sửa sổ bằng công cụ | Code xong, **chưa một lượt gọi API thật nào** |
| Đọc ảnh biên lai | Code xong, **chưa một lượt gọi API thật nào** |

Hai dòng cuối là lý do `ANTHROPIC_API_KEY` phải được cắm trước khi tính tiếp:
không có nó thì hai tính năng lớn nhất vẫn chỉ đúng trên giấy.

---

## Khoảng cách thật sự

Bước từ "app của một nhà" sang "sản phẩm bán được" **không nằm ở tính năng**.
App hiện đã đủ tính năng cho một gia đình dùng. Thiếu là thiếu những thứ bên
dưới, và chúng lớn hơn mọi thứ đã làm từ đầu dự án tới giờ.

### 1. Tách dữ liệu theo từng khách hàng — việc lớn nhất

`prisma/schema.prisma` hiện **không có khái niệm "của ai"**. App phục vụ đúng
một ngôi nhà, nên mọi câu truy vấn đều không lọc theo chủ.

Bán cho nhiều người nghĩa là mọi bảng, mọi câu truy vấn, mọi server action đều
phải đổi. **Một chỗ sót là gia chủ này nhìn thấy sổ tiền của gia chủ kia** —
loại lỗi không có đường chống chế.

Đây là việc đắt nhất và rủi ro nhất trong cả danh sách. Nó cũng là thứ chặn mọi
thứ khác: không tách được dữ liệu thì không bán được, dù có app điện thoại đẹp
tới đâu.

Chưa làm. Phải quyết trước: tách bằng cột `tenantId` trên mọi bảng, hay mỗi
khách một database.

### 2. Danh tính và đăng nhập

Đang dùng Keycloak tự dựng. Một agent đang nghiên cứu Entra External ID, gồm cả
chuyện cất khoá bí mật ở Azure Key Vault.

Quyết định này **chặn việc 1**: tách dữ liệu theo khách hàng thì phải biết
"khách hàng" là khái niệm của hệ danh tính nào trước đã.

### 3. Thu tiền

Chưa có gì. Cần: gói cước, đăng ký, gia hạn, huỷ, hoá đơn, xử lý thẻ hỏng.

Chỗ vướng riêng của mobile: Apple và Google thu phần trăm trên giao dịch mua
trong ứng dụng, và có quy định về việc được phép thu tiền ngoài app hay không.
Việc này ăn thẳng vào giá bán nên phải tính trước khi đặt giá.

### 4. Đưa lên được và giữ cho chạy

- **CI/CD**: hiện mọi thứ chạy bằng tay trên máy. Cần dựng đường build, kiểm,
  phát hành tự động cho cả web lẫn hai app điện thoại.
- **Hạ tầng thật**: web app và backend .NET đang ở Docker trên máy nhà. Phải
  quyết chạy ở đâu, và chuyển Postgres sang dịch vụ có sao lưu.
- **Sao lưu và phục hồi**: hiện có xuất file thủ công. Khi giữ tiền của người
  lạ thì mất dữ liệu là mất khách, không phải phiền một chút.
- **Giám sát**: không có gì. Hỏng thì không ai biết cho tới khi khách gọi.

### 5. Người lạ dùng được

App đang giả định người dùng là chủ dự án này, với dữ liệu đã seed sẵn. Người
mới tải về sẽ thấy một cái sổ trống và không biết bắt đầu từ đâu.

Cần: màn hình chào, tạo dự án đầu tiên, danh mục hạng mục mặc định, và vài câu
hướng dẫn. Không có phần này thì người ta tải về rồi xoá trong năm phút.

### 6. Pháp lý — bắt buộc để lên store

Apple và Google **không duyệt app thiếu** chính sách quyền riêng tư. Cần thêm:
điều khoản sử dụng, chính sách quyền riêng tư, và khai báo app thu thập dữ liệu
gì.

Dữ liệu chi tiêu của một gia đình là dữ liệu cá nhân, nên có ràng buộc về nơi
lưu trữ và về việc chuyển dữ liệu ra nước ngoài — ảnh hưởng tới việc chọn vùng
máy chủ và chọn nhà cung cấp danh tính.

**Nghị định 13/2023/NĐ-CP, cái tên ai cũng nhắc tới, đã hết hiệu lực từ
01/01/2026.** Khung thay thế do một agent tra cứu: Luật BVDLCN 91/2025/QH15,
NĐ 356/2025 (bãi bỏ NĐ 13), NĐ 330/2026 về xử phạt, và NĐ 333/2026 thay
NĐ 53/2022. Điểm khác quan trọng nhất về mặt thực hành: chuyển dữ liệu ra nước
ngoài là **nộp hồ sơ trong 60 ngày** chứ không phải xin phép trước — tức là
dựng thử và chạy thử không bị chặn, đồng hồ chỉ bắt đầu khi có người dùng thật.

Còn một chỗ chưa ai trả lời được: Điều 19 NĐ 333/2026 buộc lưu tại Việt Nam
email, IP đăng nhập/đăng xuất và tên tài khoản — đúng bộ dữ liệu mà một nhà
cung cấp danh tính nắm giữ. Có hai cách đọc trái ngược về việc nghĩa vụ này là
mặc nhiên hay chỉ khi có yêu cầu, và nguồn thứ cấp nói khác nhau. Nếu cách đọc
nghiêm ngặt đúng thì phương án dùng nhà cung cấp nước ngoài phải thiết kế lại.

Toàn bộ phần này dựa vào nguồn thứ cấp và **phải có người có chuyên môn xem**.
Số điều của NĐ 356 các nguồn ghi khác nhau (18/19/20), nên trước khi làm hồ sơ
thật phải đối chiếu Công báo.

### 7. App điện thoại cho đủ

Một agent đang dựng khung và chứng minh ba thứ chạy được: chụp ảnh, đăng nhập,
một màn hình có số liệu. Còn lại 12 trang chưa port.

---

## Thứ tự

Những việc này **không song song được** như các đợt trước, vì chúng phụ thuộc
nhau theo chuỗi.

```
Danh tính (2) ──► Tách dữ liệu (1) ──► Thu tiền (3) ──► Lên store (6)
                        │
                        └──► Người lạ dùng được (5)

CI/CD + hạ tầng (4) ─── chạy song song được, càng sớm càng đỡ
App điện thoại (7) ──── chờ (2) mới làm xong đăng nhập được
```

**Giai đoạn 1 — chốt nền móng.** Chờ ba agent đang chạy báo về: hướng mobile,
hướng danh tính, và kết quả soát bảo mật. Ba kết quả này quyết định mọi thứ sau.

**Giai đoạn 2 — tách dữ liệu theo khách hàng.** Việc lớn nhất, và không chia
nhỏ cho nhiều agent song song được: một chỗ sót là rò dữ liệu giữa các khách.
Làm tuần tự, kiểm kỹ, có bài kiểm riêng cho việc "khách A không thấy gì của
khách B".

**Giai đoạn 3 — dựng được và giữ được.** CI/CD, hạ tầng, sao lưu, giám sát. Phần
này chia nhỏ song song được.

**Giai đoạn 4 — bán được.** Thu tiền, onboarding, pháp lý, đưa lên store.

---

## Chỗ cần chủ dự án

Ba việc chỉ chủ dự án làm được, phần còn lại không cần hỏi:

1. **Tài khoản Azure** — để chạy thật phần danh tính và hạ tầng.
2. **Đưa lên App Store và Google Play** — cần tài khoản nhà phát triển, và app
   phải qua duyệt.
3. **Bất cứ thứ gì tiêu tiền thật hoặc đẩy ra ngoài không rút lại được** — đăng
   ký dịch vụ tính phí, mua tên miền, đưa repo lên GitHub công khai, deploy ra
   internet thật.

`ANTHROPIC_API_KEY` thì chưa chặn gì: không có nó app vẫn chạy, chỉ là hai tính
năng AI lui về bộ phân tích từ khoá và chưa ai kiểm được chúng đúng tới đâu.
