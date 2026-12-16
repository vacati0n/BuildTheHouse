/**
 * Soát lại ranh giới dự án SAU khi `prisma db push` đổi khoá ngoại.
 *
 * Vì sao vẫn cần script này trên Postgres. Postgres kiểm khoá ngoại ngay lúc
 * ghi, nên không có dòng treo kiểu SQLite — ĐÚNG, nhưng chỉ đúng khi ràng buộc
 * thật sự CÓ MẶT. Cái `db push` làm im lặng không phải là bỏ qua dữ liệu cũ,
 * mà là bỏ qua chính ràng buộc: nó dựng lại bảng, nó báo "in sync" sau 1,14
 * giây, và không ai đếm lại xem 19 khoá ngoại ghép có còn đủ 19 không. Thiếu
 * một cái thì cửa mở toang mà màn hình vẫn xanh.
 *
 * Nên bốn câu, không phải ba:
 *   1. 19 khoá ngoại ghép `(projectId, <fk>)` có đủ, và đã VALIDATED chưa?
 *      (`NOT VALID` nghĩa là dữ liệu cũ chưa bao giờ bị soát.)
 *   2. Có dòng con nào trỏ vào khoảng không? Hỏi bằng LEFT JOIN chứ không hỏi
 *      database — vì nếu câu 1 đỏ thì database không biết gì để mà trả lời.
 *   3. Có dòng nào còn `projectId = ""` (mồ côi kiểu đợt trước)?
 *   4. Có dòng con nào trỏ sang dòng cha của DỰ ÁN KHÁC?
 *
 * Script này đã bắt được lỗi thật một lần, và nó phải đỏ được: xem
 * `tests/unit/check-refs.test.ts` — bài đó gieo đúng ba loại lỗi vào một
 * schema riêng rồi đòi script trả mã thoát khác 0. Một script soát không bao
 * giờ đỏ được là một script vô dụng.
 *
 * Dùng:  npm run db:check-refs
 * Thứ tự chạy đúng khi nâng cấp một database đang có dữ liệu:
 *   1. sao lưu:  npm run backup
 *   2. npx prisma db push --skip-generate --accept-data-loss
 *   3. npm run db:backfill      (chỉ cần nếu đây là lần đầu có projectId)
 *   4. npm run db:check-refs    (phải ra "sạch" ở cả bốn câu)
 */
import { PrismaClient } from "@prisma/client";
import { SCOPED_MODELS } from "../lib/project-scope";

const prisma = new PrismaClient();

/** Mỗi dòng: bảng con, cột khoá ngoại, bảng cha. Đúng 19 quan hệ nội bộ. */
const QUAN_HE: [string, string, string][] = [
  ["Item", "groupId", "CategoryGroup"],
  ["Contract", "vendorId", "Vendor"],
  ["Contract", "itemId", "Item"],
  ["Contract", "groupId", "CategoryGroup"],
  ["Milestone", "contractId", "Contract"],
  ["Milestone", "itemId", "Item"],
  ["Variation", "contractId", "Contract"],
  ["Variation", "itemId", "Item"],
  ["Expense", "itemId", "Item"],
  ["Expense", "vendorId", "Vendor"],
  ["Expense", "milestoneId", "Milestone"],
  ["Expense", "variationId", "Variation"],
  ["Expense", "planLineId", "PlanLine"],
  ["ExpenseAllocation", "expenseId", "Expense"],
  ["ExpenseAllocation", "milestoneId", "Milestone"],
  ["ExpenseAllocation", "variationId", "Variation"],
  ["Attachment", "expenseId", "Expense"],
  ["PlanLine", "itemId", "Item"],
  ["KeywordRule", "itemId", "Item"],
];

/** Bảng nào mang `projectId` trỏ thẳng về `Project`. */
const MANG_PROJECT_ID = [...SCOPED_MODELS, "Membership"];

interface KhoaNgoai {
  ten: string;
  bangCon: string;
  bangCha: string;
  cot: string;
  cotCha: string;
  daSoat: boolean;
}

/**
 * Đọc mọi khoá ngoại trong schema đang kết nối.
 *
 * `current_schema()` chứ không phải cứng `'public'`: bộ kiểm thử chạy mỗi file
 * một schema riêng, và script này phải soát được đúng schema nó đang trỏ tới.
 */
async function docKhoaNgoai(): Promise<KhoaNgoai[]> {
  return prisma.$queryRawUnsafe<KhoaNgoai[]>(`
    SELECT
      c.conname AS "ten",
      con.relname AS "bangCon",
      cha.relname AS "bangCha",
      (SELECT string_agg(a.attname, ',' ORDER BY k.ord)
         FROM unnest(c.conkey) WITH ORDINALITY k(num, ord)
         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.num) AS "cot",
      (SELECT string_agg(a.attname, ',' ORDER BY k.ord)
         FROM unnest(c.confkey) WITH ORDINALITY k(num, ord)
         JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.num) AS "cotCha",
      c.convalidated AS "daSoat"
    FROM pg_constraint c
    JOIN pg_class con ON con.oid = c.conrelid
    JOIN pg_class cha ON cha.oid = c.confrelid
    JOIN pg_namespace n ON n.oid = con.relnamespace
    WHERE c.contype = 'f' AND n.nspname = current_schema()
  `);
}

