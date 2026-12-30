/**
 * BẢN MẪU — ánh xạ vai trò của Entra External ID sang vai trò của app.
 *
 * Đây là chỗ đáng xem kỹ nhất của cả việc đổi nhà cung cấp danh tính, và cũng
 * là chỗ mà câu trả lời đúng lại phụ thuộc vào một quyết định nằm ngoài phạm
 * vi đăng nhập: app phục vụ MỘT nhà hay NHIỀU nhà.
 *
 * File này không import `server-only` và không đụng database, để unit test
 * chạy được mà không cần dựng gì. Đó cũng là cách `lib/auth.ts` đang tách
 * `mapRealmRoles` ra khỏi phần cookie.
 *
 * ======================================================================
 * CHẶNG 1 — VẪN MỘT NHÀ: ánh xạ thẳng, đổi đúng một dòng
 * ======================================================================
 *
 * Keycloak và Entra khác nhau ở ba điểm, nhưng chỉ điểm thứ nhất chạm vào
 * `lib/auth.ts`:
 *
 *   |                 | Keycloak                     | Entra External ID        |
 *   |-----------------|------------------------------|--------------------------|
 *   | Tên khái niệm   | realm role                   | app role                 |
 *   | Nằm ở token nào | access token                 | ID token                 |
 *   | Đường claim     | `realm_access.roles[]`       | `roles[]` (mảng phẳng)   |
 *   | Gán cho ai      | Users → Role mapping         | Enterprise app → Users and groups |
 *   | Gán cho nhóm    | có, trong giao diện          | CÓ, nhưng chỉ qua Microsoft Graph |
 *
 * Về mặt dữ liệu thì cả hai đều cho ra "một mảng chuỗi", nên hàm
 * `mapRealmRoles` trong `lib/auth.ts` DÙNG LẠI ĐƯỢC NGUYÊN XI — nó nhận
 * `string[]`, không quan tâm mảng đó lấy từ đâu. Thứ phải đổi là chỗ MÓC mảng
 * ra khỏi token, và chỗ đó nằm ở `lib/oidc.ts#readClaims`, không phải
 * `lib/auth.ts`.
 *
 * Nói cho gọn: ở chặng 1, `lib/auth.ts` KHÔNG CẦN ĐỔI GÌ. Đó là kết quả của
 * việc nó đã tách sẵn phần ánh xạ ra khỏi phần đọc token — một quyết định cũ
 * giờ mới trả lãi.
 *
 * Một chỗ phải đổi thật, nhưng không nằm trong mã: trong app registration
 * phải đặt `appRoles` với `value` ĐÚNG CHỮ `owner` và `viewer` (chữ thường,
 * không dấu cách). Entra so khớp phân biệt hoa thường. Đặt `Owner` là
 * `mapRealmRoles` trả null và mọi người bị chặn ở cửa, với thông báo
 * "không có vai trò" — đúng kiểu lỗi mà người ta đi sửa nhầm chỗ cả buổi.
 *
 * ======================================================================
 * CHẶNG 2 — NHIỀU NHÀ: ánh xạ thẳng SAI, và sai về bản chất
 * ======================================================================
 *
 * Bán cho nhiều gia chủ thì `owner` / `viewer` thôi không còn đủ nghĩa, vì
 * câu hỏi đổi từ "người này là chủ hay khách" thành "người này là chủ CỦA
 * NHÀ NÀO".
 *
 * App role của Entra gán cho cặp (người dùng, ứng dụng). Nó không có chỗ để
 * nhét "của dự án nào" vào. Muốn ép thì phải sinh một app role cho mỗi dự án —
 * `owner:proj_abc`, `viewer:proj_abc` — và đó là một ngõ cụt có thể chứng
 * minh bằng con số:
 *
 *   - Giới hạn cứng 700 định nghĩa quyền cho mỗi application/service principal
 *     (appRoles dùng chung hạn mức với delegated scope). 350 gia chủ là hết.
 *     Nguồn: learn.microsoft.com/entra/identity-platform/howto-add-app-roles-in-apps,
 *     mục "App role limits", tra 16/12/2026.
 *   - Mọi lần tạo dự án mới thành một lần ghi vào app registration qua Graph —
 *     một thao tác quản trị, chạy trong đường người dùng bấm nút "Tạo dự án".
 *   - Token phình theo số dự án của người dùng.
 *   - Và thứ tệ nhất: quyền của app nằm ở nhà cung cấp danh tính. Muốn biết
 *     ai xem được sổ nào phải đi hỏi Microsoft, không đọc được bằng một câu
 *     SQL. Rời đi thì mang theo không được.
 *
 * Nên ở chặng 2, vai trò phải chuyển vào database của app. Entra chỉ còn trả
 * lời đúng một câu: "người đang gõ cửa là ai" (`sub`). Còn "được làm gì với
 * nhà nào" là việc của bảng `Membership` bên dưới.
 *
 * Điều đáng nói: KẾT LUẬN NÀY KHÔNG PHỤ THUỘC VÀO VIỆC CHỌN MICROSOFT.
 * Keycloak cũng vậy — realm role cũng là phẳng, cũng không có chỗ cho
 * "của dự án nào". Tức là công chuyển vai trò vào DB phải làm dù ở lại hay ra
 * đi, và nó thuộc về phần "tách dữ liệu theo gia chủ", không phải phần "đổi
 * đăng nhập". Hai việc này hay bị gộp làm một khi ước lượng, và đó là lý do
 * con số ước lượng thường hụt.
 */

