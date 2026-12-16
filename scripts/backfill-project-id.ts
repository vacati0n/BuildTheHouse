/**
 * Gán dữ liệu cũ (chưa có `projectId`) vào một dự án.
 *
 * Vì sao cần script này: `prisma db push` thêm cột `projectId` với mặc định là
 * chuỗi rỗng và **không kêu một tiếng nào**. Hồi còn SQLite, nó dựng lại bảng
 * mà không kiểm lại khoá ngoại trên dữ liệu đã có, nên mọi dòng cũ sống sót
 * với `projectId = ""` — không thuộc dự án nào, và app lọc theo dự án không
 * thấy chúng nữa. Nhìn từ màn hình thì y như mất sạch dữ liệu.
 *
 * Postgres chặt hơn: thêm khoá ngoại là nó soát lại dữ liệu đang có và từ chối
 * thẳng. Nhưng chuỗi rỗng vẫn vào được bằng đường khác — dữ liệu nhập từ ngoài,
 * một lần `db push` làm rơi ràng buộc. `npm run db:check-refs` tìm ra, script
 * này dọn.
 *
 * Dùng:  npm run db:backfill            — khi database chỉ có đúng một dự án
 *        npm run db:backfill -- <id>    — chỉ rõ dự án nhận
 *
 * Chạy lại nhiều lần không sao: nó chỉ đụng tới dòng có `projectId = ""`.
 */
import { PrismaClient } from "@prisma/client";
import { SCOPED_MODELS } from "../lib/project-scope";

const prisma = new PrismaClient();

type Updater = { updateMany: (args: unknown) => Promise<{ count: number }> };

async function main(): Promise<void> {
  const chosen = process.argv[2];
  const projects = await prisma.project.findMany({ select: { id: true, name: true } });

  if (projects.length === 0) {
    throw new Error("Chưa có dự án nào. Tạo dự án trước, hoặc chạy `npm run db:seed`.");
  }

  let target = projects[0]!;
  if (chosen) {
    const found = projects.find((p) => p.id === chosen);
    if (!found) throw new Error(`Không có dự án nào mang id "${chosen}".`);
    target = found;
  } else if (projects.length > 1) {
    // Đoán bừa ở đây là trộn sổ của hai gia chủ vào làm một. Thà dừng.
    throw new Error(
      `Có ${projects.length} dự án, không đoán được dòng cũ thuộc về ai. ` +
        `Chạy lại và chỉ rõ id:\n` +
        projects.map((p) => `  npm run db:backfill -- ${p.id}   # ${p.name}`).join("\n"),
    );
  }

  let total = 0;
  for (const model of SCOPED_MODELS) {
    const key = model.charAt(0).toLowerCase() + model.slice(1);
    const table = (prisma as unknown as Record<string, Updater>)[key]!;
    const { count } = await table.updateMany({
      where: { projectId: "" },
      data: { projectId: target.id },
    });
    if (count > 0) console.log(`  ${model}: ${count} dòng`);
    total += count;
  }

  console.log(
    total === 0
      ? "Không có dòng mồ côi nào — database đã sạch."
      : `Đã gán ${total} dòng vào dự án "${target.name}" (${target.id}).`,
  );
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    await prisma.$disconnect();
    process.exit(1);
  });
