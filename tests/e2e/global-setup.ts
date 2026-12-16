import { writeFileSync } from "node:fs";
import { dungSchema } from "../pg-schema";
import { KC_SCHEMA, READY_FILE, probeKeycloak } from "./keycloak-env";
import { E2E_SCHEMA, EMPTY_SCHEMA } from "./schemas";

/**
 * Dựng lại ba schema E2E từ đầu trước mỗi lần chạy, để kết quả luôn giống nhau.
 *
 * Thời SQLite đây là ba FILE .db. Postgres không có khái niệm đó, nên ba file
 * thành ba SCHEMA trong database kiểm thử — xem `tests/pg-schema.ts`.
 */
export default async function globalSetup(): Promise<void> {
  dungSchema(E2E_SCHEMA, "prisma/seed.ts", true);

  // Schema thứ hai: dự án hoàn toàn trống, để kiểm tra màn hình lúc chưa có
  // dữ liệu (mục 7 — trạng thái rỗng phải chỉ việc cần làm tiếp).
  dungSchema(EMPTY_SCHEMA, "scripts/seed-empty.ts", true);

  // Schema thứ ba: cho luồng Keycloak. Tách riêng vì các kịch bản ở đó tạo
  // và xoá phiên liên tục, không nên lẫn vào dữ liệu của 7 kịch bản chính.
  dungSchema(KC_SCHEMA, "prisma/seed.ts", true);

  // Dò Keycloak một lần ở đây rồi ghi ra file: các spec phải quyết định bỏ qua
  // hay không ngay lúc nạp, mà lúc đó thì không await được.
  const ready = await probeKeycloak();
  writeFileSync(READY_FILE, JSON.stringify(ready, null, 2));
  console.log(
    ready.ok
      ? `[keycloak] san sang${ready.backendUrl ? " (co ca gateway .NET)" : " (khong co gateway .NET)"}`
      : `[keycloak] BO QUA: ${ready.reason}`,
  );
}
