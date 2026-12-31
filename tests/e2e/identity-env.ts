import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { urlCuaSchema } from "../pg-schema";

/**
 * Mọi thứ cần để chạy kiểm thử luồng đăng nhập qua XayNha.Identity.Api.
 *
 * Luồng này không tự đứng một mình được: nó cần service .NET thật đang chạy ở
 * cổng 8003, và cần mật khẩu của hai tài khoản thử. Mật khẩu đó nằm trong
 * backend/infra/.env — sinh ngẫu nhiên, đã gitignore, nên không máy nào giống
 * máy nào. Vì vậy ở đây chỉ *đọc* và *dò*, không bao giờ tự đặt giá trị mặc
 * định: thà bỏ qua cả nhóm kiểm thử còn hơn chạy với mật khẩu đoán bừa rồi
 * báo đỏ vì lý do chẳng liên quan gì tới code.
 *
 * Hai tài khoản dùng CHUNG với backend/scripts-smoke.sh, cùng email cùng mật
 * khẩu. Đặt bộ thứ hai thì hai bộ cùng tranh nhau cái suất "người đăng ký đầu
 * tiên tự thành chủ nhà", và bộ thua cuộc lặng lẽ không có vai trò nào.
 */

export const ID_PORT = 3102;
export const ID_BASE = `http://localhost:${ID_PORT}`;
export const ID_SCHEMA = "e2e_identity";
export const ID_DB_URL = urlCuaSchema(ID_SCHEMA);
export const READY_FILE = join(process.cwd(), "tests", "e2e", ".identity-ready.json");

/**
 * Máy chủ thứ hai của bộ này: Identity được khai báo nhưng KHÔNG chạy.
 *
 * Nó không cần Docker, không cần .NET, không cần gì cả — và đó là cả mục
 * đích. Cửa sau `OWNER_PASSWORD` chỉ mở khi Identity hỏng, nên bài kiểm nó
 * phải chạy được ở chỗ Identity chắc chắn hỏng. Cổng 9 là cổng "discard":
 * không bao giờ có ai nghe ở đó, nên kết nối bị từ chối ngay lập tức thay vì
 * treo cho tới lúc hết giờ.
 */
export const HONG_PORT = 3103;
export const HONG_BASE = `http://localhost:${HONG_PORT}`;
export const HONG_SCHEMA = "e2e_identity_hong";
export const HONG_DB_URL = urlCuaSchema(HONG_SCHEMA);
export const HONG_IDENTITY_URL = "http://127.0.0.1:9";

/**
 * Mật khẩu cửa sau, đặt trên CẢ HAI máy chủ 3102 và 3103 — và đó là cả ý đồ.
 *
 * Cùng một mật khẩu, hai kết cục bắt buộc phải khác nhau: ở 3103 (Identity
 * chết) nó mở được cửa, ở 3102 (Identity sống) nó phải bị từ chối. Đặt mật
 * khẩu ở mỗi nơi một giá trị thì bài kiểm "cửa sau đóng khi Identity sống"
 * vẫn xanh kể cả khi cửa sau mở toang, vì nó gõ một mật khẩu không đúng với
 * cái gì cả.
 */
export const CUA_SAU_PASSWORD = "cua-sau-chi-dung-cho-kiem-thu";

export interface IdentityReady {
  ok: boolean;
  /** Lý do bỏ qua, viết cho người đọc kết quả test chứ không phải cho máy. */
  reason?: string;
  identityUrl: string;
  ownerEmail: string;
  ownerPassword: string;
  viewerEmail: string;
  viewerPassword: string;
  /** Gateway .NET có chạy không — vài kịch bản cần nó, số còn lại thì không. */
  backendUrl: string;
  /** Lúc bước dò gọi Identity lần cuối, để các spec biết cửa sổ tần suất bắt đầu từ đâu. */
  doXongLuc: number;
}

const INFRA_ENV = join(process.cwd(), "backend", "infra", ".env");
const IDENTITY = "http://localhost:8003";
const GATEWAY = "http://localhost:8000";
const OWNER_EMAIL = "chunha@xaynha.local";
const VIEWER_EMAIL = "khach@xaynha.local";

/** Đọc file .env kiểu shell thành map. Không hỗ trợ cú pháp lạ, chỉ KEY=value. */
function readInfraEnv(): Record<string, string> {
  if (!existsSync(INFRA_ENV)) return {};
  const out: Record<string, string> = {};
  for (const line of readFileSync(INFRA_ENV, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m || line.trimStart().startsWith("#")) continue;
    out[m[1]!] = m[2]!.trim().replace(/^["']|["']$/g, "");
  }
  return out;
}

async function reachable(url: string, ms = 4000): Promise<boolean> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(ms) });
    return res.ok;
  } catch {
    return false;
  }
}