export type Role = "owner" | "viewer";

/**
 * CHẶNG 1 — y hệt `mapRealmRoles` trong `lib/auth.ts`, chép lại để bản mẫu tự
 * đứng được. Giữ nguyên quy tắc "không có vai trò thì không vào được", kể cả
 * khi tài khoản hợp lệ với Entra: tenant ngoài có thể phục vụ nhiều app.
 */
export function mapEntraAppRoles(roles: string[]): Role | null {
  if (roles.includes("owner")) return "owner";
  if (roles.includes("viewer")) return "viewer";
  return null;
}

/**
 * CHẶNG 2 — hình dạng mà vai trò sẽ có khi bán cho nhiều nhà.
 *
 * Chưa nối vào đâu cả: đây là bản phác để con số ước lượng công ở
 * DECISIONS-ENTRA.md có thứ để đối chiếu, và để thấy rõ chỗ nào là việc của
 * nhà cung cấp danh tính, chỗ nào là việc của app.
 *
 * Bảng Prisma tương ứng (CHƯA thêm vào `prisma/schema.prisma` — thêm là đụng
 * vào thứ 53 bài e2e đang dựa vào):
 *
 *   model Account {
 *     id        String   @id @default(cuid())
 *     /// `sub` của ID token. Entra phát riêng cho từng app nên nó ổn định
 *     /// với app này, và không lộ định danh người dùng sang app khác.
 *     subject   String   @unique
 *     email     String
 *     createdAt DateTime @default(now())
 *     memberships Membership[]
 *   }
 *
 *   model Membership {
 *     id        String @id @default(cuid())
 *     accountId String
 *     projectId String
 *     /// owner | viewer
 *     role      String
 *     account   Account @relation(fields: [accountId], references: [id], onDelete: Cascade)
 *     project   Project @relation(fields: [projectId], references: [id], onDelete: Cascade)
 *     @@unique([accountId, projectId])
 *     @@index([projectId])
 *   }
 */
export interface Membership {
  projectId: string;
  role: Role;
}

/**
 * Vai trò của một người trong MỘT dự án cụ thể.
 *
 * Trả null nghĩa là người này không có phần trong dự án đó — và chỗ gọi phải
 * đối xử y như "không tồn tại dự án", chứ không phải "không có quyền". Nói
 * "bạn không có quyền xem dự án X" đã là tiết lộ rằng dự án X có thật.
 */
export function roleInProject(memberships: Membership[], projectId: string): Role | null {
  return memberships.find((m) => m.projectId === projectId)?.role ?? null;
}
