import { execFileSync } from "node:child_process";
import { join } from "node:path";

/** Dựng lại database E2E từ đầu trước mỗi lần chạy, để kết quả luôn giống nhau. */
export default function globalSetup(): void {
  const url = `file:${join(process.cwd(), "prisma", "e2e.db").replace(/\\/g, "/")}`;
  const env = { ...process.env, DATABASE_URL: url };

  const run = (script: string, args: string[]) =>
    execFileSync(process.execPath, [join("node_modules", script), ...args], {
      env,
      stdio: "inherit",
    });

  run("prisma/build/index.js", ["db", "push", "--force-reset", "--skip-generate"]);
  run("tsx/dist/cli.mjs", ["prisma/seed.ts"]);

  // Database thứ hai: dự án hoàn toàn trống, để kiểm tra màn hình lúc chưa có
  // dữ liệu (mục 7 — trạng thái rỗng phải chỉ việc cần làm tiếp).
  const emptyUrl = `file:${join(process.cwd(), "prisma", "e2e-empty.db").replace(/\\/g, "/")}`;
  const emptyEnv = { ...process.env, DATABASE_URL: emptyUrl };
  const runEmpty = (script: string, args: string[]) =>
    execFileSync(process.execPath, [join("node_modules", script), ...args], {
      env: emptyEnv,
      stdio: "inherit",
    });
  runEmpty("prisma/build/index.js", ["db", "push", "--force-reset", "--skip-generate"]);
  runEmpty("tsx/dist/cli.mjs", ["scripts/seed-empty.ts"]);
}
