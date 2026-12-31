import { writeFileSync } from "node:fs";
import { dungSchema } from "../pg-schema";
import { HONG_SCHEMA, ID_SCHEMA, READY_FILE, batBuocChay, probeIdentity } from "./identity-env";
import { E2E_SCHEMA, EMPTY_SCHEMA } from "./schemas";

/**
 * Dựng lại bốn schema E2E từ đầu trước mỗi lần chạy, để kết quả luôn giống nhau.
 *
 * Thời SQLite đây là những FILE .db. Postgres không có khái niệm đó, nên mỗi file
 * thành một SCHEMA trong database kiểm thử — xem `tests/pg-schema.ts`.
 */
export default async function globalSetup(): Promise<void> {
  dungSchema(E2E_SCHEMA, "prisma/seed.ts", true);

  // Schema thứ hai: dự án hoàn toàn trống, để kiểm tra màn hình lúc chưa có
  // dữ liệu (mục 7 — trạng thái rỗng phải chỉ việc cần làm tiếp).
  dungSchema(EMPTY_SCHEMA, "scripts/seed-empty.ts", true);

  // Schema thứ ba: cho luồng Identity. Tách riêng vì các kịch bản ở đó tạo
  // và xoá phiên liên tục, không nên lẫn vào dữ liệu của 7 kịch bản chính.
  dungSchema(ID_SCHEMA, "prisma/seed.ts", true);

  // Schema thứ tư: máy chủ có Identity chết, để kiểm cửa sau OWNER_PASSWORD.
  dungSchema(HONG_SCHEMA, "prisma/seed.ts", true);

  // Dò Identity một lần ở đây rồi ghi ra file: các spec phải quyết định bỏ qua
  // hay không ngay lúc nạp, mà lúc đó thì không await được. Bước dò này cũng
  // dựng luôn hai tài khoản thử, y hệt bước 0 của backend/scripts-smoke.sh.
  const ready = await probeIdentity();
  writeFileSync(READY_FILE, JSON.stringify(ready, null, 2));
  console.log(
    ready.ok
      ? `[identity] san sang${ready.backendUrl ? " (co ca gateway .NET)" : " (khong co gateway .NET — hai bai lam moi token se bo qua)"}`
      : `[identity] BO QUA: ${ready.reason}`,
  );

  if (!ready.ok && batBuocChay()) {
    throw new Error(
      `E2E_IDENTITY_BAT_BUOC=1 nhung nhom Identity khong chay duoc: ${ready.reason}`,
    );
  }
}
