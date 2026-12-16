/**
 * Chuyển toàn bộ dữ liệu từ file SQLite cũ sang Postgres.
 *
 * Chạy được nhiều lần. Dùng:
 *
 *   npm run db:chuyen                      # đọc prisma/dev.db, ghi vào DATABASE_URL
 *   npm run db:chuyen -- --tu C:/sao-luu/dev.db
 *   npm run db:chuyen -- --lam-lai         # bên Postgres đã có dòng: xoá sạch rồi chuyển lại
 *
 * Thứ tự đúng:
 *   1. SAO CHÉP file .db ra chỗ khác rồi trỏ `--tu` vào bản sao. Script này chỉ
 *      ĐỌC file nguồn, nhưng một bản sao vẫn rẻ hơn một buổi làm lại.
 *   2. npx prisma db push --skip-generate       (dựng bảng bên Postgres)
 *   3. npm run db:chuyen
 *   4. npm run db:check-refs
 *
 * Ba cái bẫy mà script này cố ý đi vòng:
 *
 * - **Tiền.** VND là `BigInt`, và `budget` tới hàng tỉ. `node:sqlite` mặc định
 *   trả số nguyên về kiểu `number` của JavaScript — đủ chỗ cho 2,5 tỉ, nhưng
 *   "đủ chỗ" không phải là "chắc chắn". Nên bật `setReadBigInts(true)`: mọi số
 *   nguyên ra khỏi SQLite đều là `bigint`, không đi qua float một bước nào.
 *
 * - **`@updatedAt`.** Prisma TỰ ĐẶT cột này mỗi lần `create`. Đi qua
 *   `createMany` là mọi dòng mang dấu thời gian của hôm chuyển, mất sạch ngày
 *   tháng thật. Nên ghi bằng `INSERT` thô có tham số: không có phép màu nào ở
 *   giữa, cột nào vào cột nấy.
 *
 * - **`db push` im lặng.** Nó báo "in sync" rất nhanh kể cả khi chẳng có gì
 *   đúng. Nên script đếm TỪNG BẢNG trước, đếm lại TỪNG BẢNG sau, và so. Không
 *   khớp một dòng là dừng, và vì toàn bộ nằm trong một giao dịch nên bên đích
 *   không còn lại thứ gì dở dang.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { Prisma, PrismaClient } from "@prisma/client";

/**
 * Thứ tự ghi: cha trước, con sau. Không nhờ Prisma đoán hộ — khoá ngoại ghép
 * `(projectId, id)` từ chối ngay lúc ghi, nên sai thứ tự là lỗi, không phải là
 * chậm.
 */
const THU_TU = [
  "Project",
  "Account",
  "Membership",
  "Invite",
  "CategoryGroup",
  "Item",
  "Vendor",
  "Contract",
  "Milestone",
  "Variation",
  "PlanLine",
  "Expense",
  "ExpenseAllocation",
  "Attachment",
  "AuditLog",
  "KeywordRule",
  "ShareLink",
  "AuthSession",
] as const;

/**
 * Con số của sổ chi thật, chép lại từ lần đếm ngày 16/12/2026. Không dùng để
 * ĐÁNH TRƯỢT — sổ còn ghi tiếp, ngày mai những số này đều khác. Chỉ để nếu
 * khác thì người chạy nhìn thấy mà đối chiếu.
 */
const DA_GHI = { expense: 134, keywordRule: 307, daChi: 2_243_690_810n };

/** Mỗi lần `INSERT` tối đa bấy nhiêu dòng — Postgres chặn ở 65.535 tham số. */
const LO = 200;

interface CotModel {
  ten: string;
  kieu: string;
}

/** Tên bảng → danh sách cột vô hướng, lấy thẳng từ schema Prisma. */
function doCot(): Map<string, CotModel[]> {
  const m = new Map<string, CotModel[]>();
  for (const model of Prisma.dmmf.datamodel.models) {
    m.set(
      model.name,
      model.fields
        .filter((f) => f.kind === "scalar")
        .map((f) => ({ ten: f.name, kieu: f.type })),
    );
  }
  return m;
}

/** SQLite lưu lỏng lẻo; Postgres chặt. Đây là chỗ hai bên gặp nhau. */
function doiKieu(gia: unknown, kieu: string, bang: string, cot: string): unknown {
  if (gia === null || gia === undefined) return null;
  switch (kieu) {
    case "BigInt":
      // Đã là bigint nhờ setReadBigInts. Nếu không thì có gì đó rất sai.
      if (typeof gia !== "bigint") throw new Error(`${bang}.${cot}: mong bigint, nhận ${typeof gia}`);
      return gia;
    case "Int":
      return Number(gia as bigint);
    case "Boolean":
      return gia === 1n || gia === 1 || gia === true;
    case "DateTime":
      // Prisma lưu DateTime trong SQLite bằng số mili-giây từ epoch.
      if (typeof gia === "bigint" || typeof gia === "number") return new Date(Number(gia));
      return new Date(String(gia));
    case "Float":
      return Number(gia as bigint);
    default:
      return String(gia);
  }
}

