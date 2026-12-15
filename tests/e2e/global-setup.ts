import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { KC_DB_URL, READY_FILE, probeKeycloak } from "./keycloak-env";

function dungDb(url: string, seed: string): void {
  const env = { ...process.env, DATABASE_URL: url };
  const run = (script: string, args: string[]) =>
    execFileSync(process.execPath, [join("node_modules", script), ...args], {
      env,
      stdio: "inherit",
    });
  run("prisma/build/index.js", ["db", "push", "--force-reset", "--skip-generate"]);
  run("tsx/dist/cli.mjs", [seed]);
}

/** Dựng lại database E2E từ đầu trước mỗi lần chạy, để kết quả luôn giống nhau. */
export default async function globalSetup(): Promise<void> {
  const db = (name: string) => `file:${join(process.cwd(), "prisma", name).replace(/\\/g, "/")}`;

  dungDb(db("e2e.db"), "prisma/seed.ts");

  // Database thứ hai: dự án hoàn toàn trống, để kiểm tra màn hình lúc chưa có
  // dữ liệu (mục 7 — trạng thái rỗng phải chỉ việc cần làm tiếp).
  dungDb(db("e2e-empty.db"), "scripts/seed-empty.ts");

  // Database thứ ba: cho luồng Keycloak. Tách riêng vì các kịch bản ở đó tạo
  // và xoá phiên liên tục, không nên lẫn vào database của 7 kịch bản chính.
  dungDb(KC_DB_URL, "prisma/seed.ts");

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
