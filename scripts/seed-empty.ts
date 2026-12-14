/**
 * Dựng một dự án trống (chỉ có tên và ngân sách) để kiểm tra màn hình lúc chưa
 * có dữ liệu — mục 7: "trạng thái rỗng có hướng dẫn".
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main(): Promise<void> {
  await prisma.project.deleteMany();
  await prisma.project.create({
    data: { name: "Nhà mới (chưa nhập gì)", budget: 2_500_000_000n },
  });
  console.log("Đã tạo dự án trống.");
}

void main().finally(() => prisma.$disconnect());