async function post(duoi: string, than: unknown, token?: string): Promise<Response> {
  return fetch(`${IDENTITY}/identity${duoi}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(than),
    signal: AbortSignal.timeout(10_000),
  });
}

/** Giải payload JWT. Chỉ đọc, không kiểm chữ ký — đây là bộ kiểm thử. */
export function docPayload(token: string): { sub?: string; roles?: unknown } {
  const [, body] = token.split(".");
  if (!body) return {};
  return JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as {
    sub?: string;
    roles?: unknown;
  };
}

export async function dangNhapApi(
  email: string,
  matKhau: string,
): Promise<{ accessToken: string; refreshToken: string } | null> {
  await choPhepGoiCuaDangNhap();
  const res = await post("/dang-nhap", { email, matKhau });
  if (!res.ok) return null;
  return (await res.json()) as { accessToken: string; refreshToken: string };
}

/**
 * Dựng hai tài khoản thử, y hệt bước 0 của backend/scripts-smoke.sh.
 *
 * Chạy bao nhiêu lần cũng ra một kết quả: đăng ký trùng email trả 400 và bị bỏ
 * qua, gán vai trò thì đặt lại cả danh sách nên gán lại cũng không sao.
 */
async function dungTaiKhoanThu(
  ownerPassword: string,
  viewerPassword: string,
): Promise<string | null> {
  // Thứ tự quan trọng ở lần chạy đầu trên một database trống: tài khoản ĐẦU
  // TIÊN của hệ thống tự thành chủ nhà, và không có đường nào khác để sinh ra
  // một chủ nhà. Đăng ký nhầm thứ tự thì cả bộ kiểm thử không có ai sửa được
  // dữ liệu, và triệu chứng là "đăng nhập xong bị đá về /login".
  await post("/dang-ky", { email: OWNER_EMAIL, matKhau: ownerPassword });
  await post("/dang-ky", { email: VIEWER_EMAIL, matKhau: viewerPassword });

  const chuNha = await dangNhapApi(OWNER_EMAIL, ownerPassword);
  if (!chuNha) {
    return `không đăng nhập được ${OWNER_EMAIL} — mật khẩu trong backend/infra/.env khác với mật khẩu đã đăng ký?`;
  }

  const vaiTroChuNha = docPayload(chuNha.accessToken).roles;
  if (!Array.isArray(vaiTroChuNha) || !vaiTroChuNha.includes("owner")) {
    return (
      `${OWNER_EMAIL} không có vai trò owner — tài khoản khác đã chiếm suất "người đăng ký đầu tiên". ` +
      "Dọn database xaynha_identity rồi chạy lại, hoặc cấp vai trò owner bằng tay."
    );
  }

  const nguoiXem = await dangNhapApi(VIEWER_EMAIL, viewerPassword);
  if (!nguoiXem) return `không đăng nhập được ${VIEWER_EMAIL}`;

  const id = docPayload(nguoiXem.accessToken).sub;
  if (!id) return "token của người xem không có sub";

  const res = await fetch(`${IDENTITY}/identity/nguoi-dung/${id}/vai-tro`, {
    method: "PUT",
    headers: { "content-type": "application/json", authorization: `Bearer ${chuNha.accessToken}` },
    body: JSON.stringify({ vaiTro: ["viewer"] }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return `không gán được vai trò viewer (${res.status})`;

  // Đăng nhập LẠI sau khi gán: token phát trước đó chưa mang vai trò nào.
  const lai = await dangNhapApi(VIEWER_EMAIL, viewerPassword);
  const vaiTroNguoiXem = lai ? docPayload(lai.accessToken).roles : null;
  if (!Array.isArray(vaiTroNguoiXem) || !vaiTroNguoiXem.includes("viewer")) {
    return "gán vai trò viewer xong mà token vẫn không có nó";
  }

  return null;
}

const KHONG_CHAY: Omit<IdentityReady, "ok" | "reason"> = {
  identityUrl: IDENTITY,
  ownerEmail: OWNER_EMAIL,
  ownerPassword: "",
  viewerEmail: VIEWER_EMAIL,
  viewerPassword: "",
  backendUrl: "",
  doXongLuc: 0,
};

/** Dò một lần lúc khởi động, ghi kết quả ra file cho các spec đọc. */
export async function probeIdentity(): Promise<IdentityReady> {
  const bo = (reason: string): IdentityReady => ({ ...KHONG_CHAY, ok: false, reason });

  if (!existsSync(INFRA_ENV)) {
    return bo("không thấy backend/infra/.env — chép từ .env.example rồi chạy bash backend/run-dev.sh");
  }

  const env = readInfraEnv();
  const ownerPassword = env.DEV_OWNER_PASSWORD ?? "";
  const viewerPassword = env.DEV_VIEWER_PASSWORD ?? "";
  if (!ownerPassword || !viewerPassword) {
    return bo("backend/infra/.env thiếu DEV_OWNER_PASSWORD hoặc DEV_VIEWER_PASSWORD");
  }

  if (!(await reachable(`${IDENTITY}/.well-known/jwks.json`))) {
    return bo("XayNha.Identity.Api không chạy ở localhost:8003 — chạy: bash backend/run-dev.sh");
  }

  const loi = await dungTaiKhoanThu(ownerPassword, viewerPassword);
  if (loi) return bo(loi);

  const backendUrl = (await reachable(`${GATEWAY}/health`)) ? GATEWAY : "";
  return {
    ...KHONG_CHAY,
    ok: true,
    ownerPassword,
    viewerPassword,
    backendUrl,
    doXongLuc: Date.now(),
  };
}

/**
 * Identity chặn 10 lần gọi `/dang-nhap` + `/dang-ky` mỗi phút cho mỗi địa chỉ
 * IP (bộ giới hạn tần suất trong Program.cs của nó).
 *
 * Cả bộ e2e gọi từ cùng một máy nên dùng chung đúng một suất ấy, và nó vượt
 * trần từ khoảng bài thứ sáu. Khi vượt, Identity trả 429 — app hiện "thử quá
 * nhiều lần", hoàn toàn đúng — và bài kiểm đỏ vì một lý do chẳng liên quan gì
 * tới thứ nó đang kiểm.
 *
 * Nên bộ kiểm tự ghìm mình lại: cửa sổ trượt 60 giây, 9 lượt, chừa một suất
 * cho những lời gọi không đi qua đây. Trần này KHÔNG được nới cho bằng 10 —
 * nới sát mép là chọn một bài đỏ chập chờn mỗi vài lần chạy.
 *
 * Không nới trần ở phía Identity cho bộ test dễ chạy: cái trần ấy là thật, và
 * nó đang bảo vệ đúng cái cửa mà người ta mang danh sách mật khẩu rò rỉ tới.
 */
const CUA_SO_MS = 60_000;
const LUOT_MOI_CUA_SO = 9;
const dauVet: number[] = [];

export async function choPhepGoiCuaDangNhap(): Promise<void> {
  for (;;) {
    const gio = Date.now();
    while (dauVet.length > 0 && gio - dauVet[0]! >= CUA_SO_MS) dauVet.shift();
    if (dauVet.length < LUOT_MOI_CUA_SO) {
      dauVet.push(gio);
      return;
    }
    await new Promise((xong) => setTimeout(xong, CUA_SO_MS - (gio - dauVet[0]!) + 500));
  }
}

/**
 * Chờ cho cửa sổ tần suất của bước dò trôi qua.
 *
 * Bước dò chạy trong tiến trình khác (global setup) nên không nằm trong bộ
 * đếm ở trên. Năm lượt của nó cộng với chín lượt ở đây là vượt trần.
 */
export async function choCuaSoCuaBuocDo(doXongLuc: number): Promise<void> {
  const conLai = CUA_SO_MS - (Date.now() - doXongLuc) + 500;
  if (conLai > 0) await new Promise((xong) => setTimeout(xong, conLai));
}

/**
 * Bỏ qua nhóm Identity có bị coi là HỎNG không.
 *
 * Trên máy lập trình thì không: thiếu backend là chuyện thường, và một bài
 * kiểm báo đỏ vì máy chưa chạy Docker sẽ bị người ta học cách phớt lờ.
 *
 * Trong CI thì CÓ. Ở đó backend được dựng tử tế, nên "bỏ qua" chỉ có thể
 * nghĩa là bước dựng hỏng — và một bộ kiểm thử lặng lẽ không chạy rồi báo
 * xanh đã xảy ra một lần trong dự án này, mất công mới phát hiện. Bật biến
 * này thì global setup dừng hẳn kèm đúng lý do, thay vì xanh giả.
 */
export function batBuocChay(): boolean {
  return process.env.E2E_IDENTITY_BAT_BUOC === "1";
}

/** Các spec đọc bằng hàm này — đồng bộ, vì test.skip() phải quyết định ngay. */
export function readReady(): IdentityReady {
  if (!existsSync(READY_FILE)) {
    return { ...KHONG_CHAY, ok: false, reason: "chưa chạy global setup" };
  }
  return JSON.parse(readFileSync(READY_FILE, "utf8")) as IdentityReady;
}
