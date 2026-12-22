import { createHash, randomBytes } from "node:crypto";

/**
 * Sinh và băm token lời mời — hai hàm thuần, tách khỏi `lib/invites.ts`.
 *
 * Vì sao tách: `lib/invites.ts` mang `import "server-only"` và `next/headers`,
 * nên chỉ nạp được bên trong Next. Bài kiểm end-to-end chạy bằng Node thuần
 * (Playwright) nên không nạp nổi nó, mà vẫn cần gieo một lời mời thật vào
 * database để đi qua đúng cửa `/invite/<token>`.
 *
 * Cách còn lại là chép công thức băm vào bài kiểm. Không chọn: hôm nào đổi
 * cách băm thì bài kiểm vẫn xanh trong khi app đã khác — một bài kiểm nói dối
 * còn tệ hơn không có bài kiểm.
 *
 * File này KHÔNG có `server-only` để Node thuần nạp được. An toàn, vì ở đây
 * không có bí mật nào: `randomBytes` và `sha256` là hàm thư viện chuẩn, và cả
 * hai đều không đọc database, không đọc cookie, không đọc biến môi trường.
 * Mọi luật về lời mời vẫn nằm nguyên ở `lib/invites.ts`.
 */

/** 32 byte ngẫu nhiên thật. KHÔNG `Math.random` — xem ghi chú ở `lib/invites.ts`. */
export function newInviteToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Database chỉ giữ cái này, không giữ token. */
export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
