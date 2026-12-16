const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

/**
 * Cho Metro với tay ra ngoài thư mục `mobile/` để lấy `lib/` của bản web.
 *
 * Mục đích chỉ có một: `lib/format.ts` — cách viết `2,24 tỷ`, `950 k`,
 * `89,75%`, `15/12/2026` — được DÙNG LẠI chứ không chép sang. Chép sang thì
 * sớm muộn màn hình điện thoại làm tròn khác màn hình máy tính, và hai con số
 * khác nhau cho cùng một khoản chi là đúng thứ dự án này sợ nhất ("đúng số là
 * số 1", mục 7 của REQUIREMENTS.md).
 *
 * Dùng lại được vì `lib/format.ts` là TypeScript thuần: không `import` gì,
 * không chạm DOM, không chạm `server-only`. Những tệp khác trong `lib/` thì
 * KHÔNG kéo sang được — `lib/finance/*` tính bằng `bigint` thì vẫn chạy,
 * nhưng nó cần dữ liệu từ Prisma, mà Prisma không chạy trên điện thoại. Vì
 * vậy phần tính tiền ở lại máy chủ, sau `/api/mobile/summary`.
 */
const goc = path.resolve(__dirname, "..");

const config = getDefaultConfig(__dirname);

// Thiếu dòng này thì Metro vẫn gói được, nhưng sửa lib/format.ts xong app
// không đổi gì cho tới khi khởi động lại — một kiểu hỏng rất tốn thời gian
// vì nó trông y như "code của mình không chạy".
config.watchFolders = [path.join(goc, "lib")];

config.resolver.extraNodeModules = {
  ...config.resolver.extraNodeModules,
  "@web": path.join(goc, "lib"),
};

// Thư mục cha cũng có node_modules (của app Next.js). Không ghim dòng này thì
// Metro có thể nhặt `react` của bản web thay vì của app điện thoại, và lỗi
// hiện ra là "hai bản React trong một app" — rất khó lần.
config.resolver.nodeModulesPaths = [path.join(__dirname, "node_modules")];

module.exports = config;
