/**
 * Soát lại ranh giới dự án SAU khi `prisma db push` đổi khoá ngoại.
 *
 * Vì sao cần script này: SQLite dựng lại bảng khi khoá ngoại đổi, và nó
 * **không kiểm lại dữ liệu đã có**. `db push` sẽ báo "in sync" kể cả khi dòng
 * cũ vi phạm chính ràng buộc vừa thêm — đúng cái bẫy đã bắt được ở đợt
 * `projectId`. Ràng buộc mới chỉ chặn dòng GHI TỪ GIỜ TRỞ ĐI.
 *
 * Nó hỏi ba câu:
 *   1. `PRAGMA foreign_key_check` — có dòng nào trỏ vào khoảng không?
 *   2. Có dòng nào còn `projectId = ""` (mồ côi kiểu đợt trước)?
 *   3. Có dòng con nào trỏ sang dòng cha của DỰ ÁN KHÁC?
 *
 * Dùng:  npm run db:check-refs
 * Thứ tự chạy đúng khi nâng cấp một database đang có dữ liệu:
 *   1. sao lưu file .db
 *   2. npx prisma db push --skip-generate --accept-data-loss
 *   3. npm run db:backfill      (chỉ cần nếu đây là lần đầu có projectId)
 *   4. npm run db:check-refs    (phải ra "sạch" ở cả ba câu)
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

async function main(): Promise<void> {
  let hong = 0;

  const treo = await prisma.$queryRawUnsafe<unknown[]>("PRAGMA foreign_key_check");
  if (treo.length > 0) {
    hong += treo.length;
    console.error(`✗ ${treo.length} dòng trỏ vào khoảng không (foreign_key_check).`);
  } else {
    console.log("✓ foreign_key_check: sạch.");
  }

  let moCoi = 0;
  for (const model of SCOPED_MODELS) {
    const [row] = await prisma.$queryRawUnsafe<{ n: bigint | number }[]>(
      `SELECT COUNT(*) AS n FROM "${model}" WHERE "projectId" = ''`,
    );
    const n = Number(row?.n ?? 0);
    if (n > 0) {
      moCoi += n;
      console.error(`✗ ${model}: ${n} dòng còn projectId rỗng — chạy npm run db:backfill.`);
    }
  }
  hong += moCoi;
  if (moCoi === 0) console.log("✓ không dòng nào còn projectId rỗng.");

  let cheo = 0;
  for (const [con, cot, cha] of QUAN_HE) {
    const [row] = await prisma.$queryRawUnsafe<{ n: bigint | number }[]>(
      `SELECT COUNT(*) AS n FROM "${con}" c JOIN "${cha}" p ON p."id" = c."${cot}"
       WHERE c."${cot}" IS NOT NULL AND p."projectId" <> c."projectId"`,
    );
    const n = Number(row?.n ?? 0);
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
