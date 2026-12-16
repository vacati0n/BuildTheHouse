import { redirect } from "next/navigation";
import { checkOwnerPassword, endSession, getSessionState, startSession } from "@/lib/auth";
import { ghiNhanDung, ghiNhanSai, kiemTruocKhiThu } from "@/lib/login-guard";
import { oidcEnabled } from "@/lib/oidc";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";

export const metadata = { title: "Đăng nhập — Quản lý chi phí xây nhà" };

/** Lý do Keycloak trả người dùng về, nói bằng tiếng người. */
const KC_ERRORS: Record<string, string> = {
  off: "Chưa cấu hình Keycloak.",
  tuchoi: "Keycloak từ chối lần đăng nhập này.",
  state: "Phiên đăng nhập không khớp — hãy thử lại từ đầu.",
  token: "Không lấy được token từ Keycloak. Máy chủ Keycloak có đang chạy không?",
  // Người vừa đăng ký xong sẽ gặp đúng dòng này. Phải nói rõ là tài khoản đã
  // tạo được rồi, chỉ còn chờ cấp quyền — nếu không họ tưởng đăng ký hỏng và
  // đăng ký lại lần nữa.
  vaitro:
    "Tài khoản đã tạo xong, nhưng chưa được cấp quyền vào sổ chi của dự án. " +
    "Nhắn cho chủ nhà để được cấp quyền: chủ nhà vào Keycloak (http://localhost:8080) " +
    "→ realm xaynha → Users → chọn tài khoản của bạn → Role mapping → gán vai trò " +
    "owner (sửa được) hoặc viewer (chỉ xem). Cấp xong thì đăng nhập lại.",
};

async function login(formData: FormData): Promise<void> {
  "use server";

  // Kiểm khoá trước khi so mật khẩu. Đang bị khoá thì đừng so — so rồi mới
  // từ chối là vẫn cho kẻ dò biết đúng hay sai qua thời gian đáp.
  const khoa = await kiemTruocKhiThu();
  if (khoa.khoa) redirect(`/login?error=khoa&phut=${khoa.phutConLai}`);

  const password = String(formData.get("password") ?? "");
  if (!checkOwnerPassword(password)) {
    await ghiNhanSai();
    redirect("/login?error=1");
  }

  await ghiNhanDung();
  await startSession({ role: "owner" });
  redirect("/");
}

async function logout(): Promise<void> {
  "use server";
  await endSession();
  redirect("/login");
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; kc?: string; phut?: string }>;
}) {
  // Người đang xem qua link chia sẻ vẫn phải vào được đây để đăng nhập làm chủ
  // nhà, nên chỉ chuyển hướng khi đã là chủ nhà.
  const state = await getSessionState();
  // Đăng nhập thành công rồi mà chưa thuộc dự án nào thì ĐỪNG vẽ lại ô mật
  // khẩu: người ta sẽ gõ lại và ra đúng chỗ này lần nữa. Trang
  // `/chua-co-du-an` nói rõ họ đang thiếu một lời mời.
  if (state.kind === "no-project") redirect("/chua-co-du-an");
  const session = state.kind === "ok" ? state.session : null;
  if (session?.role === "owner") redirect("/");
  const { error, kc, phut } = await searchParams;
  const viaKeycloak = oidcEnabled();
  const kcError = kc ? (KC_ERRORS[kc] ?? "Đăng nhập không thành công.") : null;

  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="card w-full max-w-sm p-8">
        <div
          aria-hidden="true"
          className="mb-5 grid h-10 w-10 place-items-center rounded-xl bg-accent text-base font-semibold text-accent-ink"
        >
          N
        </div>
        <h1 className="text-lg font-semibold">Quản lý chi phí xây nhà</h1>
        <p className="mt-1 text-sm text-muted">
          {viaKeycloak
            ? "Dữ liệu tài chính riêng tư — đăng nhập để tiếp tục."
            : "Dữ liệu tài chính riêng tư — nhập mật khẩu để tiếp tục."}
        </p>

        {kcError ? (
          <p role="alert" className="mt-4 rounded-lg bg-surface-2 px-3 py-2 text-xs text-danger">
            {kcError}
          </p>
        ) : null}

        {viaKeycloak ? (
          <>
            <a
              href="/login/keycloak"
              className="mt-6 inline-flex h-10 w-full items-center justify-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-ink transition-opacity hover:opacity-90"
            >
              Đăng nhập bằng Keycloak
            </a>
            {/* Quên mật khẩu không cần link riêng: trang đăng nhập của Keycloak
                đã có sẵn "Quên mật khẩu?" khi realm bật resetPasswordAllowed. */}
            <p className="mt-4 text-center text-sm text-muted">
              Chưa có tài khoản?{" "}
              <a href="/login/dang-ky" className="font-medium text-ink underline">
                Đăng ký tài khoản
              </a>
            </p>
            <p className="mt-1 text-center text-xs text-muted">
              Đăng ký xong phải chờ chủ nhà cấp quyền mới vào xem được.
            </p>
          </>
        ) : (
          <form action={login} className="mt-6">
            <Label htmlFor="password">Mật khẩu</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoFocus
              autoComplete="current-password"
              aria-describedby={error ? "login-error" : undefined}
            />
            {error ? (
              <p id="login-error" role="alert" className="mt-2 text-xs text-danger">
                {error === "khoa"
                  ? `Sai nhiều lần quá nên tạm khoá. Thử lại sau ${phut ?? "ít"} phút nữa.`
                  : "Mật khẩu không đúng."}
              </p>
            ) : null}
            <Button type="submit" variant="primary" className="mt-4 w-full justify-center">
              Đăng nhập
            </Button>
          </form>
        )}

        {session ? (
          <form action={logout} className="mt-4 border-t border-border pt-4">
            <p className="text-xs text-muted">
              {session.sid
                ? `Đang đăng nhập bằng ${session.user ?? "tài khoản chỉ xem"}, chỉ có quyền xem. Đăng nhập ở trên bằng tài khoản chủ nhà để sửa dữ liệu.`
                : "Bạn đang xem qua link chia sẻ. Đăng nhập ở trên để sửa dữ liệu, hoặc thoát hẳn."}
            </p>
            <Button type="submit" variant="ghost" className="mt-2 px-0">
              {session.sid ? "Đăng xuất" : "Thoát link chia sẻ"}
            </Button>
          </form>
        ) : null}
      </div>
    </main>
  );
}
