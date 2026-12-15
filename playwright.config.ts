import { defineConfig, devices } from "@playwright/test";
import { join } from "node:path";
import { KC_BASE, KC_DB_URL, KC_PORT } from "./tests/e2e/keycloak-env";

/**
 * E2E cho 7 kịch bản ở mục 9.
 *
 * Chạy trên một database riêng (`prisma/e2e.db`) và một cổng riêng (3100), để
 * không bao giờ đụng vào dữ liệu đang dùng ở `npm run dev`.
 */

const PORT = 3100;
const EMPTY_PORT = 3101;
const DB_URL = `file:${join(process.cwd(), "prisma", "e2e.db").replace(/\\/g, "/")}`;
const EMPTY_DB_URL = `file:${join(process.cwd(), "prisma", "e2e-empty.db").replace(/\\/g, "/")}`;

/** Build ra .next-e2e để không giẫm lên .next của `npm run dev` đang chạy. */
const DIST = { NEXT_DIST_DIR: ".next-e2e" };

const AUTH = {
  OWNER_PASSWORD: "e2e-mat-khau",
  AUTH_SECRET: "e2e-secret-chi-dung-cho-kiem-thu-0123456789",
  NODE_ENV: "production",
  // Tắt Keycloak tường minh. Không có hai dòng này thì máy chủ kiểm thử đọc
  // .env của máy lập trình, thấy KEYCLOAK_ISSUER, và trang đăng nhập đổi sang
  // nút Keycloak — toàn bộ e2e hỏng vì không tìm thấy ô mật khẩu. Kiểm thử
  // phải tự quyết định môi trường của nó, không phụ thuộc máy ai đang chạy.
  KEYCLOAK_ISSUER: "",
  BACKEND_URL: "",
};

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1, // các kịch bản đều ghi vào cùng một database
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? "github" : [["list"]],
  globalSetup: "./tests/e2e/global-setup.ts",

  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "vi-VN",
    timezoneId: "Asia/Ho_Chi_Minh",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },

  projects: [
    {
      name: "chromium",
      testIgnore: ["**/empty.spec.ts", "**/keycloak.spec.ts"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      // Dự án trống chạy trên máy chủ riêng, database riêng.
      name: "empty",
      testMatch: "**/empty.spec.ts",
      use: { ...devices["Desktop Chrome"], baseURL: `http://localhost:${EMPTY_PORT}` },
    },
    {
      // Luồng Keycloak: máy chủ riêng, database riêng, và BẬT OIDC — ngược hẳn
      // với hai dự án trên. Tự bỏ qua khi không có Keycloak chạy.
      name: "keycloak",
      testMatch: "**/keycloak.spec.ts",
      use: { ...devices["Desktop Chrome"], baseURL: KC_BASE },
    },
  ],

  webServer: [
    {
      command: `npm run build && npm run start -- --port ${PORT}`,
      url: `http://localhost:${PORT}/login`,
      reuseExistingServer: false,
      timeout: 240_000,
      env: { DATABASE_URL: DB_URL, ...AUTH, ...DIST },
    },
    {
      // Bản build đã có sẵn ở trên, chỉ cần chạy thêm một tiến trình nữa.
      command: `npm run start -- --port ${EMPTY_PORT}`,
      url: `http://localhost:${EMPTY_PORT}/login`,
      reuseExistingServer: false,
      timeout: 240_000,
      env: { DATABASE_URL: EMPTY_DB_URL, ...AUTH, ...DIST },
    },
    {
      command: `npm run start -- --port ${KC_PORT}`,
      url: `${KC_BASE}/login`,
      reuseExistingServer: false,
      timeout: 240_000,
      env: {
        ...DIST,
        DATABASE_URL: KC_DB_URL,
        AUTH_SECRET: AUTH.AUTH_SECRET,
        NODE_ENV: AUTH.NODE_ENV,
        // Không đặt OWNER_PASSWORD: máy chủ này chỉ có một cửa vào là Keycloak.
        // Để trống luôn là cách kiểm luôn rằng cửa kia đã đóng thật.
        APP_URL: KC_BASE,
        KEYCLOAK_ISSUER: "http://localhost:8080/realms/xaynha",
        KEYCLOAK_CLIENT_ID: "xaynha-web",
        BACKEND_URL: "http://localhost:8000",
      },
    },
  ],
});

export { PORT, EMPTY_PORT, DB_URL, EMPTY_DB_URL };