async function dem(sql: string): Promise<number> {
  const [row] = await prisma.$queryRawUnsafe<{ n: bigint | number }[]>(sql);
  return Number(row?.n ?? 0);
}

async function main(): Promise<void> {
  let hong = 0;

  // ---- Câu 1: ràng buộc có còn đủ không ----------------------------------
  const kn = await docKhoaNgoai();
  const co = (con: string, cot: string, cha: string): KhoaNgoai | undefined =>
    kn.find((k) => k.bangCon === con && k.bangCha === cha && k.cot === cot);

  let thieu = 0;
  for (const [con, cot, cha] of QUAN_HE) {
    const k = co(con, `projectId,${cot}`, cha);
    if (!k) {
      thieu++;
      console.error(`✗ thiếu khoá ngoại ghép ${con}(projectId, ${cot}) → ${cha}(projectId, id).`);
    } else if (k.cotCha !== "projectId,id") {
      thieu++;
      console.error(`✗ ${k.ten}: trỏ vào (${k.cotCha}) chứ không phải (projectId, id).`);
    } else if (!k.daSoat) {
      thieu++;
      console.error(`✗ ${k.ten}: còn NOT VALID — dữ liệu cũ chưa bao giờ được soát.`);
    }
  }
  for (const bang of MANG_PROJECT_ID) {
    const k = co(bang, "projectId", "Project");
    if (!k) {
      thieu++;
      console.error(`✗ thiếu khoá ngoại ${bang}(projectId) → Project(id).`);
    } else if (!k.daSoat) {
      thieu++;
      console.error(`✗ ${k.ten}: còn NOT VALID.`);
    }
  }
  hong += thieu;
  if (thieu === 0) {
    console.log(
      `✓ ràng buộc đủ: ${QUAN_HE.length} khoá ngoại ghép + ${MANG_PROJECT_ID.length} khoá projectId, đều đã soát.`,
    );
  }

  // ---- Câu 2: dòng trỏ vào khoảng không ----------------------------------
  // Tự hỏi bằng LEFT JOIN. Không nhờ database trả lời, vì nếu câu 1 đỏ thì
  // database chẳng có ràng buộc nào để mà biết.
  let treo = 0;
  for (const [con, cot, cha] of QUAN_HE) {
    const n = await dem(
      `SELECT COUNT(*) AS n FROM "${con}" c
         LEFT JOIN "${cha}" p ON p."projectId" = c."projectId" AND p."id" = c."${cot}"
        WHERE c."${cot}" IS NOT NULL AND p."id" IS NULL`,
    );
    if (n > 0) {
      treo += n;
      console.error(`✗ ${con}.${cot} → ${cha}: ${n} dòng trỏ vào khoảng không.`);
    }
  }
  for (const bang of MANG_PROJECT_ID) {
    const n = await dem(
      `SELECT COUNT(*) AS n FROM "${bang}" c
         LEFT JOIN "Project" p ON p."id" = c."projectId"
        WHERE p."id" IS NULL`,
    );
    if (n > 0) {
      treo += n;
      console.error(`✗ ${bang}.projectId → Project: ${n} dòng trỏ vào khoảng không.`);
    }
  }
  hong += treo;
  if (treo === 0) console.log("✓ không dòng nào trỏ vào khoảng không.");

  // ---- Câu 3: projectId rỗng ---------------------------------------------
  let moCoi = 0;
  for (const model of SCOPED_MODELS) {
    const n = await dem(`SELECT COUNT(*) AS n FROM "${model}" WHERE "projectId" = ''`);
    if (n > 0) {
      moCoi += n;
      console.error(`✗ ${model}: ${n} dòng còn projectId rỗng — chạy npm run db:backfill.`);
    }
  }
  hong += moCoi;
  if (moCoi === 0) console.log("✓ không dòng nào còn projectId rỗng.");

  // ---- Câu 4: trỏ chéo dự án ---------------------------------------------
  let cheo = 0;
  for (const [con, cot, cha] of QUAN_HE) {
    const n = await dem(
      `SELECT COUNT(*) AS n FROM "${con}" c JOIN "${cha}" p ON p."id" = c."${cot}"
        WHERE c."${cot}" IS NOT NULL AND p."projectId" <> c."projectId"`,
    );
    if (n > 0) {
      cheo += n;
      console.error(`✗ ${con}.${cot} → ${cha}: ${n} dòng trỏ sang dự án KHÁC.`);
    }
  }
  hong += cheo;
  if (cheo === 0) console.log(`✓ không dòng nào trỏ chéo dự án (soát đủ ${QUAN_HE.length} quan hệ).`);

  if (hong > 0) {
    console.error(`\nTổng ${hong} chỗ hỏng. Ràng buộc mới KHÔNG tự sửa dữ liệu cũ.`);
    process.exitCode = 1;
  } else {
    console.log("\nRanh giới dự án sạch.");
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
