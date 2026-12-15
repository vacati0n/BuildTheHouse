import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Kiểm thử build ra thư mục riêng.
  //
  // `next dev` và `next build` cùng ghi vào .next. Chạy e2e trong lúc dev
  // server đang bật thì hai bên giẫm lên nhau và trang đổ lỗi 500 — một triệu
  // chứng chẳng nói gì về nguyên nhân. Cách cũ là dặn nhau "nhớ tắt dev
  // trước", nhưng lời dặn thì có ngày quên, còn hai thư mục khác nhau thì
  // không bao giờ quên.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  typedRoutes: false,
  serverExternalPackages: ["exceljs"],
  experimental: {
    serverActions: { bodySizeLimit: "8mb" },
  },
};

export default nextConfig;
