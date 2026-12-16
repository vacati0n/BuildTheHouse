import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { dungSchema, xoaSchema } from "../pg-schema";

/**
 * Gieo lỗi vào để chắc `npm run db:check-refs` biết kêu.
 *
 * `DECISIONS.md` đã ghi: một script soát không bao giờ đỏ được là một script
 * vô dụng. Thời SQLite điều đó được kiểm bằng tay một lần rồi thôi. Ở đây nó
 * thành bài kiểm chạy mỗi lần, vì câu hỏi của Postgres khác hẳn: không phải
 * "dữ liệu cũ có sai không" mà "ràng buộc có còn đó không" — và cái đó thì
 * `db push` gỡ đi lúc nào cũng được mà không nói một lời.
 *
 * Mỗi bài gỡ đúng một ràng buộc, nhét một dòng hỏng vào, đòi script trả mã
 * thoát khác 0, rồi lắp lại nguyên trạng.
 */

const SCHEMA = "test_refs";

let url = "";
let db: PrismaClient;

/** Dự án thứ hai, để dựng dòng trỏ chéo nhà. */
let nhaB = "";
let itemB = "";

beforeAll(async () => {
  url = dungSchema(SCHEMA, "prisma/seed.ts");
  db = new PrismaClient({ datasources: { db: { url } } });

  const p = await db.project.create({ data: { name: "Nhà gia chủ B", budget: 1_000_000_000n } });
  nhaB = p.id;
  const g = await db.categoryGroup.create({
    data: { projectId: nhaB, code: "B1", name: "Nhóm B" },
  });
  const it = await db.item.create({
    data: { projectId: nhaB, groupId: g.id, code: "B1.1", name: "Hạng mục B" },
  });
  itemB = it.id;
}, 180_000);

afterAll(async () => {
  await db?.$disconnect();
  await xoaSchema(SCHEMA);
});

/**
 * Mỗi bài dưới đây đẻ ra hai tiến trình `tsx` — mỗi cái mất vài giây khởi
 * động, và khi 19 file test chạy song song thì còn lâu hơn. Mặc định 5 giây
 * của Vitest không đủ, và hết giờ ở đây chẳng nói lên điều gì về code.
 */
const LAU = 60_000;

/** Chạy script soát trên đúng schema này, trả về mã thoát và những gì nó in. */
function soat(): { ma: number; chu: string } {
  const r = spawnSync(process.execPath, [join("node_modules", "tsx/dist/cli.mjs"), "scripts/check-refs.ts"], {
    env: { ...process.env, DATABASE_URL: url },
    encoding: "utf8",
  });
  return { ma: r.status ?? -1, chu: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}

/**
 * Gỡ một khoá ngoại ra, làm gì đó, rồi lắp lại y nguyên.
 *
 * Lấy định nghĩa bằng `pg_get_constraintdef` chứ không viết tay: lắp lại sai
 * một chữ thì schema lệch, và bài sau sẽ đỏ vì lý do chẳng liên quan.
 */
async function goiTamKhoaNgoai(bang: string, cot: string, lam: () => Promise<void>): Promise<void> {
  const [kn] = await db.$queryRawUnsafe<{ ten: string; dinhNghia: string }[]>(`
    SELECT c.conname AS "ten", pg_get_constraintdef(c.oid) AS "dinhNghia"
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
     WHERE c.contype = 'f' AND n.nspname = current_schema() AND t.relname = '${bang}'
       AND (SELECT string_agg(a.attname, ',' ORDER BY k.ord)
              FROM unnest(c.conkey) WITH ORDINALITY k(num, ord)
              JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.num) = '${cot}'
  `);
  expect(kn, `không tìm thấy khoá ngoại ${bang}(${cot})`).toBeTruthy();

  await db.$executeRawUnsafe(`ALTER TABLE "${bang}" DROP CONSTRAINT "${kn!.ten}"`);
  try {
    await lam();
  } finally {
    await db.$executeRawUnsafe(
      `ALTER TABLE "${bang}" ADD CONSTRAINT "${kn!.ten}" ${kn!.dinhNghia}`,
    );
  }
}

describe("db:check-refs phải đỏ được", () => {
  it("database sạch thì xanh và trả mã thoát 0", () => {
    const { ma, chu } = soat();
    expect(chu).toContain("Ranh giới dự án sạch");
    expect(ma).toBe(0);
  }, LAU);

  it("thiếu một khoá ngoại ghép → đỏ, dù không dòng nào sai", async () => {
    await goiTamKhoaNgoai("Expense", "projectId,itemId", async () => {
      const { ma, chu } = soat();
      expect(chu).toContain("thiếu khoá ngoại ghép Expense(projectId, itemId)");
      expect(ma).toBe(1);
    });
    // Lắp lại rồi thì phải xanh trở lại — nếu không, bài sau đỏ vô cớ.
    expect(soat().ma).toBe(0);
  }, LAU);

  it("dòng trỏ chéo sang dự án khác → đỏ", async () => {
    await goiTamKhoaNgoai("Expense", "projectId,itemId", async () => {
      const nhaA = (await db.project.findFirstOrThrow({ where: { id: { not: nhaB } } })).id;
      await db.$executeRawUnsafe(`
        INSERT INTO "Expense" ("id","projectId","itemId","description","createdAt","updatedAt")
        VALUES ('gieo-loi-cheo', '${nhaA}', '${itemB}', 'Khoản chi trỏ sang nhà B', now(), now())
      `);
      const { ma, chu } = soat();
      expect(chu).toContain("trỏ sang dự án KHÁC");
      expect(ma).toBe(1);
      await db.$executeRawUnsafe(`DELETE FROM "Expense" WHERE "id" = 'gieo-loi-cheo'`);
    });
    expect(soat().ma).toBe(0);
  }, LAU);

  it("dòng trỏ vào khoảng không → đỏ", async () => {
    await goiTamKhoaNgoai("Expense", "projectId,itemId", async () => {
      await db.$executeRawUnsafe(`
        INSERT INTO "Expense" ("id","projectId","itemId","description","createdAt","updatedAt")
        VALUES ('gieo-loi-treo', '${nhaB}', 'hang-muc-khong-ton-tai', 'Trỏ vào khoảng không', now(), now())
      `);
      const { ma, chu } = soat();
      expect(chu).toContain("trỏ vào khoảng không");
      expect(ma).toBe(1);
      await db.$executeRawUnsafe(`DELETE FROM "Expense" WHERE "id" = 'gieo-loi-treo'`);
    });
    expect(soat().ma).toBe(0);
  }, LAU);

  it("dòng còn projectId rỗng → đỏ", async () => {
    await goiTamKhoaNgoai("PlanLine", "projectId", async () => {
      await db.$executeRawUnsafe(`
        INSERT INTO "PlanLine" ("id","projectId","phase","name","priceMid","priceSaving")
        VALUES ('gieo-loi-rong', '', 'NOW', 'Mồ côi', 1, 1)
      `);
      const { ma, chu } = soat();
      expect(chu).toContain("dòng còn projectId rỗng");
      expect(ma).toBe(1);
      await db.$executeRawUnsafe(`DELETE FROM "PlanLine" WHERE "id" = 'gieo-loi-rong'`);
    });
    expect(soat().ma).toBe(0);
  }, LAU);
});
