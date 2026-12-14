/**
 * Sao lưu hằng ngày ra file JSON (mục 7).
 * Dùng: npm run backup  — file nằm trong thư mục backups/.
 */
import { mkdir, writeFile, readdir, unlink } from "node:fs/promises";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { backupToJson, exportBackup } from "../lib/backup-core";

const KEEP = 30; // giữ lại 30 bản gần nhất

async function main() {
  const prisma = new PrismaClient();
  try {
    const dir = join(process.cwd(), "backups");
    await mkdir(dir, { recursive: true });

    const backup = await exportBackup(prisma);
    const stamp = backup.exportedAt.replace(/[:.]/g, "-");
    const file = join(dir, `backup-${stamp}.json`);
    await writeFile(file, backupToJson(backup), "utf8");

    const total = Object.values(backup.rows).reduce((a, r) => a + r.length, 0);
    console.log(`Đã sao lưu ${total} dòng vào ${file}`);

    const olds = (await readdir(dir))
      .filter((f) => f.startsWith("backup-") && f.endsWith(".json"))
      .sort()
      .slice(0, -KEEP);
    for (const f of olds) await unlink(join(dir, f));
    if (olds.length > 0) console.log(`Đã dọn ${olds.length} bản sao lưu cũ.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
