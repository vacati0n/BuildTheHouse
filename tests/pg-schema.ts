/**
 * Mỗi bộ kiểm thử một SCHEMA riêng, trong một DATABASE riêng.
 *
 * Trên SQLite, "một database mới" là một file mới: rẻ, cô lập hoàn toàn, xoá là
 * xong. Postgres không có khái niệm đó. `prisma db push --force-reset` XOÁ SẠCH
 * cái nó đang trỏ tới — và Vitest chạy các file test SONG SONG. Hai file cùng
 * trỏ một chỗ là chúng xoá dữ liệu của nhau giữa chừng, lỗi ra ngẫu nhiên,
 * không lặp lại được.
 *
 * Cách ở đây: giữ nguyên chạy song song, nhưng mỗi file test đặt tên schema
 * riêng. Đã đo tận mắt: `?schema=t_probe` thì `--force-reset` chỉ xoá đúng
 * schema `t_probe`, schema khác trong cùng database không suy suyển. Nhờ vậy
 * bộ test không chậm đi một giây nào so với thời SQLite.
 *
 * Hai lớp chắn, vì cái giá của nhầm lẫn ở đây là mất sổ chi thật:
 *   1. Test KHÔNG BAO GIỜ chạy trong database của `npm run dev`. Mặc định là
 *      `<tên database>_test`, và nếu ai đó trỏ `TEST_DATABASE_URL` về đúng
 *      database thật thì hàm dưới ném lỗi chứ không chạy.
 *   2. Tên schema phải khớp `^[a-z][a-z0-9_]*$` — nó đi thẳng vào câu
 *      `DROP SCHEMA`, không có chỗ cho dấu nháy.
 *
 * Đổi lại: cần Docker chạy mới kiểm thử được. Thời SQLite thì không — file
 * luôn có đó. Xem README mục "Yêu cầu".
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const TEN_HOP_LE = /^[a-z][a-z0-9_]*$/;

/**
 * Đọc một biến từ môi trường, không có thì đọc `.env` ở gốc dự án.
 *
 * Vitest KHÔNG tự nạp `.env` vào `process.env` (Vite chỉ đưa biến `VITE_` vào
 * `import.meta.env`). Nên tự đọc, y như `tests/e2e/keycloak-env.ts` đọc
 * `backend/infra/.env`.
 */
function docEnv(ten: string): string | undefined {
  const san = process.env[ten];
  if (san) return san;
  const file = join(process.cwd(), ".env");
  if (!existsSync(file)) return undefined;
  for (const dong of readFileSync(file, "utf8").split(/\r?\n/)) {
    if (dong.trimStart().startsWith("#")) continue;
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(dong);
    if (m && m[1] === ten) {
      const v = m[2]!.trim().replace(/^["']|["']$/g, "");
      return v || undefined;
    }
  }
  return undefined;
}

/** `host:cổng/tên-database` — đủ để so hai URL có trỏ cùng một chỗ không. */
function noiTro(url: string): string {
  const u = new URL(url);
  return `${u.host}${u.pathname}`;
}

/**
 * Nhớ lại kết quả lần đầu.
 *
 * Bắt buộc, không phải để nhanh: mấy file test đặt `process.env.DATABASE_URL`
 * trỏ vào schema của chính nó ngay sau `dungSchema()`. Tính lại sau lúc đó thì
 * lớp chắn "test không được trỏ vào database thật" so hai URL đã bằng nhau và
 * ném lỗi oan — mất luôn bước dọn schema ở `afterAll`.
 */
let goc: string | undefined;

/** URL gốc của database dành cho kiểm thử, CHƯA có schema. */
function urlGoc(): string {
  if (goc !== undefined) return goc;
  goc = tinhUrlGoc();
  return goc;
}

function tinhUrlGoc(): string {
  const rieng = docEnv("TEST_DATABASE_URL");
  const that = docEnv("DATABASE_URL");

  let url: string;
  if (rieng) {
    url = rieng;
  } else {
    if (!that) {
      throw new Error(
        "Không có TEST_DATABASE_URL lẫn DATABASE_URL. Chép .env.example thành .env " +
          "rồi chạy: cd backend/infra && docker compose up -d",
      );
    }
    // Suy ra `<tên database>_test` từ database thật. Cùng máy chủ, cùng tài
    // khoản, chỉ khác tên — không ai phải khai thêm một dòng cấu hình nữa.
    const u = new URL(that);
    u.pathname = `${u.pathname}_test`;
    u.searchParams.delete("schema");
    url = u.toString();
  }

  if (that && noiTro(url) === noiTro(that)) {
    throw new Error(
      `TEST_DATABASE_URL đang trỏ đúng database của app (${noiTro(url)}). ` +
        "`prisma db push --force-reset` sẽ xoá sạch nó. Đổi sang một database khác.",
    );
  }
  return url;
}

/** URL của một schema cụ thể trong database kiểm thử. */
export function urlCuaSchema(schema: string): string {
  if (!TEN_HOP_LE.test(schema)) {
    throw new Error(`Tên schema không hợp lệ: ${schema} (chỉ a–z, 0–9 và gạch dưới)`);
  }
  const u = new URL(urlGoc());
  u.searchParams.set("schema", schema);
  return u.toString();
}

/**
 * Dựng lại schema từ đầu: xoá sạch, tạo lại bảng, rồi nạp seed nếu có.
 * Trả về `DATABASE_URL` trỏ vào schema đó.
 */
export function dungSchema(schema: string, seed?: string, oNao = false): string {
  const url = urlCuaSchema(schema);
  const env = { ...process.env, DATABASE_URL: url };
  const chay = (script: string, args: string[]) =>
    execFileSync(process.execPath, [join("node_modules", script), ...args], {
      env,
      stdio: oNao ? "inherit" : "ignore",
    });

  chay("prisma/build/index.js", ["db", "push", "--force-reset", "--skip-generate"]);
  if (seed) chay("tsx/dist/cli.mjs", [seed]);
  return url;
}

/**
 * Dọn schema sau khi chạy xong. Hỏng thì kệ — đừng làm đỏ một bài kiểm đã
 * chạy xong vì chuyện dọn dẹp; lần chạy sau `--force-reset` cũng xoá lại.
 */
export async function xoaSchema(schema: string): Promise<void> {
  if (!TEN_HOP_LE.test(schema)) return;
  try {
    const { PrismaClient } = await import("@prisma/client");
    const p = new PrismaClient({ datasources: { db: { url: urlCuaSchema("public") } } });
    try {
      await p.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    } finally {
      await p.$disconnect();
    }
  } catch {
    /* dọn không được thì thôi */
  }
}
