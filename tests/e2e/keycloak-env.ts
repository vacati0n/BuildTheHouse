import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

/**
 * Mọi thứ cần để chạy kiểm thử luồng Keycloak.
 *
 * Luồng này không tự đứng một mình được: nó cần một máy chủ Keycloak thật
 * đang chạy, và cần mật khẩu của hai tài khoản thử. Mật khẩu đó nằm trong
 * backend/infra/.env — sinh ngẫu nhiên, đã gitignore, nên không máy nào giống
 * máy nào. Vì vậy ở đây chỉ *đọc* và *dò*, không bao giờ tự đặt giá trị mặc
 * định: thà bỏ qua cả nhóm kiểm thử còn hơn chạy với mật khẩu đoán bừa rồi
 * báo đỏ vì lý do chẳng liên quan gì tới code.
 */

export const KC_PORT = 3102;
export const KC_BASE = `http://localhost:${KC_PORT}`;
export const KC_DB_PATH = join(process.cwd(), "prisma", "e2e-kc.db");
export const KC_DB_URL = `file:${KC_DB_PATH.replace(/\\/g, "/")}`;
export const READY_FILE = join(process.cwd(), "tests", "e2e", ".keycloak-ready.json");

export interface KeycloakReady {
  ok: boolean;
  /** Lý do bỏ qua, viết cho người đọc kết quả test chứ không phải cho máy. */
  reason?: string;
  issuer: string;
  clientId: string;
  ownerUser: string;
  ownerPassword: string;
  viewerUser: string;
  viewerPassword: string;
  /** Gateway .NET có chạy không — vài kịch bản cần nó, số còn lại thì không. */
  backendUrl: string;
}

const INFRA_ENV = join(process.cwd(), "backend", "infra", ".env");
const ISSUER = "http://localhost:8080/realms/xaynha";
const CLIENT_ID = "xaynha-web";
const GATEWAY = "http://localhost:8000";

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

/**
 * Dạy Keycloak biết cổng của máy chủ kiểm thử.
 *
 * File realm đã khai cổng 3102, nhưng realm chỉ được nhập một lần lúc container
 * sinh ra. Máy nào đã chạy Keycloak từ trước khi có kiểm thử này thì client
 * trong đó vẫn chỉ biết cổng 3000, và Keycloak sẽ từ chối với "Invalid parameter:
 * redirect_uri" — một thông báo chẳng nói gì về nguyên nhân thật. Nên vá sống
 * qua Admin API, và vá sao cho chạy bao nhiêu lần cũng ra một kết quả.
 */
async function syncWebClient(env: Record<string, string>): Promise<string | null> {
  const user = env.KEYCLOAK_ADMIN;
  const pass = env.KEYCLOAK_ADMIN_PASSWORD;
  if (!user || !pass) return "thiếu KEYCLOAK_ADMIN/KEYCLOAK_ADMIN_PASSWORD trong backend/infra/.env";

  const tokenRes = await fetch("http://localhost:8080/realms/master/protocol/openid-connect/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "password",
      client_id: "admin-cli",
      username: user,
      password: pass,
    }),
  });
  if (!tokenRes.ok) return `đăng nhập quản trị Keycloak hỏng (${tokenRes.status})`;
  const admin = (await tokenRes.json()) as { access_token: string };
  const auth = { authorization: `Bearer ${admin.access_token}` };

  const listRes = await fetch(
    `http://localhost:8080/admin/realms/xaynha/clients?clientId=${CLIENT_ID}`,
    { headers: auth },
  );
  if (!listRes.ok) return `không đọc được client ${CLIENT_ID} (${listRes.status})`;
  const [client] = (await listRes.json()) as Array<{
    id: string;
    redirectUris?: string[];
    webOrigins?: string[];
    attributes?: Record<string, string>;
  }>;
  if (!client) return `realm xaynha không có client ${CLIENT_ID}`;

  const redirectUris = new Set(client.redirectUris ?? []);
  const webOrigins = new Set(client.webOrigins ?? []);
  const logout = new Set((client.attributes?.["post.logout.redirect.uris"] ?? "").split("##").filter(Boolean));
  const before = redirectUris.size + webOrigins.size + logout.size;
  redirectUris.add(`${KC_BASE}/*`);
  webOrigins.add(KC_BASE);
  logout.add(`${KC_BASE}/*`);
  if (redirectUris.size + webOrigins.size + logout.size === before) return null; // đã đúng rồi

  const putRes = await fetch(`http://localhost:8080/admin/realms/xaynha/clients/${client.id}`, {
    method: "PUT",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify({
      ...client,
      redirectUris: [...redirectUris],
      webOrigins: [...webOrigins],
      attributes: { ...client.attributes, "post.logout.redirect.uris": [...logout].join("##") },
    }),
  });
  if (!putRes.ok) return `không cập nhật được client (${putRes.status})`;
  return null;
}

const KHONG_CHAY: Omit<KeycloakReady, "ok" | "reason"> = {
  issuer: ISSUER,
  clientId: CLIENT_ID,
  ownerUser: "chunha",
  ownerPassword: "",
  viewerUser: "khach",
  viewerPassword: "",
  backendUrl: "",
};

/** Dò một lần lúc khởi động, ghi kết quả ra file cho các spec đọc. */
export async function probeKeycloak(): Promise<KeycloakReady> {
  const bo = (reason: string): KeycloakReady => ({ ...KHONG_CHAY, ok: false, reason });

  const env = readInfraEnv();
  if (!existsSync(INFRA_ENV)) return bo("không thấy backend/infra/.env — chép từ .env.example rồi chạy docker compose up -d");

  const ownerPassword = env.DEV_OWNER_PASSWORD ?? "";
  const viewerPassword = env.DEV_VIEWER_PASSWORD ?? "";
  if (!ownerPassword || !viewerPassword) {
    return bo("backend/infra/.env thiếu DEV_OWNER_PASSWORD hoặc DEV_VIEWER_PASSWORD");
  }

  if (!(await reachable(`${ISSUER}/.well-known/openid-configuration`))) {
    return bo("Keycloak không chạy ở localhost:8080 — chạy: cd backend/infra && docker compose up -d");
  }

  const loi = await syncWebClient(env);
  if (loi) return bo(loi);

  const backendUrl = (await reachable(`${GATEWAY}/health`)) ? GATEWAY : "";
  return {
    ...KHONG_CHAY,
    ok: true,
    ownerPassword,
    viewerPassword,
    backendUrl,
  };
}

/** Các spec đọc bằng hàm này — đồng bộ, vì test.skip() phải quyết định ngay. */
export function readReady(): KeycloakReady {
  if (!existsSync(READY_FILE)) {
    return { ...KHONG_CHAY, ok: false, reason: "chưa chạy global setup" };
  }
  return JSON.parse(readFileSync(READY_FILE, "utf8")) as KeycloakReady;
}
