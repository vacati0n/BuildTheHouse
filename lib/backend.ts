import "server-only";
import { getSession } from "./auth";
import { validAccessToken } from "./oidc-session";

/**
 * Gọi backend .NET qua gateway, kèm access token của người đang đăng nhập.
 *
 * Token đi theo từng người chứ không phải một khoá chung của app: backend
 * thấy đúng "chunha" hay "khach" nào đang gọi, nên phân quyền và dấu vết kiểm
 * toán bên đó mới có nghĩa. Dùng một khoá dịch vụ chung thì mọi hành động đều
 * mang tên cái app, và backend không còn chặn được người chỉ có quyền xem.
 */

export function backendUrl(): string | null {
  return process.env.BACKEND_URL?.replace(/\/$/, "") ?? null;
}

export class BackendError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly reason?: BackendUnavailable["reason"],
  ) {
    super(message);
    this.name = "BackendError";
  }
}

/** Vì sao không gọi được — để trang hiển thị nói rõ thay vì chỉ "lỗi". */
export type BackendUnavailable =
  | { reason: "chua-cau-hinh" }
  | { reason: "khong-co-token" }
  | { reason: "het-phien" }
  | { reason: "khong-ket-noi"; detail: string };

export async function backendFetch<T>(path: string): Promise<T> {
  const base = backendUrl();
  if (!base) throw new BackendError("Chưa cấu hình BACKEND_URL", 0);

  const session = await getSession();
  // Người vào bằng link chia sẻ không có tài khoản Keycloak, nên không có
  // token để gọi backend. Đó là đúng: link chia sẻ chỉ mở dữ liệu của app này.
  if (!session?.sid) {
    throw new BackendError("Phiên này không có token Keycloak", 401, "khong-co-token");
  }

  const token = await validAccessToken(session.sid);
  // Khác hẳn trường hợp trên: ở đây CÓ phiên Keycloak, nhưng làm mới không
  // được nữa. Nói nhầm hai cái này là người dùng đi sửa đúng chỗ không hỏng.
  if (!token) throw new BackendError("Phiên Keycloak đã hết hạn", 401, "het-phien");

  const res = await fetch(`${base}${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    cache: "no-store",
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error(`[backend] ${path} trả ${res.status}: ${detail.slice(0, 300)}`);
    throw new BackendError(`Backend trả ${res.status}`, res.status);
  }
  return (await res.json()) as T;
}

/** Bọc backendFetch lại: trả về dữ liệu, hoặc lý do không lấy được. */
export async function tryBackendFetch<T>(
  path: string,
): Promise<{ ok: true; data: T } | { ok: false; why: BackendUnavailable }> {
  if (!backendUrl()) return { ok: false, why: { reason: "chua-cau-hinh" } };
  try {
    return { ok: true, data: await backendFetch<T>(path) };
  } catch (err) {
    if (err instanceof BackendError && err.reason === "khong-co-token") {
      return { ok: false, why: { reason: "khong-co-token" } };
    }
    if (err instanceof BackendError && err.reason === "het-phien") {
      return { ok: false, why: { reason: "het-phien" } };
    }
    if (err instanceof BackendError && err.status === 401) {
      return { ok: false, why: { reason: "het-phien" } };
    }
    return {
      ok: false,
      why: { reason: "khong-ket-noi", detail: err instanceof Error ? err.message : String(err) },
    };
  }
}

// --- Hình dạng dữ liệu backend trả về ------------------------------------

export interface BackendExpenseSummary {
  totalSpent: number;
  totalUnpaid: number;
  totalLoss: number;
  expenseCount: number;
  unknownPriceCount: number;
}

export interface BackendForecast {
  alreadyPlannedAndBought: number;
  stillToBuy: number;
  totalPlan: number;
  lineCount: number;
  boughtCount: number;
  suggestedCount: number;
}
