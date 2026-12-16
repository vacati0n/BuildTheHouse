import { PrismaClient } from "@prisma/client";
import { currentProjectId, projectDbFrom, scopeToProject } from "./project-scope";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

const base =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = base;

/**
 * Client KHÔNG lọc theo dự án — thấy sổ của mọi gia chủ.
 *
 * Chỉ dành cho những việc cố ý đi ngang mọi dự án: nạp seed, sao lưu toàn
 * database, script quản trị. Import nó trong `app/` hay trong `lib/actions/`
 * là tự tay mở cửa; dùng `prisma` ở dưới.
 */
export const unscopedPrisma = base;

/**
 * Client mặc định của app. Tự lọc theo dự án đang mở, và NÉM LỖI khi chưa có
 * dự án đang mở — xem `lib/project-scope.ts`.
 *
 * Mở dự án bằng `withProject(projectId, () => …)` ở rìa ngoài của request.
 */
export const prisma: PrismaClient = scopeToProject(base, currentProjectId);

/** Client đã chốt vào một dự án cụ thể, không cần `withProject`. */
export function projectDb(projectId: string): PrismaClient {
  return projectDbFrom(base, projectId);
}

export { withProject, currentProjectId } from "./project-scope";
