import { defineConfig, devices } from "@playwright/test";
import {
  CUA_SAU_PASSWORD,
  HONG_BASE,
  HONG_DB_URL,
  HONG_IDENTITY_URL,
  HONG_PORT,
  ID_BASE,
  ID_DB_URL,
  ID_PORT,
} from "./tests/e2e/identity-env";
import { E2E_SCHEMA, EMPTY_SCHEMA } from "./tests/e2e/schemas";
import { urlCuaSchema } from "./tests/pg-schema";

/**
 * E2E cho 7 kịch bản ở mục 9, cộng ba nhóm riêng.
 *
 * Chạy trên một schema riêng (`e2e`) trong database kiểm thử và một cổng riêng
 * (3100), để không bao giờ đụng vào dữ liệu đang dùng ở `npm run dev`.
 *
 * Bốn máy chủ, bốn cấu hình xác thực khác nhau — đó là cả điểm của chúng:
 *   3100  Identity TẮT, có OWNER_PASSWORD   — 7 kịch bản chính
 *   3101  như trên, database trống          — màn hình lúc chưa có dữ liệu
 *   3102  Identity BẬT và sống              — luồng đăng nhập thật
 *   3103  Identity BẬT nhưng chết           — cửa sau OWNER_PASSWORD
 */

const PORT = 3100;
const EMPTY_PORT = 3101;
const DB_URL = urlCuaSchema(E2E_SCHEMA);
const EMPTY_DB_URL = urlCuaSchema(EMPTY_SCHEMA);

/** Build ra .next-e2e để không giẫm lên .next của `npm run dev` đang chạy. */
const DIST = { NEXT_DIST_DIR: ".next-e2e" };

const AUTH = {
  OWNER_PASSWORD: "e2e-mat-khau",
  AUTH_SECRET: "e2e-secret-chi-dung-cho-kiem-thu-0123456789",
  NODE_ENV: "production",
  // Tắt Identity tường minh. Không có hai dòng này thì máy chủ kiểm thử đọc
  // .env của máy lập trình, thấy IDENTITY_URL, và trang đăng nhập mọc thêm ô
  // email — toàn bộ e2e hỏng vì form không còn giống cái nó mong đợi. Kiểm
  // thử phải tự quyết định môi trường của nó, không phụ thuộc máy ai đang chạy.
  IDENTITY_URL: "",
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
      testIgnore: ["**/empty.spec.ts", "**/identity.spec.ts", "**/identity-hong.spec.ts"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      // Dự án trống chạy trên máy chủ riêng, database riêng.
      name: "empty",
      testMatch: "**/empty.spec.ts",
      use: { ...devices["Desktop Chrome"], baseURL: `http://localhost:${EMPTY_PORT}` },
    },
    {
      // Luồng Identity: máy chủ riêng, database riêng, và BẬT xác thực —
      // ngược hẳn với hai dự án trên. Tự bỏ qua khi Identity không chạy.
      name: "identity",
      testMatch: "**/identity.spec.ts",
      // Rộng hơn 60 giây mặc định: Identity chặn 10 lần đăng nhập mỗi phút
      // cho mỗi IP, nên bộ kiểm tự ghìm mình lại và vài bài phải chờ cửa sổ
      // tần suất trôi qua. Xem `choPhepGoiCuaDangNhap` trong identity-env.ts.
      timeout: 150_000,
      use: { ...devices["Desktop Chrome"], baseURL: ID_BASE },
    },
    {
      // Identity được khai báo nhưng KHÔNG chạy — nhóm kiểm cửa sau
      // OWNER_PASSWORD. Không cần backend, nên KHÔNG BAO GIỜ tự bỏ qua.
      name: "identity-hong",
      testMatch: "**/identity-hong.spec.ts",
      use: { ...devices["Desktop Chrome"], baseURL: HONG_BASE },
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
      command: `npm run start -- --port ${ID_PORT}`,
      url: `${ID_BASE}/login`,
      reuseExistingServer: false,
      timeout: 240_000,
      env: {
        ...DIST,
        DATABASE_URL: ID_DB_URL,
        AUTH_SECRET: AUTH.AUTH_SECRET,
        NODE_ENV: AUTH.NODE_ENV,
        // CÓ đặt OWNER_PASSWORD, ngược với thời Keycloak. Không phải để dùng:
        // cửa sau chỉ được phép mở khi Identity không gọi tới được, nên phải
        // có một chỗ Identity CÒN SỐNG để kiểm rằng ở đó nó đóng. Bỏ trống
        // thì "cửa sau đóng" là chuyện hiển nhiên và chẳng kiểm được gì.
        OWNER_PASSWORD: CUA_SAU_PASSWORD,
        APP_URL: ID_BASE,
        IDENTITY_URL: "http://localhost:8003",
        BACKEND_URL: "http://localhost:8000",
      },
    },
    {
      // Identity khai báo nhưng chết hẳn. Máy chủ này không phụ thuộc gì
      // ngoài Postgres, nên nhóm kiểm cửa sau chạy được ở mọi nơi.
      command: `npm run start -- --port ${HONG_PORT}`,
      url: `${HONG_BASE}/login`,
      reuseExistingServer: false,
      timeout: 240_000,
      env: {
        ...DIST,
        DATABASE_URL: HONG_DB_URL,
        AUTH_SECRET: AUTH.AUTH_SECRET,
        NODE_ENV: AUTH.NODE_ENV,
        OWNER_PASSWORD: CUA_SAU_PASSWORD,
        APP_URL: HONG_BASE,
        IDENTITY_URL: HONG_IDENTITY_URL,
        BACKEND_URL: "",
      },
    },
  ],
});

export { PORT, EMPTY_PORT, DB_URL, EMPTY_DB_URL };