/** Che mật khẩu trước khi in ra màn hình. */
function noiTro(url: string): string {
  try {
    const u = new URL(url);
    return `${u.host}${u.pathname} (schema ${u.searchParams.get("schema") ?? "public"})`;
  } catch {
    return "(không đọc được DATABASE_URL)";
  }
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const lamLai = argv.includes("--lam-lai");
  const i = argv.indexOf("--tu");
  const nguon = i >= 0 ? argv[i + 1] : join(process.cwd(), "prisma", "dev.db");

  if (!nguon || !existsSync(nguon)) {
    console.error(`✗ Không thấy file SQLite: ${nguon}`);
    process.exitCode = 1;
    return;
  }
  const dich = process.env.DATABASE_URL ?? "";
  if (!dich.startsWith("postgres")) {
    console.error("✗ DATABASE_URL không trỏ vào Postgres. Sửa .env rồi chạy lại.");
    process.exitCode = 1;
    return;
  }

  console.log(`Nguồn : ${nguon}`);
  console.log(`Đích  : ${noiTro(dich)}`);
  console.log("");

  const sqlite = new DatabaseSync(nguon, { readOnly: true });
  const prisma = new PrismaClient();
  const cot = doCot();

  try {
    // ---- Đếm TRƯỚC, cả hai bên ------------------------------------------
    const bangSqlite = new Set(
      sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type='table'")
        .all()
        .map((r) => String((r as { name: unknown }).name)),
    );

    const truoc = new Map<string, number>();
    for (const bang of THU_TU) {
      if (!bangSqlite.has(bang)) {
        console.error(`✗ File SQLite không có bảng "${bang}". Nguồn này không khớp schema hiện tại.`);
        process.exitCode = 1;
        return;
      }
      const r = sqlite.prepare(`SELECT COUNT(*) AS n FROM "${bang}"`).get() as { n: unknown };
      truoc.set(bang, Number(r.n));
    }

    let dangCo = 0;
    for (const bang of THU_TU) {
      const [r] = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
        `SELECT COUNT(*) AS n FROM "${bang}"`,
      );
      dangCo += Number(r?.n ?? 0);
    }

    const tongNguon = [...truoc.values()].reduce((a, b) => a + b, 0);
    console.log("Bên SQLite:");
    for (const bang of THU_TU) console.log(`  ${bang.padEnd(18)} ${truoc.get(bang)}`);
    console.log(`  ${"TỔNG".padEnd(18)} ${tongNguon}`);
    console.log("");

    if (dangCo > 0 && !lamLai) {
      console.error(
        `✗ Bên Postgres đã có ${dangCo} dòng. Dừng lại để khỏi nhập đôi.\n` +
          "  Muốn xoá sạch rồi chuyển lại thì chạy: npm run db:chuyen -- --lam-lai",
      );
      process.exitCode = 1;
      return;
    }

    // ---- Chuyển, trong MỘT giao dịch -------------------------------------
    // Hỏng giữa chừng thì không còn lại dòng nào dở dang để phải đoán.
    await prisma.$transaction(
      async (tx) => {
        if (dangCo > 0) {
          console.log(`Xoá ${dangCo} dòng đang có bên Postgres…`);
          for (const bang of [...THU_TU].reverse()) {
            await tx.$executeRawUnsafe(`DELETE FROM "${bang}"`);
          }
        }

        for (const bang of THU_TU) {
          const cols = cot.get(bang);
          if (!cols) throw new Error(`Schema Prisma không có model "${bang}"`);
          const doc = sqlite.prepare(`SELECT * FROM "${bang}"`);
          doc.setReadBigInts(true);
          const rows = doc.all();
          if (rows.length === 0) {
            console.log(`  ${bang.padEnd(18)} 0`);
            continue;
          }

          const danhSachCot = cols.map((c) => `"${c.ten}"`).join(",");
          for (let b = 0; b < rows.length; b += LO) {
            const lo = rows.slice(b, b + LO);
            const thamSo: unknown[] = [];
            const cho: string[] = [];
            for (const row of lo) {
              const r = row as Record<string, unknown>;
              cho.push(`(${cols.map((_, k) => `$${thamSo.length + k + 1}`).join(",")})`);
              for (const c of cols) thamSo.push(doiKieu(r[c.ten], c.kieu, bang, c.ten));
            }
            await tx.$executeRawUnsafe(
              `INSERT INTO "${bang}" (${danhSachCot}) VALUES ${cho.join(",")}`,
              ...thamSo,
            );
          }
          console.log(`  ${bang.padEnd(18)} ${rows.length}`);
        }
      },
      { timeout: 120_000 },
    );
    console.log("");

    // ---- Đếm LẠI và so từng bảng ----------------------------------------
    // `db push` từng báo "in sync" trong 1,14 giây rồi để 134 khoản chi mồ côi.
    // Từ đó không tin lời báo nào nữa, chỉ tin số đếm.
    let lech = 0;
    for (const bang of THU_TU) {
      const [r] = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
        `SELECT COUNT(*) AS n FROM "${bang}"`,
      );
      const sau = Number(r?.n ?? 0);
      const mong = truoc.get(bang)!;
      if (sau !== mong) {
        lech++;
        console.error(`✗ ${bang}: SQLite ${mong} dòng, Postgres ${sau} dòng.`);
      }
    }
    if (lech > 0) {
      console.error(`\n✗ ${lech} bảng lệch số dòng. ĐỪNG dùng database này.`);
      process.exitCode = 1;
      return;
    }
    console.log(`✓ ${THU_TU.length} bảng khớp từng dòng một — tổng ${tongNguon} dòng.`);

    // ---- Vài con số thật, đếm ở CẢ HAI bên rồi so ------------------------
    const docTien = sqlite.prepare(
      `SELECT COALESCE(SUM("amount"),0) AS tong, COUNT(*) AS n FROM "Expense"
        WHERE "deletedAt" IS NULL AND "status" = 'PAID' AND "amount" IS NOT NULL`,
    );
    docTien.setReadBigInts(true);
    const sq = docTien.get() as { tong: bigint; n: bigint };

    const [pg] = await prisma.$queryRawUnsafe<{ tong: bigint; n: bigint }[]>(
      `SELECT COALESCE(SUM("amount"),0)::bigint AS tong, COUNT(*) AS n FROM "Expense"
        WHERE "deletedAt" IS NULL AND "status" = 'PAID' AND "amount" IS NOT NULL`,
    );
    const soChi = await prisma.expense.count();
    const soTuKhoa = await prisma.keywordRule.count();
    const nganSach = (await prisma.project.findFirst())?.budget;

    const vnd = (n: bigint) => n.toLocaleString("vi-VN");
    console.log("");
    console.log(`  Đã chi (PAID, chưa xoá)  ${vnd(pg!.tong)} ₫  / ${Number(pg!.n)} khoản`);
    console.log(`  Khoản chi                ${soChi}`);
    console.log(`  Từ khoá                  ${soTuKhoa}`);
    console.log(`  Ngân sách dự án đầu      ${nganSach === undefined ? "—" : `${vnd(nganSach)} ₫`}`);

    if (pg!.tong !== sq.tong || Number(pg!.n) !== Number(sq.n)) {
      console.error(
        `\n✗ Tiền KHÔNG khớp: SQLite ${vnd(sq.tong)} ₫ / ${Number(sq.n)} khoản. ĐỪNG dùng database này.`,
      );
      process.exitCode = 1;
      return;
    }
    console.log("  ✓ khớp từng đồng với bên SQLite.");

    if (
      soChi !== DA_GHI.expense ||
      soTuKhoa !== DA_GHI.keywordRule ||
      pg!.tong !== DA_GHI.daChi
    ) {
      console.log(
        `\n  Lưu ý: khác con số đã ghi hồi 16/12/2026 ` +
          `(${DA_GHI.expense} khoản chi, ${DA_GHI.keywordRule} từ khoá, ${vnd(DA_GHI.daChi)} ₫). ` +
          "Sổ có ghi thêm từ hôm đó thì đúng là phải khác — nhưng nhìn qua một lượt cho chắc.",
      );
    }

    // ---- Soát lại ranh giới dự án ----------------------------------------
    console.log("\nChạy npm run db:check-refs…\n");
    const r = spawnSync(
      process.execPath,
      [join("node_modules", "tsx/dist/cli.mjs"), "scripts/check-refs.ts"],
      { env: process.env, stdio: "inherit" },
    );
    if (r.status !== 0) {
      console.error("\n✗ db:check-refs báo đỏ. ĐỪNG dùng database này.");
      process.exitCode = 1;
      return;
    }

    console.log("\n✓ Xong. Dữ liệu đã sang Postgres, đếm khớp, ranh giới sạch.");
  } finally {
    sqlite.close();
    await prisma.$disconnect();
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
