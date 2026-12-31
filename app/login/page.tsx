import { redirect } from "next/navigation";
import {
  checkOwnerPassword,
  getSessionState,
  ownerPasswordEnabled,
  startSession,
} from "@/lib/auth";
import { logoutAction } from "@/lib/actions/session";
import { moPhienTuToken } from "@/lib/auth-session";
import {
  IdentityError,
  dangNhap,
  identityEnabled,
  type LyDoHong,
  type TokenSet,
} from "@/lib/identity";
import { ghiNhanDung, ghiNhanSai, kiemTruocKhiThu } from "@/lib/login-guard";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";

export const metadata = { title: "Đăng nhập — Quản lý chi phí xây nhà" };

/** Lý do Identity từ chối, nói bằng tiếng người. */
const LOI_DANG_NHAP: Record<string, string> = {
  off: "Chưa cấu hình IDENTITY_URL.",
  "sai-thong-tin": "Email hoặc mật khẩu không đúng.",
  "khoa-tai-khoan":
    "Tài khoản đang bị tạm khoá vì sai mật khẩu nhiều lần. Thử lại sau ít phút.",
  "qua-nhieu":
    "Thử đăng nhập quá nhiều lần trong một phút. Chờ một phút rồi thử lại.",
  "khong-ket-noi":
    "Không gọi được service đăng nhập (XayNha.Identity.Api, cổng 8003). " +
    "Nó có đang chạy không? Chủ nhà vẫn vào được bằng mật khẩu OWNER_PASSWORD ở ô dưới.",
  "het-phien": "Phiên đăng nhập đã hết hạn. Đăng nhập lại để tiếp tục.",
  khac: "Đăng nhập không thành công.",
};

/**
 * Người vừa đăng ký xong sẽ gặp đúng dòng này. Phải nói rõ là tài khoản đã
 * tạo được rồi, chỉ còn chờ cấp quyền — nếu không họ tưởng đăng ký hỏng và
 * đăng ký lại lần nữa.
 *
 * Đường cấp quyền đổi hẳn so với thời Keycloak: không còn giao diện quản trị
 * nào để chủ nhà bấm. Identity cấp quyền bằng một lời gọi `PUT`, và lời gọi
 * đó cần MÃ TÀI KHOẢN của người xin — mà Identity không có endpoint liệt kê
 * người dùng, nên chủ nhà không tự tra ra được. Vì vậy mã hiện ngay ở đây,
 * trên màn hình của chính người xin, để họ chép gửi đi.
 */
function loiVaiTro(ma: string | undefined): string {
  return (
    "Tài khoản đã tạo xong, nhưng chưa được cấp quyền vào sổ chi của dự án. " +
    (ma ? `Gửi mã tài khoản này cho chủ nhà: ${ma}. ` : "Gửi email của bạn cho chủ nhà. ") +
    "Chủ nhà cấp quyền bằng cách gọi PUT /identity/nguoi-dung/<mã>/vai-tro trên " +
    "Identity (cổng 8003) kèm token của mình, với thân {\"vaiTro\":[\"owner\"]} " +
    "(sửa được) hoặc {\"vaiTro\":[\"viewer\"]} (chỉ xem). Cấp xong thì đăng nhập lại."
  );
}

/**
 * Mở phiên bằng cửa sau `OWNER_PASSWORD`.
 *
 * Đây là thứ duy nhất cứu chủ nhà khi Identity hỏng, và app này được dùng
 * thật hằng ngày. Nhưng nó CHỈ mở khi Identity không trả lời được — không
 * phải khi Identity trả lời "sai mật khẩu". Nếu mở cả ở nhánh kia thì mỗi
 * lần gõ sai email cũng thành một lần thử `OWNER_PASSWORD`, và cửa sau biến
 * thành cửa chính mà không ai định thế.
 */
function cuaSauMoDuoc(matKhau: string): boolean {
  return ownerPasswordEnabled() && checkOwnerPassword(matKhau);
}

async function login(formData: FormData): Promise<void> {
  "use server";

  // Kiểm khoá trước khi so mật khẩu. Đang bị khoá thì đừng so — so rồi mới
  // từ chối là vẫn cho kẻ dò biết đúng hay sai qua thời gian đáp.
  const khoa = await kiemTruocKhiThu();
  if (khoa.khoa) redirect(`/login?error=khoa&phut=${khoa.phutConLai}`);

  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  // Identity tắt: app chạy độc lập, cửa vào là `OWNER_PASSWORD` như thuở đầu.
  if (!identityEnabled()) {
    if (!cuaSauMoDuoc(password)) {
      await ghiNhanSai();
      redirect("/login?error=1");
    }
    await ghiNhanDung();
    await startSession({ role: "owner" });
    redirect("/");
  }

  // `redirect()` ném NEXT_REDIRECT để báo hiệu, nên không được gọi trong
  // `try` — khối `catch` sẽ nuốt mất nó và trang đứng im.
  let tokens: TokenSet | null = null;
  let lyDo: LyDoHong = "khac";
  try {
    tokens = await dangNhap(email, password);
  } catch (err) {
    lyDo = err instanceof IdentityError ? err.lyDo : "khac";
  }

  if (!tokens) {
    if (lyDo === "khong-ket-noi" && cuaSauMoDuoc(password)) {
      await ghiNhanDung();
      await startSession({ role: "owner" });
      redirect("/");
    }
    await ghiNhanSai();
    redirect(`/login?loi=${lyDo}`);
  }

  await ghiNhanDung();
  const mo = await moPhienTuToken(tokens);
  if (!mo.ok) redirect(`/login?loi=vaitro&ma=${encodeURIComponent(mo.ma)}`);
  redirect("/");
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; loi?: string; ma?: string; phut?: string }>;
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
  const { error, loi, ma, phut } = await searchParams;
  const viaIdentity = identityEnabled();
  const loiIdentity = loi
    ? loi === "vaitro"
      ? loiVaiTro(ma)
      : (LOI_DANG_NHAP[loi] ?? LOI_DANG_NHAP.khac!)
    : null;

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
          {viaIdentity
            ? "Dữ liệu tài chính riêng tư — đăng nhập để tiếp tục."
            : "Dữ liệu tài chính riêng tư — nhập mật khẩu để tiếp tục."}
        </p>

        {loiIdentity ? (
          <p role="alert" className="mt-4 rounded-lg bg-surface-2 px-3 py-2 text-xs text-danger">
            {loiIdentity}
          </p>
        ) : null}

        <form action={login} className="mt-6">
          {viaIdentity ? (
            <>
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                name="email"
                type="email"
                autoFocus
                required
                autoComplete="username"
                className="mb-3"
              />
            </>
          ) : null}
          <Label htmlFor="password">Mật khẩu</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoFocus={!viaIdentity}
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

        {viaIdentity ? (
          <>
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
        ) : null}

        {session ? (
          <form action={logoutAction} className="mt-4 border-t border-border pt-4">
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
