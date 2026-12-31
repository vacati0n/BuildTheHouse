# Đường đi tới sản phẩm thật

Mục tiêu: một sản phẩm chạy được trên **iOS, Android và web thật** — có người lạ
tải về, tự đăng ký, tự dùng, và trả tiền.

Tài liệu này nói **còn thiếu gì** và **theo thứ tự nào**. Nó không mô tả thứ đã
có; phần đó nằm ở `README.md` và `DECISIONS.md`.

---

## Đang có gì

| Phần | Trạng thái |
|---|---|
| Web app Next.js 15, 14 trang | Chạy trên máy, 73 bài e2e + 427 bài đơn vị xanh |
| Backend .NET, 4 service | Gateway, Identity, Expenses, Planning — 84 bài xanh |
| Postgres, RabbitMQ, Mailpit | Chạy trong Docker (Keycloak đã rời đường chạy) |
| Đăng nhập, đăng ký | Qua Identity service, chạy thật. Quên mật khẩu: chưa có |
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

**ĐÃ XONG (2026-12-16).** Chọn cột `projectId` trên mọi bảng, không phải mỗi
khách một database. Làm trong bốn đợt:

1. Nền: `projectId`, `Account`, `Membership`, lớp bọc Prisma client extension
   tự thêm `where: { projectId }` và đóng dấu `data.projectId`. Ngữ cảnh mang
   bằng `AsyncLocalStorage`.
2. Nối ngữ cảnh vào rìa ngoài: `ownerAction()` bọc 31 Server Action, nên không
   viết được action mới mà quên lọc — quên là action đó không chạy nổi một lần.
3. Khoá ngoại ghép `(projectId, id)` trên 19 quan hệ: database tự từ chối mọi
   dòng trỏ chéo dự án. Thử bằng SQL thô, đi vòng cả Prisma lẫn lớp bọc, vẫn bị
   chặn.
4. Giao diện: chọn dự án, tạo dự án, mời bằng link dùng một lần, gỡ thành viên.

77 bài kiểm riêng cho ranh giới dự án (43 bài cô lập + 34 bài chuyển/mời), cộng
`npm run db:check-refs` soát ba câu sau mỗi lần nâng cấp schema.

Còn hở, ghi trong DECISIONS.md: `$queryRaw` vẫn thấy cả hai nhà (khoá ngoại chỉ
chặn GHI sai, không lọc ĐỌC); `Account` và `Membership` cố ý ngoài ranh giới.

### 2. Danh tính và đăng nhập

**Đã chuyển sang XayNha.Identity.Api** (service .NET, cổng 8003). Keycloak
không còn nằm trên đường đăng nhập của web lẫn của backend. Chi tiết trong
`DECISIONS.md` và `backend/DECISIONS.md`.

Kết luận của nghiên cứu Entra (`DECISIONS-ENTRA.md`, commit `3ffe9d2`) là thứ
định hình thiết kế này: vai trò phải nằm trong database của app, không nằm ở
nhà cung cấp danh tính. App role của Entra gán cho cặp (người dùng, ứng dụng),
không có chỗ nhét "của dự án nào", và giới hạn 700 định nghĩa quyền mỗi app
registration nghĩa là 350 gia chủ là hết chỗ. Keycloak y hệt. Nên Identity là
người cấp token duy nhất, còn Entra — khi có tenant — là một đường đăng nhập
của nó, không phải người cấp token thứ hai.

**Chưa chạy:** đường Entra (`lib/entra*.ts`, `/identity/dang-nhap/microsoft`)
là mã chưa từng chạy một lần nào — chưa có tenant Azure. `HUONG-DAN-AZURE.md`
có sáu bước để dựng.

**Mất so với Keycloak:** chưa có đặt lại mật khẩu, chưa có xác minh email,
chưa có giao diện cấp quyền (hiện là một lệnh `curl`). Ghi trong `DECISIONS.md`.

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
